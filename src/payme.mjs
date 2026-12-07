import { randomUUID } from 'node:crypto';
import { need, now, safeEqual, json, jsonBody, textField } from './core.mjs';

const TIMEOUT = 43200000;
class RpcError extends Error {
  constructor(code, message, data) { super(message); this.code = code; this.data = data; }
}
const check = (yes, code, message, data) => { if (!yes) throw new RpcError(code, message, data); };
export class Payme {
  constructor(store, config, billing) {
    this.store = store; this.config = config; this.billing = billing;
    store.db.exec(`CREATE TABLE IF NOT EXISTS payme_checkouts (
      order_id TEXT PRIMARY KEY REFERENCES billing_orders(id), environment TEXT NOT NULL,
      payer_name TEXT NOT NULL, amount INTEGER NOT NULL, created_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS payme_transactions (
      id TEXT PRIMARY KEY, transaction_id TEXT NOT NULL UNIQUE, order_id TEXT NOT NULL REFERENCES billing_orders(id),
      environment TEXT NOT NULL, amount INTEGER NOT NULL, payme_time INTEGER NOT NULL,
      create_time INTEGER NOT NULL, perform_time INTEGER NOT NULL DEFAULT 0, cancel_time INTEGER NOT NULL DEFAULT 0,
      state INTEGER NOT NULL DEFAULT 1, reason INTEGER);
      CREATE UNIQUE INDEX IF NOT EXISTS payme_active_order ON payme_transactions(order_id) WHERE state IN (1,2);
      CREATE INDEX IF NOT EXISTS payme_time ON payme_transactions(environment,payme_time);
      CREATE TABLE IF NOT EXISTS payme_fiscal (
      transaction_id TEXT REFERENCES payme_transactions(id), type TEXT NOT NULL, data TEXT NOT NULL,
      PRIMARY KEY(transaction_id,type));`);
  }
  get environment() { return this.config.paymeTest ? 'test' : 'live'; }
  get ready() { return !!(this.config.paymeMerchantId && this.config.paymeKey && (this.config.paymeTest || this.config.origin.startsWith('https://'))); }
  info() { return { provider: 'payme', ready: this.ready, test_mode: this.config.paymeTest,
    recipient_name: this.config.recipientName, recipient_card: this.config.recipientCard }; }
  checkout(order, body, origin) {
    need(this.ready, 503, 'Payme kassasi hali ulanmagan. Administrator Merchant ID, maxfiy kalit va HTTPS manzilni sozlashi kerak.');
    need(order.status === 'pending', 409, 'Bu ariza to‘lov uchun ochiq emas.');
    need(order.currency === 'UZS', 409, 'Bu eski ariza boshqa valyutada. Uni bekor qilib yangi tarifni tanlang.');
    need(Number.isSafeInteger(body.amount) && body.amount === order.amount, 400, 'To‘lov summasi tanlangan tarif narxiga teng bo‘lishi kerak.');
    const name = textField(body.payer_name, 'To‘lovchining ism-familiyasi', 100);
    const existing = this.store.get('SELECT * FROM payme_checkouts WHERE order_id=?', order.id);
    need(!existing || existing.environment === this.environment, 409, 'Ariza boshqa Payme muhitida yaratilgan. Yangi ariza oching.');
    this.store.run('INSERT INTO payme_checkouts(order_id,environment,payer_name,amount,created_at) VALUES(?,?,?,?,?) ON CONFLICT(order_id) DO UPDATE SET payer_name=excluded.payer_name', order.id, this.environment, name, order.amount * 100, now());
    const callback = origin + '/#/checkout?order=' + order.id;
    const params = 'm=' + this.config.paymeMerchantId + ';ac.order_id=' + order.id + ';a=' + (order.amount * 100) + ';l=uz;c=' + callback;
    const url = (this.config.paymeTest ? 'https://test.paycom.uz/' : 'https://checkout.paycom.uz/') + Buffer.from(params).toString('base64');
    this.store.audit('billing.checkout', order.id, 'Payme ' + this.environment, order.user_id);
    return { url, amount: order.amount, currency: order.currency, test_mode: this.config.paymeTest };
  }
  expire() {
    this.store.run('UPDATE payme_transactions SET state=-1,reason=4,cancel_time=? WHERE state=1 AND payme_time<=?', now(), now()-TIMEOUT);
  }
  hasTransaction(orderId) { this.expire(); return !!this.store.get('SELECT id FROM payme_transactions WHERE order_id=? AND state IN (1,2)', orderId); }
  order(params) {
    check(params.account && typeof params.account.order_id === 'string', -31050, 'Buyurtma raqami noto‘g‘ri.', 'order_id');
    const order = this.store.get('SELECT o.*,c.environment,c.amount checkout_amount FROM billing_orders o JOIN payme_checkouts c ON c.order_id=o.id WHERE o.id=?', params.account.order_id);
    check(order && order.environment === this.environment, -31050, 'Buyurtma topilmadi.', 'order_id');
    check(Number.isSafeInteger(params.amount) && params.amount === order.amount*100 && params.amount === order.checkout_amount && order.currency === 'UZS', -31001, 'Summa noto‘g‘ri.');
    return order;
  }
  transaction(params) {
    check(typeof params.id === 'string' && params.id.length <= 100, -32600, 'Tranzaksiya raqami noto‘g‘ri.');
    const row = this.store.get('SELECT * FROM payme_transactions WHERE id=? AND environment=?', params.id, this.environment);
    check(row, -31003, 'Tranzaksiya topilmadi.'); return row;
  }
  detail(row) { return { create_time: row.create_time, perform_time: row.perform_time, cancel_time: row.cancel_time, transaction: row.transaction_id, state: row.state, reason: row.reason }; }
  createResult(row) { return { create_time: row.create_time, transaction: row.transaction_id, state: row.state }; }
  performResult(row) { return { perform_time: row.perform_time, transaction: row.transaction_id, state: row.state }; }
  cancelResult(row) { return { cancel_time: row.cancel_time, transaction: row.transaction_id, state: row.state }; }
  rebuild(userId) {
    let plan = 'free', expires = null;
    for (const o of this.store.all("SELECT * FROM billing_orders WHERE user_id=? AND status='approved' ORDER BY decided_at,rowid", userId)) {
      expires = (plan === o.plan_id ? Math.max(expires || 0, o.decided_at) : o.decided_at) + o.period_days*86400000;
      plan = o.plan_id;
      this.store.run('UPDATE billing_orders SET activated_until=? WHERE id=?', expires, o.id);
    }
    this.store.run('UPDATE subscriptions SET plan_id=?,expires_at=?,updated_at=? WHERE user_id=?', plan, expires, now(), userId);
  }
  dispatch(method, p) {
    this.expire();
    if (method === 'CheckPerformTransaction') {
      const o = this.order(p);
      check(o.status === 'pending' && !this.hasTransaction(o.id), -31008, 'Buyurtma band yoki yakunlangan.');
      return { allow: true };
    }
    if (method === 'CreateTransaction') {
      const o = this.order(p);
      check(typeof p.id === 'string' && p.id.length > 0 && p.id.length <= 100 && Number.isSafeInteger(p.time) && p.time > 0 && p.time <= now()+60000, -32600, 'Tranzaksiya parametrlari noto‘g‘ri.');
      const old = this.store.get('SELECT * FROM payme_transactions WHERE id=?', p.id);
      if (old) {
        check(old.order_id === o.id && old.amount === p.amount && old.environment === this.environment && old.payme_time === p.time, -31008, 'Tranzaksiya ma’lumotlari mos emas.');
        check(old.state === 1 || old.state === 2, -31008, 'Tranzaksiya bekor qilingan.');
        return this.createResult(old);
      }
      check(o.status === 'pending' && !this.hasTransaction(o.id) && p.time > now()-TIMEOUT, -31008, 'Buyurtma band yoki to‘lov vaqti tugagan.');
      this.store.run('INSERT INTO payme_transactions(id,transaction_id,order_id,environment,amount,payme_time,create_time) VALUES(?,?,?,?,?,?,?)', p.id, randomUUID(), o.id, this.environment, p.amount, p.time, now());
      return this.createResult(this.transaction(p));
    }
    if (method === 'PerformTransaction') {
      const tx = this.transaction(p);
      if (tx.state === 2) return this.performResult(tx);
      check(tx.state === 1, -31008, 'Tranzaksiya bekor qilingan.');
      const order = this.store.get('SELECT * FROM billing_orders WHERE id=?', tx.order_id);
      check(order.status === 'pending', -31008, 'Buyurtma yakunlangan.');
      this.store.tx(() => {
        const time = now(), account = this.billing.account(order.user_id);
        const until = (account.plan.id === order.plan_id ? Math.max(time, account.expires_at || 0) : time) + order.period_days*86400000;
        this.store.run('UPDATE subscriptions SET plan_id=?,expires_at=?,updated_at=? WHERE user_id=?', order.plan_id, until, time, order.user_id);
        this.store.run("UPDATE billing_orders SET status='approved',reference=?,note=?,decided_at=?,activated_until=? WHERE id=?", 'Payme: '+tx.id, this.environment === 'test' ? 'Payme sandbox sinovi' : 'Payme orqali tasdiqlandi', time, until, order.id);
        this.store.run('UPDATE payme_transactions SET state=2,perform_time=? WHERE id=?', time, tx.id);
        this.store.audit('billing.payme_paid', order.id, tx.id, order.user_id);
      });
      return this.performResult(this.transaction(p));
    }
    if (method === 'CancelTransaction') {
      const tx = this.transaction(p);
      if (tx.state < 0) return this.cancelResult(tx);
      check(Number.isInteger(p.reason) && p.reason >= 1 && p.reason <= 10, -32600, 'Bekor qilish sababi noto‘g‘ri.');
      this.store.tx(() => {
        this.store.run('UPDATE payme_transactions SET state=?,cancel_time=?,reason=? WHERE id=?', tx.state === 2 ? -2 : -1, now(), p.reason, tx.id);
        if (tx.state === 2) {
          const order = this.store.get('SELECT * FROM billing_orders WHERE id=?', tx.order_id);
          this.store.run("UPDATE billing_orders SET status='refunded',note='Payme orqali to‘lov bekor qilindi' WHERE id=?", order.id);
          this.rebuild(order.user_id);
          this.store.audit('billing.payme_refund', order.id, tx.id, order.user_id);
        }
      });
      return this.cancelResult(this.transaction(p));
    }
    if (method === 'CheckTransaction') return this.detail(this.transaction(p));
    if (method === 'GetStatement') {
      check(Number.isSafeInteger(p.from) && Number.isSafeInteger(p.to) && p.from >= 0 && p.to >= p.from, -32600, 'Vaqt oralig‘i noto‘g‘ri.');
      return { transactions: this.store.all('SELECT * FROM payme_transactions WHERE environment=? AND payme_time>=? AND payme_time<=? ORDER BY payme_time,id', this.environment, p.from, p.to).map(t => ({ ...this.detail(t), id: t.id, time: t.payme_time, amount: t.amount, account: { order_id: t.order_id } })) };
    }
    if (method === 'SetFiscalData') {
      const tx = this.transaction(p);
      check(['PERFORM','CANCEL'].includes(p.type) && p.fiscal_data && typeof p.fiscal_data === 'object' && !Array.isArray(p.fiscal_data), -32602, 'Fiskal ma’lumot noto‘g‘ri.');
      this.store.run('INSERT INTO payme_fiscal(transaction_id,type,data) VALUES(?,?,?) ON CONFLICT(transaction_id,type) DO UPDATE SET data=excluded.data', tx.id, p.type, JSON.stringify(p.fiscal_data));
      return { success: true };
    }
    throw new RpcError(-32601, 'Usul topilmadi.', method);
  }
  async handle(req, res) {
    let id = null;
    try {
      check(req.method === 'POST', -32300, 'POST usulidan foydalaning.');
      check(this.ready, -32504, 'Payme sozlanmagan.');
      const expected = 'Basic ' + Buffer.from(this.config.paymeLogin+':'+this.config.paymeKey).toString('base64');
      check(safeEqual(req.headers.authorization || '', expected), -32504, 'Ruxsat yo‘q.');
      // Payme documents text/json as well as application/json.
      const mime = (req.headers['content-type'] || '').split(';')[0].trim();
      check(['application/json','text/json'].includes(mime), -32600, 'JSON yuboring.');
      req.headers['content-type'] = 'application/json';
      let body; try { body = await jsonBody(req, 64*1024); } catch { throw new RpcError(-32700,'JSON noto‘g‘ri.'); }
      id = body.id ?? null;
      check((Number.isInteger(id) || typeof id === 'string' || id === null) && typeof body.method === 'string' && body.params && typeof body.params === 'object' && !Array.isArray(body.params), -32600, 'RPC formati noto‘g‘ri.');
      json(res, 200, { jsonrpc: '2.0', id, result: this.dispatch(body.method, body.params) });
    } catch (e) {
      const code = e instanceof RpcError ? e.code : -32400, message = e instanceof RpcError ? e.message : 'Serverda xatolik.';
      json(res, 200, { jsonrpc:'2.0', id, error: { code, message: { uz: message, ru: message, en: message }, ...(e.data !== undefined ? { data: e.data } : {}) } });
      req.resume();
    }
  }
}
