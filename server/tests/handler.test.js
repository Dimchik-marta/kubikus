'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kubikus-pay-'));
process.env.KUB_DATA_DIR = dataDir;
process.env.KUB_SECRET = 'kubikus/offline-activation/2026-01';
process.env.YOOMONEY_NOTIFY_SECRET = 'notify-secret';
process.env.YOOMONEY_WALLET = '4100111111111111';
process.env.RETURN_URL = 'https://example.test/kubikus/';
process.env.PLAN_DAYS = '7';
process.env.ADMIN_PASSWORD = 'owner-password-123';

const { handler } = require('../index');
const { resetStore } = require('../store');

resetStore();

const call = (action, { method = 'GET', query = {}, body = '' } = {}) => handler({
  httpMethod: method,
  queryStringParameters: { action, ...query },
  body,
  isBase64Encoded: false,
});

const checkout = (plan) => call('checkout', {
  method: 'POST',
  body: JSON.stringify({ plan }),
});

const parse = (res) => JSON.parse(res.body);

function signedForm(fields) {
  const order = ['notification_type', 'operation_id', 'amount', 'currency', 'datetime', 'sender', 'codepro'];
  const line = [...order.map((k) => String(fields[k] ?? '')), process.env.YOOMONEY_NOTIFY_SECRET, String(fields.label ?? '')].join('&');
  return { ...fields, sha1_hash: crypto.createHash('sha1').update(line).digest('hex') };
}

const notify = (fields, secret = process.env.YOOMONEY_NOTIFY_SECRET) => call('notify', {
  method: 'POST',
  query: { secret },
  body: new URLSearchParams(signedForm(fields)).toString(),
});

const paidFields = (label, amount = '100.00') => ({
  notification_type: 'p2p-incoming',
  operation_id: `op-${crypto.randomBytes(4).toString('hex')}`,
  amount,
  withdraw_amount: amount,
  currency: '643',
  datetime: '2026-12-13T20:00:00Z',
  sender: '4100111111111112',
  codepro: 'false',
  unaccepted: 'false',
  label,
});

// Повторяет проверку из js/access.js#redeemCode — формат и подпись кода.
function clientAccepts(code) {
  const m = /^KUB-([SMA])(\d{1,3})-([0-9A-F]{4})-([0-9A-F]{8})$/.exec(code);
  if (!m) return false;
  const expected = crypto.createHmac('sha256', process.env.KUB_SECRET)
    .update(`${m[1]}${Number(m[2])}${m[3]}`).digest('hex').toUpperCase().slice(0, 8);
  return expected === m[4];
}

test('CORS preflight', async () => {
  const res = await handler({ httpMethod: 'OPTIONS' });
  assert.strictEqual(res.statusCode, 204);
  assert.strictEqual(res.headers['Access-Control-Allow-Origin'], '*');
});

test('health', async () => {
  const res = await call('health');
  assert.strictEqual(res.statusCode, 200);
  assert.deepStrictEqual(parse(res), { ok: true });
});

test('checkout rejects unknown plan', async () => {
  const res = await checkout('gold');
  assert.strictEqual(res.statusCode, 400);
  assert.strictEqual(parse(res).error, 'bad-plan');
});

test('checkout creates pending order and payment form', async () => {
  const res = await checkout('pro');
  assert.strictEqual(res.statusCode, 200);
  const data = parse(res);
  assert.match(data.label, /^[0-9a-f]{16}$/);
  assert.strictEqual(data.amount, 100);
  assert.strictEqual(data.days, 7);
  assert.strictEqual(data.payParams.receiver, '4100111111111111');
  assert.strictEqual(data.payParams.sum, '100.00');
  assert.strictEqual(data.payParams.label, data.label);
  assert.ok(data.payUrl.startsWith('https://yoomoney.ru/quickpay/confirm.xml?'));
  assert.ok(data.payUrl.includes('label='));

  const status = parse(await call('status', { query: { order: data.label } }));
  assert.strictEqual(status.status, 'pending');
  assert.strictEqual(status.plan, 'pro');
});

test('status of unknown order', async () => {
  const res = await call('status', { query: { order: '0123456789abcdef' } });
  assert.strictEqual(parse(res).status, 'unknown');
});

test('status rejects malformed order id', async () => {
  const res = await call('status', { query: { order: '../../etc' } });
  assert.strictEqual(res.statusCode, 400);
});

test('notify rejects wrong secret', async () => {
  const order = parse(await checkout('basic'));
  const res = await notify(paidFields(order.label, '50.00'), 'wrong');
  assert.strictEqual(res.statusCode, 403);
});

test('notify rejects broken signature', async () => {
  const order = parse(await checkout('basic'));
  const fields = { ...paidFields(order.label, '50.00'), sha1_hash: 'a'.repeat(40) };
  const res = await call('notify', {
    method: 'POST',
    query: { secret: process.env.YOOMONEY_NOTIFY_SECRET },
    body: new URLSearchParams(fields).toString(),
  });
  assert.strictEqual(res.statusCode, 403);
});

