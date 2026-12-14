import {isDeepStrictEqual} from 'node:util'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import Ajv from 'ajv'
import formats from 'ajv-formats'
import {readFile,realpath,stat,open,readdir} from 'node:fs/promises'
import {resolve,sep,extname} from 'node:path'
import {pathToFileURL} from 'node:url'
export const sections=['today','news','learn','evening','extras']
const ajv=new Ajv({strict:true})
formats(ajv)
const schemas={}
for(const name of [...sections,'latest','archive'])schemas[name]=ajv.compile(JSON.parse(await readFile(new URL('../schemas/'+name+'.schema.json',import.meta.url))))
export function ensure(ok,why){if(!ok)throw Error(why)}
export function decode(text){
 const doc=JSON.parse(text),stack=[]
 for(const m of text.matchAll(/"(?:\\.|[^"\\])*"\s*:?|[{}]/g)){
  if(m[0]==='{')stack.push(new Set())
  else if(m[0]==='}')stack.pop()
  else if(m[0].endsWith(':')){
   const key=JSON.parse(m[0].slice(0,-1)),keys=stack.at(-1)
   ensure(!keys.has(key),'Повтор ключа JSON')
   keys.add(key)
  }
 }
 return doc
}
export async function readJSON(file,name){
 const buf=await readFile(file)
 ensure(buf.length<=1500000,'Превышен размер файла')
 const data=decode(new TextDecoder('utf-8',{fatal:true}).decode(buf))
 checkSchema(name,data)
 return data
}
const warsaw=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Warsaw',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'})
function scan(v){
 if(typeof v==='string'){
  if(/^\d{4}-\d\d-\d\dT\d\d:/.test(v))ensure(warsaw.format(new Date(v)).replace(' ','T')===v.slice(0,19),'Неверное смещение Europe/Warsaw')
  ensure(!/<[!]?[a-z/][^>]*>|javascript:|data:text\/|[\u0000-\u0008\u000b\u000c\u000e-\u001f]|[\w.+-]+@[\w-]+\.[\w.-]+|\b(?:api[_-]?key|token|password|secret|signature|x-amz-signature)\s*[=:]|Bearer\s+[\w.-]+|-----BEGIN [\w ]*PRIVATE KEY|(?:^|\s)\+\d[\d ()-]{8,}\d/i.test(v),'Разметка или возможные личные данные в тексте')
  ensure(!/(?:https?:|file:|ftp:|mailto:|tel:|data:|vbscript:|javascript:|\/\/localhost)/i.test(v)||/^https:\/\/[^\s<>]+$/.test(v),'Только публичные адреса HTTPS')
  if(v.startsWith('https://')){
   const u=new URL(v)
   ensure(!u.username&&!u.password&&!u.port&&/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname)&&!/\.(?:local|localhost|test|invalid|internal|onion|lan|home)$/i.test(u.hostname),'Недопустимый адрес источника')
   ensure(![...u.searchParams.keys()].some(k=>/token|secret|auth|passwd|password|signature|access|key|session|code|credential|^sig$/i.test(k))&&!/[\s\\<>@]|(?:^|[#&?])(?:key|token|sig)=/i.test(decodeURIComponent(v).replaceAll(' ','')),'Непубличный URL')
  }
 }else if(v&&typeof v==='object'){
  for(const [k,value] of Object.entries(v)){
   ensure(!['prototype','constructor','__proto__'].includes(k),'Недопустимый ключ')
   scan(value)
  }
 }
}
export function checkSchema(name,data){
 const ok=schemas[name](data)
 ensure(ok,name+': '+ajv.errorsText(schemas[name].errors,{separator:'\n'}))
 scan(data)
 if(name==='latest'){
  ensure(data.generatedAt.startsWith(data.date+'T')&&data.generatedAt.slice(11,16).replace(':','')===data.revision.slice(0,4),'Дата или время ревизии не совпадают')
  ensure((data.state==='ready')===(data.missing.length===0),'Проверьте state и missing')
 }
 if(name==='archive'){
  let last='9999-99-99'
  for(const x of data.issues){checkSchema('latest',x);ensure(x.date<last,'Нарушена сортировка или есть дубли дней');last=x.date}
 }
}
function unique(items,key){const ids=items.map(x=>x[key]).filter(Boolean);ensure(new Set(ids).size===ids.length,'Повтор '+key)}
function inspect(obj,sources,files){
 if(!obj||typeof obj!=='object')return
 for(const ref of obj.refs||[])ensure(Object.hasOwn(sources,ref),'Неизвестный refs: '+ref)
 if(obj.variants){
  unique(obj.variants,'src')
  for(const v of obj.variants){
   const ext=extname(v.src).slice(1)
   ensure(v.src.endsWith('/'+v.width+'.'+ext)&&v.type==='image/'+(ext==='jpg'?'jpeg':ext)&&v.width<=obj.width,'Неверный вариант изображения')
   files.add(v.src)
  }
 }
 if(obj.provider){
  const {provider,url,id,captions}=obj
  if(provider==='local'){ensure(url.startsWith('assets/media/'),'MP4 должен быть локальным');files.add(url)}
  else{
   ensure(url.startsWith('https://'),'Требуется HTTPS')
   const u=new URL(url)
   if(provider==='youtube')ensure(/^[\w-]{11}$/.test(id)&&((['www.youtube.com','youtube.com'].includes(u.hostname)&&u.searchParams.get('v')===id)||(u.hostname==='youtu.be'&&u.pathname==='/'+id)),'Неверный YouTube ID или URL')
   if(provider==='vimeo')ensure(/^\d{5,12}$/.test(id)&&['vimeo.com','www.vimeo.com'].includes(u.hostname)&&u.pathname==='/'+id,'Неверный Vimeo ID или URL')
  }
  if(captions)files.add(captions)
 }
 if(obj.audioUrl?.startsWith('assets/'))files.add(obj.audioUrl)
 for(const x of Object.values(obj))inspect(x,sources,files)
}
async function inspectFile(path,dirs){
 for(const dir of dirs){
  const root=await realpath(dir)
  let file
  try{file=await realpath(resolve(root,path))}catch(e){if(e.code==='ENOENT')continue;throw e}
  ensure(file.startsWith(root+sep),'Файл снаружи каталога')
  const s=await stat(file),ext=extname(path).slice(1)
  ensure(s.isFile()&&s.size>0&&s.size<=({mp4:8e6,mp3:2e6,m4a:2e6,ogg:2e6,vtt:2e5}[ext]||500000),'Недопустимый размер медиа')
  const fh=await open(file,'r'),buf=Buffer.alloc(32)
  try{await fh.read(buf,0,32,0)}finally{await fh.close()}
  const magic=buf.toString('latin1')
  ensure({webp:magic.startsWith('RIFF')&&magic.slice(8,12)==='WEBP',jpg:buf[0]===255&&buf[1]===216,avif:magic.includes('ftypavif'),mp4:magic.includes('ftyp'),m4a:magic.includes('ftyp'),ogg:magic.startsWith('OggS'),mp3:magic.startsWith('ID3')||buf[0]===255,vtt:magic.includes('WEBVTT')}[ext],'Неверный тип файла '+ext)
  if(['webp','avif'].includes(ext))await metadata(file)
  return file
 }
 throw Error('Нет локального файла '+path)
}
async function metadata(path){
 const b=await readFile(path)
 ensure(!/EXIF|Exif|GPSLatitude|GPSLongitude|XMP |xpacket|photoshop:|http:\/\/ns.adobe.com/.test(b.toString('latin1')),'Удалите метаданные изображения')
 if(path.endsWith('.webp'))ensure(b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP'&&b.readUInt32LE(4)+8===b.length,'Повреждён WebP')
}
async function edition(root,date,revision,pointer,media){
 const start=resolve(root,'data','issues',date,revision),files=new Set(),docs={},index={}
 const status=(key,obj)=>{if(pointer&&obj.status==='unavailable')ensure(pointer.missing.includes(key),'Нет кода в missing для '+key)}
 for(const key of sections){
  const x=docs[key]=await readJSON(resolve(start,key+'.json'),key)
  ensure(x.revision===revision&&x.date===date,'Разные версии '+key)
  ensure(!!x.demo===!!(pointer||docs.today).demo,'Отметка демовыпуска не совпадает')
  status(key,x)
  inspect(x,x.sources,files)
  const items=key==='learn'?[...x.lessons,...(x.course?[x.course]:[])]:x.items||[]
  unique(items,'id');index[key]=new Set(items.map(x=>x.id))
  if(['evening','news'].includes(key))unique(items,'category')
  if(key==='learn')unique(x.lessons,'track')
  if(key==='today'){
   status('weather',x.weather);unique(x.advice,'id')
   if(x.weather.status==='ok')ensure(x.weather.asOf&&x.weather.city,'Нет времени или города прогноза')
  }
 }
 for(const x of docs.today.highlights)ensure(index[x.section].has(x.id),'Нет карточки для highlights')
 for(const path of files)if(!media.has(path)){await inspectFile(path,[root]);media.add(path)}
}
async function inventory(root,dir,files){
 for(const e of await readdir(resolve(root,dir),{withFileTypes:true})){
  const name=dir?dir+'/'+e.name:e.name
  ensure(!e.isSymbolicLink(),'Символическая ссылка запрещена')
  if(e.isDirectory())await inventory(root,name,files)
  else{
   ensure(e.isFile()&&/^[a-z0-9_./-]+$/i.test(name),'Проверьте имя файла')
   files.set(name,(await stat(resolve(root,name))).size)
  }
 }
}
export async function validate(dir=fileURLToPath(new URL('../docs',import.meta.url))){
 const root=await realpath(dir),files=new Map(),media=new Set(),dates=new Map(),all=new Set(),expected=new Set(['index.html','.nojekyll','assets/preview.jpg','data/latest.json'])
 await inventory(root,'',files)
 for(const width of [360,720,1280,1920]){
  const path='assets/scenes/wroclaw/v1/'+width+'.webp'
  expected.add(path);await metadata(resolve(root,path))
 }
 await metadata(resolve(root,'assets/preview.jpg'))
 for(const s of ['LICENSE','three.core.min.js','three.module.min.js'])expected.add('assets/vendor/three-0.180.0/'+s)
 const latest=await readJSON(resolve(root,'data/latest.json'),'latest')
 for(const name of files.keys()){
  const m=name.match(/^data\/archive\/(\d{4}-\d\d)\.json$/)
  if(m){
   expected.add(name)
   const {issues}=await readJSON(resolve(root,name),'archive')
   ensure(issues.length,'Пустой архив')
   for(const p of issues){
    ensure(p.date.startsWith(m[1]+'-')&&!dates.has(p.date),'Дубли или несоответствие месяца')
    dates.set(p.date,p)
   }
  }
  const issue=/^data\/issues\/(\d{4}-\d\d-\d\d)\/([0-9]{4}-[a-f0-9]{8})\/[a-z]+\.json$/.exec(name)
  if(issue)all.add(issue[1]+'/'+issue[2])
 }
 ensure(isDeepStrictEqual(latest,dates.get(latest.date))&&latest.date===[...dates.keys()].sort().at(-1),'latest не совпадает с последней записью архива')
 ensure(!latest.demo||[...dates.values()].every(p=>p.demo),'Демо не может заменить реальный выпуск')
 for(const p of dates.values())ensure(all.has(p.date+'/'+p.revision),'В архиве отсутствующая редакция')
 for(const key of all){
  const [date,rev]=key.split('/'),p=dates.get(date)
  ensure(p,'Нет указателя за '+date)
  for(const k of sections)expected.add('data/issues/'+key+'/'+k+'.json')
  await edition(root,date,rev,p.revision===rev?p:null,media)
 }
 for(const name of media)expected.add(name)
 for(const name of expected)ensure(files.has(name),'Отсутствует '+name)
 for(const name of files.keys())ensure(expected.has(name),'Неожиданный файл в docs. Проверьте перечень публикации.')
 const total=[...files.values()].reduce((s,n)=>s+n,0),average=[...media].reduce((s,k)=>s+files.get(k),0)/dates.size
 if(total>=700000000)console.warn('ВНИМАНИЕ — опубликовано 700 МБ или больше. Сохраните архив и уменьшите объём новых изображений.')
 if(average>250000)console.warn('ВНИМАНИЕ — средний объём медиа выше 250 КБ за выпуск.')
 console.log('Проверено редакций',all.size,'· файлов',files.size,'· сайт',total,'Б · медиа на день',Math.round(average),'Б')
 return {files,total,average}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  await validate()
  if(process.argv.includes('--git')){
   const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim()
   const paths=git('ls-files','-z').split('\0').filter(Boolean)
   ensure(paths.length&&paths.every(name=>/^(?:docs\/|schemas\/[a-z]+\.schema\.json$|tools\/validate\.mjs$|HANDOFF\.md$|package(?:-lock)?\.json$|\.gitignore$)/.test(name)),'Лишние файлы в Git')
   ensure(!git('diff','--name-only')&&!git('ls-files','--others','--exclude-standard'),'Есть непроверенные изменения вне индекса')
   console.log('Размер объектов Git',git('count-objects','-vH').split('\n').filter(l=>l.startsWith('size')).join(' · '))
  }
 }catch(e){console.error(e.message);process.exitCode=1}
}
