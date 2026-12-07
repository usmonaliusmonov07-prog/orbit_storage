import { randomUUID } from 'node:crypto';
import { need, now, textField, json, jsonBody } from './core.mjs';

const GiB = 1024 ** 3;
export const PLANS = Object.freeze([
  ['free', 'Start', 5, 0, 'UZS'],
  ['plus', 'Plus', 10, 99000, 'UZS'],
  ['pro', 'Pro', 20, 199000, 'UZS'],
  ['business', 'Business', 50, 449000, 'UZS'],
  ['scale', 'Scale', 100, 849000, 'UZS'],
  ['studio', 'Studio', 200, 1599000, 'UZS'],
  ['enterprise', 'Enterprise', 500, 3499000, 'UZS'],
  ['max', 'Max', 1024, 6499000, 'UZS']
].map(([id, name, gb, amount, currency]) => Object.freeze({ id, name, gb, quota_bytes: gb * GiB, amount, currency, period_days: amount ? 30 : 0 })));
export const publicUser = u => ({ id: u.id ?? u.user_id, username: u.username, role: u.role, full_name: u.full_name || '' });
export function registrationFields(body) {
  const full_name = textField(body.full_name, 'Ism va familiya', 100);
  const email = textField(body.email, 'Email', 254).toLowerCase();
  const phone = textField(body.phone, 'Telefon', 25);
  need(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 400, 'Email manzilini to‘g‘ri kiriting.');
  need(/^\+?[0-9 ()-]{7,25}$/.test(phone) && phone.replace(/\D/g, '').length >= 7, 400, 'Telefon raqamini to‘g‘ri kiriting.');
  need(body.accept_terms === true, 400, 'Tarif va saqlash shartlarini qabul qiling.');
  need(PLANS.some(p => p.id === body.plan_id), 400, 'Tarifni tanlang.');
  return { full_name, email, phone };
}
export class Billing {
  constructor(store, config) {
    this.store = store; this.config = config;
    store.db.exec(`CREATE TABLE IF NOT EXISTS payment_receipts (
      order_id TEXT PRIMARY KEY REFERENCES billing_orders(id), currency TEXT NOT NULL,
      transaction_id TEXT NOT NULL, verified_by INTEGER NOT NULL REFERENCES users(id),
      created_at INTEGER NOT NULL, UNIQUE(currency,transaction_id));`);
  }
  account(userId) {
    const user = this.store.get('SELECT id,role FROM users WHERE id=?', userId);
    need(user, 401, 'Hisob topilmadi.');
    if (user.role === 'admin') return { plan: { id: 'admin', name: 'Server administratori', quota_bytes: this.config.quota, amount: 0, currency: 'UZS', period_days: 0 }, expires_at: null, expired: false };
    const sub = this.store.get('SELECT * FROM subscriptions WHERE user_id=?', userId);
    const expired = !!sub?.expires_at && sub.expires_at <= now();
    const plan = PLANS.find(p => p.id === (expired ? 'free' : sub?.plan_id)) || PLANS[0];
    return { plan, expires_at: sub?.expires_at || null, expired };
  }
  reserved(userId) {
    return this.store.get("SELECT COALESCE(SUM(u.size),0) n FROM uploads u JOIN buckets b ON b.id=u.bucket_id WHERE b.owner_id=? AND u.state IN ('uploading','completing')", userId).n;
  }
  checkQuota(userId, extra = 0) {
    need(this.store.used(userId) + this.reserved(userId) + extra <= this.account(userId).plan.quota_bytes, 507, 'Tarifdagi xotira yetarli emas. Billing bo‘limidan tarifni oshiring yoki eski fayllarni tozalang.', 'QUOTA_EXCEEDED');
  }
  createOrder(userId, planId) {
    const plan = PLANS.find(p => p.id === planId);
    need(plan && plan.amount > 0, 400, 'Pullik tarifni tanlang.');
    const current = this.account(userId);
    need(current.plan.id !== 'admin', 400, 'Administrator limiti server sozlamalarida boshqariladi.');
    need(plan.quota_bytes >= current.plan.quota_bytes, 409, 'Faol obuna davomida kichikroq tarifga o‘tib bo‘lmaydi. Obuna tugagach tanlang.');
    need(this.store.used(userId) + this.reserved(userId) <= plan.quota_bytes, 409, 'Tanlangan tarif mavjud fayllaringiz uchun yetarli emas.');
    const existing = this.store.get("SELECT * FROM billing_orders WHERE user_id=? AND status IN ('pending','submitted')", userId);
    if (existing) { need(existing.plan_id === planId, 409, 'Avval ochiq to‘lov arizasini yakunlang yoki bekor qiling.'); return existing; }
    const id = randomUUID();
    this.store.run('INSERT INTO billing_orders(id,user_id,plan_id,plan_name,quota_bytes,amount,currency,period_days,created_at) VALUES(?,?,?,?,?,?,?,?,?)', id, userId, plan.id, plan.name, plan.quota_bytes, plan.amount, plan.currency, plan.period_days, now());
    this.store.audit('billing.created', id, plan.name, userId);
    return this.store.get('SELECT * FROM billing_orders WHERE id=?', id);
  }
  async route(req, res, pathname, url, identity) {
    const uid = identity.user_id, method = req.method;
    if (!pathname.startsWith('/api/billing') && !pathname.startsWith('/api/admin/')) return false;
    need(!identity.api, 403, 'Billing faqat shaxsiy kabinet orqali boshqariladi.');
    if (pathname === '/api/billing' && method === 'GET') {
      const account = this.account(uid);
      json(res, 200, { ...account, used_bytes: this.store.used(uid), reserved_bytes: this.reserved(uid), plans: PLANS,
        payment: this.payme.info(), payment_mode: this.payme.ready ? 'payme' : 'manual', instructions: this.config.paymentInstructions,
        orders: this.store.all('SELECT * FROM billing_orders WHERE user_id=? ORDER BY created_at DESC LIMIT 100', uid) }); return true;
    }
    if (pathname === '/api/billing/orders' && method === 'POST') {
      const body = await jsonBody(req);
      json(res, 201, this.store.tx(() => this.createOrder(uid, body.plan_id))); return true;
    }

    let checkoutMatch = /^\/api\/billing\/orders\/([a-f0-9-]{36})(?:\/(checkout))?$/.exec(pathname);
    if (checkoutMatch && (method === 'GET' || (checkoutMatch[2] && method === 'POST'))) {
      const order = this.store.get('SELECT * FROM billing_orders WHERE id=? AND user_id=?', checkoutMatch[1], uid);
      need(order, 404, 'To‘lov arizasi topilmadi.');
      if (method === 'GET') { json(res, 200, { order, payment: this.payme.info() }); return true; }
      const body = await jsonBody(req);
      const current = this.store.get('SELECT * FROM billing_orders WHERE id=? AND user_id=?', order.id, uid);
      const origin = this.config.origin || ('http://' + req.headers.host);
      json(res, 200, this.payme.checkout(current, body, origin)); return true;
    }
    let match = /^\/api\/billing\/orders\/([a-f0-9-]{36})\/(submit|cancel)$/.exec(pathname);
    if (match && method === 'POST') {
      const body = await jsonBody(req);
      const order = this.store.get('SELECT * FROM billing_orders WHERE id=? AND user_id=?', match[1], uid);
      need(order, 404, 'To‘lov arizasi topilmadi.');
      need(!this.payme.hasTransaction(order.id), 409, 'Payme tranzaksiyasi boshlangan. Uni Payme orqali yakunlang yoki bekor qiling.');
      need(['pending', 'submitted'].includes(order.status), 409, 'Bu ariza yakunlangan.');
      if (match[2] === 'submit') {
        need(this.config.paymentInstructions, 409, 'Admin hali to‘lov ko‘rsatmalarini sozlamagan. Hozir pul yubormang.');
        const reference = textField(body.reference, 'Tranzaksiya raqami / to‘lov izohi', 200);
        this.store.run("UPDATE billing_orders SET status='submitted',reference=?,submitted_at=? WHERE id=?", reference, now(), order.id);
      } else this.store.run("UPDATE billing_orders SET status='cancelled',decided_at=? WHERE id=?", now(), order.id);
      this.store.audit(`billing.${match[2]}`, order.id, '', uid);
      json(res, 200, { ok: true }); return true;
    }
    if (pathname.startsWith('/api/admin/')) {
      need(identity.role === 'admin', 403, 'Faqat administrator uchun.');
      const page = Number(url.searchParams.get('page') || 1);
      need(Number.isInteger(page) && page >= 1 && page <= 100000, 400, 'Sahifa noto‘g‘ri.');
      if (pathname === '/api/admin/orders' && method === 'GET') {
        const status = url.searchParams.get('status') || 'submitted';
        need(['all', 'pending', 'submitted', 'approved', 'rejected', 'cancelled', 'refunded'].includes(status), 400, 'Holat noto‘g‘ri.');
        const where = status === 'all' ? '1=1' : 'x.status=?', params = status === 'all' ? [] : [status];
        json(res, 200, { items: this.store.all(`SELECT x.*,u.username,u.full_name,u.email,u.phone FROM billing_orders x JOIN users u ON u.id=x.user_id WHERE ${where} ORDER BY x.created_at DESC LIMIT 30 OFFSET ?`, ...params, (page - 1) * 30),
          total: this.store.get(`SELECT COUNT(*) n FROM billing_orders x WHERE ${where}`, ...params).n, page,
          payment: this.payme.info(), instructions: this.config.paymentInstructions, pending: this.store.get("SELECT COUNT(*) n FROM billing_orders WHERE status IN ('pending','submitted')").n }); return true;
      }
      if (pathname === '/api/admin/users' && method === 'GET') {
        json(res, 200, { items: this.store.all('SELECT id,username,role,full_name,email,phone,created_at FROM users ORDER BY id DESC LIMIT 30 OFFSET ?', (page - 1) * 30).map(u => ({ ...u, ...this.account(u.id), used_bytes: this.store.used(u.id) })), total: this.store.get('SELECT COUNT(*) n FROM users').n, page }); return true;
      }
      match = /^\/api\/admin\/orders\/([a-f0-9-]{36})\/(approve|reject)$/.exec(pathname);
      if (match && method === 'POST') {
        const body = await jsonBody(req);
        const result = this.store.tx(() => {
          const order = this.store.get('SELECT * FROM billing_orders WHERE id=?', match[1]);
          need(order, 404, 'To‘lov arizasi topilmadi.');
          if (match[2] === 'approve' && order.status === 'approved') return order;
          need(!this.payme.hasTransaction(order.id), 409, 'Payme tranzaksiyasi mavjud. Qo‘lda o‘zgartirib bo‘lmaydi.');
          need(['pending', 'submitted'].includes(order.status), 409, 'Ariza allaqachon yakunlangan.');
          const note = textField(body.note || '', 'Izoh', 500, match[2] === 'reject');
          if (match[2] === 'approve') {
            need(order.status === 'submitted' && body.payment_verified === true, 400, 'Haqiqiy to‘lov tushganini tekshirib, tasdiqlash belgisini qo‘ying.');
            const transactionId = textField(body.transaction_id, 'Tasdiqlangan tranzaksiya raqami', 200).toUpperCase();
            need(!this.store.get('SELECT order_id FROM payment_receipts WHERE currency=? AND transaction_id=?', order.currency, transactionId), 409, 'Bu tranzaksiya boshqa arizada tasdiqlangan.');
            this.store.run('INSERT INTO payment_receipts(order_id,currency,transaction_id,verified_by,created_at) VALUES(?,?,?,?,?)', order.id, order.currency, transactionId, uid, now());
            const account = this.account(order.user_id);
            need(account.plan.quota_bytes <= order.quota_bytes, 409, 'Joriy tarif bu arizadan kattaroq.');
            const until = (account.plan.id === order.plan_id ? Math.max(now(), account.expires_at || 0) : now()) + order.period_days * 86400000;
            this.store.run('UPDATE subscriptions SET plan_id=?,expires_at=?,updated_at=? WHERE user_id=?', order.plan_id, until, now(), order.user_id);
            this.store.run("UPDATE billing_orders SET status='approved',note=?,decided_at=?,decided_by=?,activated_until=? WHERE id=?", note, now(), uid, until, order.id);
          } else this.store.run("UPDATE billing_orders SET status='rejected',note=?,decided_at=?,decided_by=? WHERE id=?", note, now(), uid, order.id);
          this.store.audit(`billing.${match[2]}`, order.id, `Admin #${uid}. ${note}`, order.user_id);
          return this.store.get('SELECT * FROM billing_orders WHERE id=?', order.id);
        });
        json(res, 200, result); return true;
      }
    }
    return false;
  }
}