test('notify pays order and issues client-compatible code', async () => {
  const order = parse(await checkout('max'));
  const res = await notify(paidFields(order.label, '150.00'));
  assert.strictEqual(res.statusCode, 200);
  assert.strictEqual(res.body, '*ok*');

  const status = parse(await call('status', { query: { order: order.label } }));
  assert.strictEqual(status.status, 'paid');
  assert.strictEqual(status.plan, 'max');
  assert.strictEqual(status.days, 7);
  assert.match(status.code, /^KUB-A7-[0-9A-F]{4}-[0-9A-F]{8}$/);
  assert.ok(clientAccepts(status.code), `клиент отвергнет код ${status.code}`);
});

test('repeated notify keeps the same code', async () => {
  const order = parse(await checkout('pro'));
  const first = parse(await call('status', { query: { order: order.label } }));
  await notify(paidFields(order.label, '100.00'));
  const second = parse(await call('status', { query: { order: order.label } }));
  await notify(paidFields(order.label, '100.00'));
  const third = parse(await call('status', { query: { order: order.label } }));
  assert.strictEqual(first.status, 'pending');
  assert.strictEqual(second.status, 'paid');
  assert.strictEqual(third.code, second.code);
});

test('notify ignores underpayment', async () => {
  const order = parse(await checkout('pro'));
  await notify(paidFields(order.label, '10.00'));
  const status = parse(await call('status', { query: { order: order.label } }));
  assert.strictEqual(status.status, 'pending');
});

test('test notification does not activate anything', async () => {
  const order = parse(await checkout('basic'));
  const res = await notify({ ...paidFields(order.label, '50.00'), test_notification: 'true' });
  assert.strictEqual(res.statusCode, 200);
  const status = parse(await call('status', { query: { order: order.label } }));
  assert.strictEqual(status.status, 'pending');
});

test('notify with foreign label is ignored', async () => {
  const res = await notify(paidFields('fedcba9876543210', '500.00'));
  assert.strictEqual(res.statusCode, 200);
  const status = parse(await call('status', { query: { order: 'fedcba9876543210' } }));
  assert.strictEqual(status.status, 'unknown');
});

test('notify accepts hash variant with withdraw_amount', async () => {
  const order = parse(await checkout('basic'));
  const fields = paidFields(order.label, '50.00');
  const line = ['notification_type', 'operation_id', 'amount', 'withdraw_amount', 'currency', 'datetime', 'sender', 'codepro']
    .map((k) => String(fields[k])).concat([process.env.YOOMONEY_NOTIFY_SECRET, fields.label]).join('&');
  const body = new URLSearchParams({ ...fields, sha1_hash: crypto.createHash('sha1').update(line).digest('hex') }).toString();
  const res = await call('notify', { method: 'POST', query: { secret: process.env.YOOMONEY_NOTIFY_SECRET }, body });
  assert.strictEqual(res.statusCode, 200);
  const status = parse(await call('status', { query: { order: order.label } }));
  assert.strictEqual(status.status, 'paid');
});

const adminCall = (payload) => call('admin', { method: 'POST', body: JSON.stringify(payload) });

test('settings defaults to null (use game-config.json)', async () => {
  const res = await call('settings');
  assert.strictEqual(res.statusCode, 200);
  assert.deepStrictEqual(parse(res), { subscriptionMode: null });
});

test('admin rejects wrong password', async () => {
  const res = await adminCall({ action: 'login', password: 'wrong' });
  assert.strictEqual(res.statusCode, 403);
  assert.strictEqual(parse(res).error, 'bad-password');
});

test('admin login succeeds with server password', async () => {
  const res = await adminCall({ action: 'login', password: process.env.ADMIN_PASSWORD });
  assert.strictEqual(res.statusCode, 200);
  assert.strictEqual(parse(res).ok, true);
});

test('admin toggles subscription mode globally', async () => {
  const off = parse(await adminCall({ action: 'set', subscriptionMode: false, password: process.env.ADMIN_PASSWORD }));
  assert.strictEqual(off.subscriptionMode, false);
  assert.deepStrictEqual(parse(await call('settings')), { subscriptionMode: false });

  const on = parse(await adminCall({ action: 'set', subscriptionMode: true, password: process.env.ADMIN_PASSWORD }));
  assert.strictEqual(on.subscriptionMode, true);
  assert.deepStrictEqual(parse(await call('settings')), { subscriptionMode: true });
});

test('admin set rejects bad payload and unauthenticated requests', async () => {
  assert.strictEqual((await adminCall({ action: 'set', subscriptionMode: 'no', password: process.env.ADMIN_PASSWORD })).statusCode, 400);
  assert.strictEqual((await adminCall({ action: 'set', subscriptionMode: false, password: 'nope' })).statusCode, 403);
  assert.deepStrictEqual(parse(await call('settings')), { subscriptionMode: true });
});

test('admin changes password and old password stops working', async () => {
  const next = 'new-owner-password-456';
  assert.strictEqual((await adminCall({ action: 'password', password: process.env.ADMIN_PASSWORD, newPassword: 'short' })).statusCode, 400);
  assert.strictEqual((await adminCall({ action: 'password', password: process.env.ADMIN_PASSWORD, newPassword: next })).statusCode, 200);
  assert.strictEqual((await adminCall({ action: 'login', password: process.env.ADMIN_PASSWORD })).statusCode, 403);
  assert.strictEqual((await adminCall({ action: 'login', password: next })).statusCode, 200);
});
