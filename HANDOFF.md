# Мой день · выпуск для GitHub Pages

```ini
REPOSITORY=alexnemankov/my-day
PUBLISH_BRANCH=main
SITE_DIR=/docs
SITE_URL=https://alexnemankov.github.io/my-day/
VALIDATE=node tools/validate.mjs
EXAMPLE=docs/data/issues/2026-12-12/0730-074ac1f2/
```

[Сайт](https://alexnemankov.github.io/my-day/) · [Демовыпуск](https://alexnemankov.github.io/my-day/#/issue/2026-12-12/0730-074ac1f2) · [Карточка фильма](https://alexnemankov.github.io/my-day/#/issue/2026-12-12/0730-074ac1f2/evening/arrival-2016)

## Публикация

В Settings → Pages включён Deploy from a branch, ветка `main`, папка `/docs`. В URL нет сегмента docs. Владелец может коммитить напрямую. Редактору нужны права Write и разрешение ветки через подключение GitHub вне сайта. Без них нужен PR. Автоматического расписания нет. Коммит из workflow с `GITHUB_TOKEN` сам по себе [не запускает сборку Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).

1. Сверь `docs/data/latest.json` и месячный индекс. Полный пример — пять файлов из `EXAMPLE` и соответствующий указатель в [архиве](docs/data/archive/2026-12.json). В примерах поле `demo` равно `true` во всех секциях и указателях. Для реального номера убери его. Дата и смещение соответствуют Europe/Warsaw, ревизия имеет вид `HHmm-xxxxxxxx` с восемью строчными hex-цифрами.
2. Создай `docs/data/issues/{date}/{revision}/` с today, news, learn, evening и extras в JSON по [схемам](schemas/). Сохрани прежние редакции и ID. Обнови `docs/data/archive/YYYY-MM.json` и `docs/data/latest.json`. Одна запись в индексе на дату, новые сверху. Данные и новые изображения отправляются одним коммитом.
3. Из корня выполни `npm ci --ignore-scripts` при первом запуске, затем `node tools/validate.mjs`. Для просмотра запусти `python -m http.server 8091 --bind 127.0.0.1 --directory docs`. Открой [локальную версию](http://127.0.0.1:8091/).
4. Добавь только проверенные файлы в индекс. Выполни `node tools/validate.mjs --git`, проверь `git diff --cached`, источники, права и текст коммита. После отправки проверь Pages, свежий номер и прежнюю ссылку. Для исправления создай новую ревизию.

## Границы публикации

Весь репозиторий и история открыты. В today значения `calendar` и `plans` всегда равны `{"status":"unavailable","items":[]}`. В `missing` их не добавляй. Имя, события, задачи, обратную связь, локальные файлы импорта/экспорта, ключи и журналы запросов не публикуй. Данные браузера остаются на устройстве. Страницы одного домена GitHub Pages имеют общий origin, учитывай это при размещении других приложений.

Только разрешённые WebP/AVIF без метаданных в `docs/assets/media/{sha256-исходника}/{ширина}.webp` или `.avif`. Повторно используй существующие файлы. Ориентир — 250 КБ новых медиа на номер. При 700 МБ предупреди владельца и сократи новые иллюстрации. Архив сохраняй. Сцена и общее превью сделаны для журнала, иллюстрация к фильму создана с помощью ИИ. [Лицензия Three.js](docs/assets/vendor/three-0.180.0/LICENSE).
