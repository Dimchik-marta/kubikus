'use strict';

// Отправляет тестовое HTTP-уведомление ЮMoney в локальный стенд.
// node tools/send-notify.js <label> <sum>
const crypto = require('crypto');

const label = process.argv[2];
const sum = process.argv[3] || '50.00';
const secret = process.env.YOOMONEY_NOTIFY_SECRET || 'local-notify';

const fields = {
  notification_type: 'p2p-incoming',
  operation_id: `test-${Date.now()}`,
  amount: sum,
  withdraw_amount: sum,
  currency: '643',
  datetime: new Date().toISOString(),
  sender: '4100111111111112',
  codepro: 'false',
  unaccepted: 'false',
  label,
};
const line = ['notification_type', 'operation_id', 'amount', 'currency', 'datetime', 'sender', 'codepro']
  .map((k) => String(fields[k])).concat([secret, label]).join('&');
fields.sha1_hash = crypto.createHash('sha1').update(line).digest('hex');

fetch(`http://localhost:4173/api?action=notify&secret=${secret}`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams(fields).toString(),
}).then(async (res) => {
  console.log(res.status, await res.text());
  const status = await fetch(`http://localhost:4173/api?action=status&order=${label}`).then((r) => r.json());
  console.log(status);
});
