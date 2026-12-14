# Онлайн-оплата: донат → код активации

Схема целиком: игрок нажимает «Оплатить» → игра просит у облачной функции счёт →
игрок платит через форму ЮMoney (перевод на кошелёк) → ЮMoney присылает
HTTP-уведомление функции → функция генерирует код активации → игра сама забирает
код и предлагает его применить. Кода игроку вводить не нужно, только нажать
«Активировать сейчас».

Пока `payments.enabled` в `game-config.json` выключен (или `apiUrl` пустой),
игра работает в ручном режиме: игрок получает код заказа и ждёт код от
администратора. Ничего не ломается.

## Текущая конфигурация (13.12.2026)

- Функция Yandex Cloud: `d4e7aaku2vkejp4r1d73` (сейчас на Python 3.14 — нужно заменить
  версией на Node.js 22 через деплой).
- Каталог: `b1gsduh6dga4rnfmlt7g` (default, cloud `cloud-boreas-543`).
- Сервисный аккаунт: `ajeq8m0duk90hiivo2aa`; ключ — `authorized_key.json` ВНЕ репозитория.
- YDB: `grpcs://ydb.serverless.yandexcloud.net:2135`,
  база `/ru-central1/b1gsduh6dga4rnfmlt7g/etn4e1hlt04dgmbbgvmv`, таблица `orders` создана.
- Кошелёк ЮMoney: `4100119709926805`.
- Секреты (`YOOMONEY_NOTIFY_SECRET`, `KUB_SECRET`) лежат локально в `secrets.local.txt`
  и `.tmp/secrets.local.json` (в `.gitignore`, в репозиторий не попадают).
- `KUB_SECRET` продублирован в `game-config.json` → `payments.codeSecret`.

Что осталось: выдать сервисному аккаунту роль `editor` на каталог (и при необходимости
`iam.serviceAccounts.user` на сам SA), после чего выполнить `node .tmp/deploy.js` —
он создаст версию на Node.js 22 с переменными окружения и откроет публичный доступ.

## Что нужно от владельца игры

1. **Кошелёк ЮMoney** — на него приходят переводы.
2. **Секрет для уведомлений** — произвольная строка; её же вписываем в настройки
   HTTP-уведомлений кошелька (поле `secret`). Уведомления без правильного секрета
   функция отклоняет.
3. **Секрет подписи кодов** (`KUB_SECRET`) — строка, которой подписываются коды
   активации. Должна совпадать с `payments.codeSecret` в `game-config.json`.
4. **Yandex Cloud**: функция, база YDB и сервисный аккаунт, у которого есть права
   на функцию и на YDB.
5. **HTTPS-адрес функции** — он идёт в `payments.apiUrl`.
6. **Ссылки на CloudTips / Boosty** для кнопки «Поддержать» (необязательно).

## Деплой функции

```bash
cd server
npm install
# YDB (по желанию — без него заказы живут в памяти процесса)
export YDB_ENDPOINT="grpcs://ydb.serverless.yandexcloud.net:2135"
export YDB_DATABASE="/ru-central1/b1g.../etn..."
export YOOMONEY_WALLET="4100111111111111"
export YOOMONEY_NOTIFY_SECRET="<секрет уведомлений>"
export KUB_SECRET="<секрет подписи кодов>"
export RETURN_URL="https://dimchik-marta.github.io/kubikus/"
export PLAN_DAYS=7
```

Дальше — любым удобным способом: `yc serverless function version create` с
`index.handler` как точкой входа, либо консоль Cloud Functions (Node.js 18+,
точка входа `index.handler`, таймаут 10 с, память 256 МБ).

Проверка после деплоя: `GET <url>?action=health` → `{"ok":true}`.

## Настройка уведомлений ЮMoney

В настройках кошелька: «HTTP-уведомления» → адрес
`<url функции>?action=notify&secret=<секрет уведомлений>`, галочка «Присылать
уведомления». Формат — `application/x-www-form-urlencoded` с полями
`operation_id`, `amount`, `label`, `sha1_hash` и т. д.

Функция проверяет и `sha1_hash` (по секрету уведомлений), и `secret` в URL:
достаточно одного из двух. Игнорируются тестовые уведомления, недоплата
(сумма меньше цены тарифа) и заказы с чужим `label`.

## Включение в игре

В `game-config.json`:

```json
"payments": {
  "enabled": true,
  "apiUrl": "https://functions.yandexcloud.net/<id>",
  "yoomoneyWallet": "4100111111111111",
  "codeSecret": "<тот же KUB_SECRET>",
  "pollSeconds": 5,
  "support": {
    "note": "Игра работает и без подписки. Если хочется сказать спасибо — угостите автора кофе.",
    "links": [
      { "label": "CloudTips", "url": "https://pay.cloudtips.ru/p/..." },
      { "label": "Boosty", "url": "https://boosty.to/..." }
    ]
  }
}
```

Игра опрашивает `?action=status&order=<label>` каждые `pollSeconds` секунд и
сама показывает код, как только ЮMoney подтвердит перевод. После возврата с
формы оплаты по адресу `.../index.html?paid=<label>` окно проверки откроется
автоматически.

## Границы защиты

- Проверка кода в браузере — **удобство, а не защита**: секрет подписи лежит в
  открытом `js/access.js`/`game-config.json`, и клиент можно обойти. Реальный
  учёт оплат — на стороне функции и YDB.
- Ссылка на форму оплаты собирается на клиенте (`yoomoney.ru/quickpay/confirm.xml`),
  поэтому подменить сумму в отправленной форме технически можно. Если это
  станет проблемой — переходите на ЮKassa с серверным созданием платежа
  (тогда понадобится ИП/ООО, договор и 54-ФЗ).
- Для донатов без подписки (CloudTips/Boosty) ничего считать не нужно: это
  просто ссылки, коды они не выдают.
