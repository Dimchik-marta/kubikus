'use strict';

// Хранилище заказов. В облаке — YDB (serverless), локально (тесты) — каталог с JSON.

const fs = require('fs');
const path = require('path');

let cached = null;

function resetStore() {
  cached = null;
}

function fileStore(dir) {
  const ordersDir = path.join(dir, 'orders');
  fs.mkdirSync(ordersDir, { recursive: true });
  const fileOf = (label) => path.join(ordersDir, `${label}.json`);
  const settingsFile = path.join(dir, 'settings.json');
  const read = (label) => {
    try {
      return JSON.parse(fs.readFileSync(fileOf(label), 'utf8'));
    } catch (_) {
      return null;
    }
  };
  const readSettings = () => {
    try {
      return JSON.parse(fs.readFileSync(settingsFile, 'utf8')) || {};
    } catch (_) {
      return {};
    }
  };
  return {
    async createOrder(order) {
      fs.writeFileSync(fileOf(order.label), JSON.stringify(order));
      return order;
    },
    async getOrder(label) {
      return read(label);
    },
    async markPaid(label, code, opId) {
      const order = read(label);
      if (!order) return null;
      if (order.status === 'paid') return order;
      const next = { ...order, status: 'paid', code, op_id: opId, paid_at: Date.now() };
      fs.writeFileSync(fileOf(label), JSON.stringify(next));
      return next;
    },
    async getSetting(key) {
      const value = readSettings()[key];
      return typeof value === 'string' ? value : null;
    },
    async setSetting(key, value) {
      const all = readSettings();
      all[key] = String(value);
      fs.writeFileSync(settingsFile, JSON.stringify(all));
    },
  };
}

const METADATA_URL = 'http://169.254.169.254/computeMetadata/v1/instance/service-accounts/default/token';
let metadataToken = '';
let metadataUntil = 0;

// В Cloud Functions IAM-токен сервисного аккаунта берётся из metadata-сервиса.
function metadataAuthService() {
  const { Metadata } = require('@grpc/grpc-js');
  return {
    async getAuthMetadata() {
      if (!metadataToken || Date.now() >= metadataUntil) {
        const res = await fetch(METADATA_URL, { headers: { 'Metadata-Flavor': 'Google' } });
        if (!res.ok) throw new Error(`metadata ${res.status}`);
        const data = await res.json();
        metadataToken = data.access_token;
        metadataUntil = Date.now() + Math.max(60, (Number(data.expires_in) || 3600) - 300) * 1000;
      }
      const md = new Metadata();
      md.add('x-ydb-auth-ticket', metadataToken);
      return md;
    },
  };
}

function ydbStore() {
  const { Driver, TypedValues, getCredentialsFromEnv, getLogger } = require('ydb-sdk');
  const authService = process.env.YDB_SERVICE_ACCOUNT_KEY_FILE_CREDENTIALS
    ? getCredentialsFromEnv()
    : metadataAuthService();
  const driver = new Driver({
    endpoint: process.env.YDB_ENDPOINT || 'grpcs://ydb.serverless.yandexcloud.net:2135',
    database: process.env.YDB_DATABASE || '/ru-central1/b1gsduh6dga4rnfmlt7g/etn4e1hlt04dgmbbgvmv',
    authService,
    logger: getLogger({ level: 'error' }),
  });
  let ready = null;
  const ensure = async () => {
    if (!ready) {
      ready = driver.ready(15000).then((ok) => {
        if (!ok) throw new Error('ydb-timeout');
        return driver;
      });
    }
    return ready;
  };

  const upsert = async (o) => {
    const db = await ensure();
    return db.tableClient.withSessionRetry((session) => session.executeQuery(
      `UPSERT INTO orders (label, plan, amount, days, status, code, op_id, created_at, paid_at)
       VALUES ($label, $plan, $amount, $days, $status, $code, $op_id, $created_at, $paid_at);`,
      {
        $label: TypedValues.utf8(o.label),
        $plan: TypedValues.utf8(o.plan),
        $amount: TypedValues.int64(Number(o.amount)),
        $days: TypedValues.int64(Number(o.days)),
        $status: TypedValues.utf8(o.status),
        $code: TypedValues.utf8(o.code || ''),
        $op_id: TypedValues.utf8(o.op_id || ''),
        $created_at: TypedValues.int64(Number(o.created_at)),
        $paid_at: TypedValues.int64(Number(o.paid_at || 0)),
      },
    ));
  };

  const text = (v) => (v && v.textValue) || '';
  const num = (v) => Number(v && v.int64Value != null ? v.int64Value.toString() : 0);

  return {
    async createOrder(order) {
      await upsert(order);
      return order;
    },
    async getOrder(label) {
      const db = await ensure();
      const { resultSets } = await db.tableClient.withSessionRetry((session) => session.executeQuery(
        `SELECT label, plan, amount, days, status, code, op_id, created_at, paid_at
         FROM orders WHERE label = $label;`,
        { $label: TypedValues.utf8(label) },
      ));
      const rows = (resultSets && resultSets[0] && resultSets[0].rows) || [];
      if (!rows.length) return null;
      const items = rows[0].items || [];
      return {
        label: text(items[0]),
        plan: text(items[1]),
        amount: num(items[2]),
        days: num(items[3]),
        status: text(items[4]),
        code: text(items[5]),
        op_id: text(items[6]),
        created_at: num(items[7]),
        paid_at: num(items[8]),
      };
    },
    async markPaid(label, code, opId) {
      const order = await this.getOrder(label);
      if (!order) return null;
      if (order.status === 'paid') return order;
      const next = { ...order, status: 'paid', code, op_id: opId, paid_at: Date.now() };
      await upsert(next);
      return next;
    },
    async getSetting(key) {
      const db = await ensure();
      const { resultSets } = await db.tableClient.withSessionRetry((session) => session.executeQuery(
        'SELECT value FROM settings WHERE key = $key;',
        { $key: TypedValues.utf8(key) },
      ));
      const rows = (resultSets && resultSets[0] && resultSets[0].rows) || [];
      if (!rows.length) return null;
      return text((rows[0].items || [])[0]) || null;
    },
    async setSetting(key, value) {
      const db = await ensure();
      await db.tableClient.withSessionRetry((session) => session.executeQuery(
        `UPSERT INTO settings (key, value) VALUES ($key, $value);`,
        { $key: TypedValues.utf8(key), $value: TypedValues.utf8(String(value)) },
      ));
    },
  };
}

function buildStore() {
  if (cached) return cached;
  const dir = process.env.KUB_DATA_DIR;
  cached = dir ? fileStore(dir) : ydbStore();
  return cached;
}

module.exports = { buildStore, resetStore };
