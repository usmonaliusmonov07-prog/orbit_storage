import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createApplication } from '../src/app.mjs';
import { hash } from '../src/core.mjs';
const GiB = 1024 ** 3, password = 'Strong-Billing-Test-2026';
let app, base, directory, admin, alice, bob, bucket, upload, file, share, key, order;
function client() {
  return { cookie: '', csrf: '', user: null, async request(route, method = 'GET', body, headers = {}) {
    const response = await fetch(base + route, { method, headers: { Cookie: this.cookie, 'X-CSRF-Token': this.csrf, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: body !== undefined ? JSON.stringify(body) : undefined });
    const data = await response.json().catch(() => null);
    if (response.headers.get('set-cookie')) this.cookie = response.headers.get('set-cookie').split(';')[0];
    if (data?.csrf) { this.csrf = data.csrf; this.user = data.user; }
    return { status: response.status, data };
  }};
}
const signup = (username, plan_id = 'free') => ({ username, password, plan_id, full_name: username + ' Test', email: username + '@example.com', phone: '+998901234567', accept_terms: true });
async function finish(c, row) {
  let r = await c.request(`/api/uploads/${row.id}/complete`, 'POST'); assert.equal(r.status, 202, JSON.stringify(r));
  for (let i = 0; i < 100 && r.data.state === 'completing'; i++) { await new Promise(resolve => setTimeout(resolve, 20)); r = await c.request(`/api/uploads/${row.id}`); }
  assert.equal(r.data.state, 'complete'); return r.data;
}
before(async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'orbit-billing-'));
  app = await createApplication({ directory, quota: 20 * GiB, paymentInstructions: 'TEST ONLY: send reference after administrator checks payment.' }); base = await app.listen(0);
  admin = client(); alice = client(); bob = client();
});
after(async () => { await app?.close(); await rm(directory, { recursive: true, force: true }); });

test('catalog prices, registration validation and privileged first setup', async () => {
  const catalog = await client().request('/api/plans'); assert.equal(catalog.status, 200);
  assert.deepEqual(catalog.data.plans.map(p => [p.gb,p.amount,p.currency]), [[5,0,'UZS'],[10,99000,'UZS'],[20,199000,'UZS'],[50,449000,'UZS'],[100,849000,'UZS'],[200,1599000,'UZS'],[500,3499000,'UZS'],[1024,6499000,'UZS']]);
  assert.equal((await alice.request('/api/register','POST',signup('alice'))).status,409);
  assert.equal((await admin.request('/api/setup','POST',{username:'admin',password})).status,200);
  assert.equal(admin.user.role,'admin');
  for (const bad of [{plan_id:'forged'},{accept_terms:false},{email:'invalid'},{full_name:''},{phone:'abc'},{password:'short'}]) assert.equal((await alice.request('/api/register','POST',{...signup('alice'),...bad})).status,400);
  const result = await alice.request('/api/register','POST',{...signup('alice','pro'),role:'admin',quota_bytes:100*GiB,amount:0}); assert.equal(result.status,200); assert.equal(alice.user.role,'user');
  assert.equal((await bob.request('/api/register','POST',signup('bob'))).status,200);
  assert.equal((await client().request('/api/register','POST',signup('alice'))).status,409);
  assert.equal((await client().request('/api/register','POST',{...signup('other'),email:'ALICE@EXAMPLE.COM'})).status,409);
});
test('paid selection starts free; server creates authoritative invoice',async()=>{
  const a=(await alice.request('/api/billing')).data; order=a.orders[0];
  assert.equal(a.plan.id,'free'); assert.equal(a.plan.quota_bytes,5*GiB); assert.equal(order.amount,199000); assert.equal(order.currency,'UZS'); assert.equal(order.status,'pending');
  assert.equal((await alice.request('/api/billing/orders','POST',{plan_id:'pro',amount:1})).data.id,order.id);
  assert.equal((await alice.request('/api/billing/orders','POST',{plan_id:'plus'})).status,409);
  assert.equal((await alice.request('/api/admin/users')).status,403);
  assert.equal((await alice.request(`/api/admin/orders/${order.id}/approve`,'POST',{payment_verified:true})).status,403);
  assert.equal((await alice.request('/api/billing/orders','POST',{plan_id:'max'},{'X-CSRF-Token':'bad'})).status,403);
});
test('tenant isolation covers buckets, uploads, objects, shares, credentials, audit and stats',async()=>{
  bucket=(await alice.request('/api/buckets','POST',{name:'alice-private'})).data;
  upload=(await alice.request('/api/uploads','POST',{bucket_id:bucket.id,key:'secret.txt',size:0,fingerprint:'a'.repeat(64)})).data;
  file=await finish(alice,upload);
  share=(await alice.request(`/api/objects/${file.object_id}/share`,'POST',{hours:1})).data;
  key=(await alice.request('/api/keys','POST',{label:'Alice key',scope:'write'})).data;
  for (const c of [bob,admin]) {
    for(const route of ['/api/buckets','/api/objects','/api/uploads','/api/shares','/api/keys']) assert.equal((await c.request(route)).data.items.length,0,route);
    for(const [route,method,body] of [
      [`/api/buckets/${bucket.id}`,'DELETE'],['/api/uploads','POST',{bucket_id:bucket.id,key:'hack',size:0,fingerprint:'b'.repeat(64)}],
      [`/api/uploads/${upload.id}`,'GET'],[`/api/uploads/${upload.id}`,'DELETE'],[`/api/uploads/${upload.id}/complete`,'POST'],[`/api/uploads/${upload.id}/parts/0`,'PUT',{}],
      [`/api/objects/${file.object_id}`,'GET'],[`/api/objects/${file.object_id}/download`,'GET'],[`/api/objects/${file.object_id}`,'DELETE'],[`/api/objects/${file.object_id}/restore`,'POST'],[`/api/objects/${file.object_id}/versions`,'POST',{version_id:file.version_id}],
      [`/api/objects/${file.object_id}/share`,'POST',{hours:1}],[`/api/objects/${file.object_id}/purge`,'DELETE'],[`/api/shares/${share.id}`,'DELETE'],[`/api/keys/${key.id}`,'DELETE']
    ]) assert.equal((await c.request(route,method,body)).status,404,route);
    assert.equal((await c.request(`/api/objects?bucket=${bucket.id}`)).data.total,0);
    assert.equal((await c.request('/api/stats')).data.objects,0);
    assert.ok((await c.request('/api/activity')).data.items.every(x=>x.owner_id===c.user.id));
  }
  assert.equal((await bob.request(`/api/billing/orders/${order.id}/cancel`,'POST',{})).status,404);
  const scoped=await client().request('/api/buckets','GET',undefined,{Authorization:`Bearer ${key.token}`});assert.equal(scoped.data.items[0].id,bucket.id);
  assert.equal((await client().request('/api/billing','GET',undefined,{Authorization:`Bearer ${key.token}`})).status,403);
  assert.equal((await client().request('/api/admin/users','GET',undefined,{Authorization:`Bearer ${key.token}`})).status,403);
  assert.equal((await fetch(base+share.path)).status,200);
  assert.equal((await bob.request('/api/system')).data.storage_path,undefined);
});
test('manual payment requires instructions, submitted state and verification; duplicate approval is idempotent',async()=>{
  assert.equal((await admin.request(`/api/admin/orders/${order.id}/approve`,'POST',{payment_verified:true,transaction_id:'TX-A'})).status,400);
  const instructions=app.config.paymentInstructions;app.config.paymentInstructions='';
  assert.equal((await alice.request(`/api/billing/orders/${order.id}/submit`,'POST',{reference:'TX-A'})).status,409);app.config.paymentInstructions=instructions;
  assert.equal((await alice.request(`/api/billing/orders/${order.id}/submit`,'POST',{reference:'TX-A'})).status,200);
  assert.equal((await alice.request('/api/billing')).data.plan.id,'free');
  assert.equal((await admin.request(`/api/admin/orders/${order.id}/approve`,'POST',{})).status,400);
  const responses=await Promise.all([1,2].map(()=>admin.request(`/api/admin/orders/${order.id}/approve`,'POST',{payment_verified:true,transaction_id:'TX-A'})));
  assert.ok(responses.every(r=>r.status===200));assert.equal(responses[0].data.activated_until,responses[1].data.activated_until);
  const data=(await alice.request('/api/billing')).data;assert.equal(data.plan.id,'pro');assert.ok(data.expires_at>Date.now()+29*86400000);assert.ok(data.expires_at<Date.now()+31*86400000);
  assert.equal((await admin.request(`/api/admin/orders/${order.id}/reject`,'POST',{note:'late'})).status,409);
});
test('renewal extends once; repeated bank receipt cannot fund a second order',async()=>{
  const before=(await alice.request('/api/billing')).data.expires_at;
  const renewal=(await alice.request('/api/billing/orders','POST',{plan_id:'pro'})).data;
  await alice.request(`/api/billing/orders/${renewal.id}/submit`,'POST',{reference:'TX-A'});
  assert.equal((await admin.request(`/api/admin/orders/${renewal.id}/approve`,'POST',{payment_verified:true,transaction_id:'TX-A'})).status,409);
  assert.equal((await alice.request('/api/billing')).data.expires_at,before);
  assert.equal((await admin.request(`/api/admin/orders/${renewal.id}/approve`,'POST',{payment_verified:true,transaction_id:'TX-B'})).status,200);
  assert.equal((await alice.request('/api/billing')).data.expires_at,before+30*86400000);
  assert.equal((await alice.request('/api/billing/orders','POST',{plan_id:'plus'})).status,409);
});
test('rejected/cancelled orders do not activate plans; forged amount cannot activate a bigger plan',async()=>{
  const row=(await bob.request('/api/billing/orders','POST',{plan_id:'business',amount:0,currency:'UZS'})).data;
  assert.equal(row.amount,449000);assert.equal(row.currency,'UZS');
  assert.equal((await admin.request(`/api/admin/orders/${row.id}/reject`,'POST',{})).status,400);
  assert.equal((await admin.request(`/api/admin/orders/${row.id}/reject`,'POST',{note:'To‘lov topilmadi'})).status,200);
  assert.equal((await bob.request('/api/billing')).data.plan.id,'free');
  const cancelled=(await bob.request('/api/billing/orders','POST',{plan_id:'plus'})).data;
  await bob.request(`/api/billing/orders/${cancelled.id}/cancel`,'POST',{});
  assert.equal((await admin.request(`/api/admin/orders/${cancelled.id}/approve`,'POST',{payment_verified:true,transaction_id:'TX-C'})).status,409);
});
test('expired subscriptions retain files and downloads while restricting uploads including old reservations',async()=>{
  // Model a 6 GiB historical version without creating a large test file.
  const synthetic=randomUUID();app.store.run('INSERT INTO versions(id,object_id,number,size,sha256,mime,created_at) VALUES(?,?,?,?,?,?,?)',synthetic,file.object_id,2,6*GiB,'c'.repeat(64),'application/octet-stream',Date.now());
  const pending=(await alice.request('/api/uploads','POST',{bucket_id:bucket.id,key:'expiry.txt',size:0,fingerprint:'c'.repeat(64)})).data;assert.ok(pending.id);
  app.store.run('UPDATE subscriptions SET expires_at=? WHERE user_id=?',Date.now()-1,alice.user.id);
  const data=(await alice.request('/api/billing')).data;assert.equal(data.expired,true);assert.equal(data.plan.quota_bytes,5*GiB);assert.equal(data.used_bytes,6*GiB);
  assert.equal((await alice.request('/api/uploads','POST',{bucket_id:bucket.id,key:'blocked',size:1,fingerprint:'d'.repeat(64)})).status,507);
  assert.equal((await alice.request(`/api/uploads/${pending.id}/complete`,'POST')).status,507);
  assert.equal((await fetch(base+`/api/objects/${file.object_id}/download`,{headers:{Cookie:alice.cookie}})).status,200);
  assert.equal((await alice.request(`/api/objects/${file.object_id}`,'DELETE')).status,200);
  assert.equal((await alice.request('/api/stats')).data.used_bytes,6*GiB);
  await alice.request(`/api/objects/${file.object_id}/restore`,'POST');
  app.store.run('DELETE FROM versions WHERE id=?',synthetic);
  await alice.request(`/api/uploads/${pending.id}`,'DELETE');
});
test('simultaneous upload starts reserve account quota without oversubscription',async()=>{
  const synthetic=randomUUID();app.store.run('INSERT INTO versions(id,object_id,number,size,sha256,mime,created_at) VALUES(?,?,?,?,?,?,?)',synthetic,file.object_id,2,5*GiB-5,'c'.repeat(64),'application/octet-stream',Date.now());
  const results=await Promise.all(['one','two'].map(name=>alice.request('/api/uploads','POST',{bucket_id:bucket.id,key:name,size:4,fingerprint:hash(name)})));
  assert.deepEqual(results.map(r=>r.status).sort(),[201,507]);
  await alice.request(`/api/uploads/${results.find(r=>r.status===201).data.id}`,'DELETE');app.store.run('DELETE FROM versions WHERE id=?',synthetic);
});
test('password changes invalidate only the current user sessions; restart retains tenants and billing',async()=>{
  assert.equal((await alice.request('/api/password','POST',{current:password,password:'Changed-Account-Password-2026'})).status,200);
  assert.equal((await bob.request('/api/buckets')).status,200);assert.equal((await admin.request('/api/admin/users')).status,200);
  await app.close();app=await createApplication({directory});base=await app.listen(0);
  assert.equal((await alice.request('/api/objects')).data.total,1);
  assert.equal((await bob.request('/api/objects')).data.total,0);
  assert.equal((await alice.request('/api/billing')).data.orders.filter(o=>o.status==='approved').length,2);
  assert.equal(app.store.get('SELECT COUNT(*) n FROM payment_receipts').n,2);
  assert.equal((await admin.request('/api/admin/users')).data.total,3);
});
