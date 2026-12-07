import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createApplication} from '../src/app.mjs';
let app,base,directory,admin,user,other,order,params,until;
const key='TEST-ONLY-KEY-NOT-A-REAL-MERCHANT-KEY', password='Payme-test-password-2026';
const options=()=>({directory,paymeMerchantId:'testmerchant123',paymeKey:key,paymeTest:true,paymentInstructions:'Test manual fallback'});
function client(){return {cookie:'',csrf:'',user:null,async req(route,method='GET',body,extra={}){
 const r=await fetch(base+route,{method,headers:{cookie:this.cookie,'X-CSRF-Token':this.csrf,...(body===undefined?{}:{'Content-Type':'application/json'}),...extra},body:body===undefined?undefined:JSON.stringify(body)});
 const data=await r.json();if(r.headers.get('set-cookie'))this.cookie=r.headers.get('set-cookie').split(';')[0];if(data.csrf){this.csrf=data.csrf;this.user=data.user;}return {status:r.status,data};
}};}
async function rpc(method,p,authorization='Basic '+Buffer.from('Paycom:'+key).toString('base64')){
 const r=await fetch(base+'/api/payme',{method:'POST',headers:{'Content-Type':'text/json',Authorization:authorization},body:JSON.stringify({jsonrpc:'2.0',id:7,method,params:p})});
 assert.equal(r.status,200);return r.json();
}
async function newOrder(){const r=await user.req('/api/billing/orders','POST',{plan_id:'plus'});assert.equal(r.status,201);await user.req('/api/billing/orders/'+r.data.id+'/checkout','POST',{amount:99000,payer_name:'Test Customer'});return r.data;}
const txParams=o=>({id:'tx-'+o.id,time:Date.now(),amount:o.amount*100,account:{order_id:o.id}});
before(async()=>{
 directory=await mkdtemp(path.join(tmpdir(),'orbit-payme-'));app=await createApplication(options());base=await app.listen(0);
 admin=client();user=client();other=client();
 assert.equal((await admin.req('/api/setup','POST',{username:'admin',password})).status,200);
 for(const [c,name] of [[user,'payer'],[other,'other']])assert.equal((await c.req('/api/register','POST',{username:name,password,full_name:name+' Customer',email:name+'@example.com',phone:'+998901234567',plan_id:'free',accept_terms:true})).status,200);
});
after(async()=>{await app?.close();await rm(directory,{recursive:true,force:true});});
test('checkout enforces ownership, CSRF and exact UZS price; handoff grants no quota',async()=>{
 order=(await user.req('/api/billing/orders','POST',{plan_id:'plus',amount:1})).data;
 const route='/api/billing/orders/'+order.id+'/checkout';
 assert.equal((await other.req(route,'POST',{amount:99000,payer_name:'Other'})).status,404);
 assert.equal((await other.req('/api/billing/orders/'+order.id)).status,404);
 assert.equal((await user.req(route,'POST',{amount:1,payer_name:'Payer'})).status,400);
 assert.equal((await user.req(route,'POST',{amount:99000,payer_name:''})).status,400);
 assert.equal((await user.req(route,'POST',{amount:99000,payer_name:'Payer'},{'X-CSRF-Token':'bad'})).status,403);
 const r=await user.req(route,'POST',{amount:99000,payer_name:'Payer Customer'});assert.equal(r.status,200);
 const url=new URL(r.data.url);assert.equal(url.origin,'https://test.paycom.uz');
 const decoded=Buffer.from(url.pathname.slice(1),'base64').toString();assert.ok(decoded.includes('m=testmerchant123;ac.order_id='+order.id+';a=9900000;'));assert.ok(decoded.includes('c='+base+'/#/checkout?order='+order.id));
 assert.equal((await user.req('/api/billing')).data.plan.id,'free');
 assert.equal((await user.req('/api/billing/orders/'+order.id)).data.order.status,'pending');
 assert.ok(!JSON.stringify((await user.req('/api/billing')).data).includes(key));
 app.config.paymeKey='';assert.equal((await user.req(route,'POST',{amount:99000,payer_name:'Payer'})).status,503);app.config.paymeKey=key;
 params=txParams(order);
});
test('merchant authentication, amount and account checks reject forged activation',async()=>{
 assert.equal((await rpc('PerformTransaction',{id:params.id},'Basic wrong')).error.code,-32504);
 assert.equal((await rpc('CheckPerformTransaction',{...params,amount:1})).error.code,-31001);
 assert.equal((await rpc('CheckPerformTransaction',{...params,account:{order_id:'unknown'}})).error.code,-31050);
 assert.equal((await rpc('CheckPerformTransaction',params)).result.allow,true);
 assert.equal((await user.req('/api/billing')).data.plan.id,'free');
});
test('reserved transaction blocks manual races; verified perform activates exactly once',async()=>{
 const first=await rpc('CreateTransaction',params);assert.equal(first.result.state,1);
 assert.deepEqual((await rpc('CreateTransaction',params)).result,first.result);
 assert.equal((await rpc('CreateTransaction',{...params,id:'another'})).error.code,-31008);
 assert.equal((await rpc('CreateTransaction',{...params,time:params.time+1})).error.code,-31008);
 assert.equal((await user.req('/api/billing/orders/'+order.id+'/cancel','POST',{})).status,409);
 assert.equal((await user.req('/api/billing/orders/'+order.id+'/submit','POST',{reference:'fake'})).status,409);
 assert.equal((await admin.req('/api/admin/orders/'+order.id+'/reject','POST',{note:'manual'})).status,409);
 const paid=await rpc('PerformTransaction',{id:params.id});assert.equal(paid.result.state,2);
 until=(await user.req('/api/billing')).data.expires_at;
 assert.equal((await user.req('/api/billing')).data.plan.id,'plus');
 assert.deepEqual((await rpc('PerformTransaction',{id:params.id})).result,paid.result);
 assert.equal((await user.req('/api/billing')).data.expires_at,until);
 assert.equal((await rpc('CreateTransaction',params)).result.state,2);
});
test('receipt, inclusive statement and restart keep durable transaction state',async()=>{
 assert.equal((await rpc('SetFiscalData',{id:params.id,type:'PERFORM',fiscal_data:{receipt_id:123}})).result.success,true);
 const statement=(await rpc('GetStatement',{from:params.time,to:params.time})).result.transactions;
 assert.equal(statement.length,1);assert.equal(statement[0].account.order_id,order.id);assert.equal(statement[0].amount,9900000);
 await app.close();app=await createApplication(options());base=await app.listen(0);
 assert.equal((await rpc('CheckTransaction',{id:params.id})).result.state,2);
 assert.equal((await user.req('/api/billing')).data.expires_at,until);
 assert.equal(app.store.get('SELECT count(*) n FROM payme_fiscal').n,1);
});
test('refund removes only refunded grant and preserves a later paid renewal',async()=>{
 const next=await newOrder(), p=txParams(next);
 await rpc('CreateTransaction',p);await rpc('PerformTransaction',{id:p.id});
 assert.equal((await user.req('/api/billing')).data.expires_at,until+30*86400000);
 const refund=await rpc('CancelTransaction',{id:params.id,reason:5});assert.equal(refund.result.state,-2);
 assert.deepEqual((await rpc('CancelTransaction',{id:params.id,reason:5})).result,refund.result);
 const bill=(await user.req('/api/billing')).data;assert.equal(bill.plan.id,'plus');assert.ok(bill.expires_at<Date.now()+31*86400000);
 assert.equal(bill.orders.find(o=>o.id===order.id).status,'refunded');
 assert.equal((await rpc('PerformTransaction',{id:params.id})).error.code,-31008);
 await rpc('CancelTransaction',{id:p.id,reason:5});
 assert.equal((await user.req('/api/billing')).data.plan.id,'free');
});
test('expired and cancelled reservations cannot be performed and allow a fresh attempt',async()=>{
 const o=await newOrder(),p=txParams(o);await rpc('CreateTransaction',p);
 app.store.run('UPDATE payme_transactions SET payme_time=? WHERE id=?',Date.now()-43200001,p.id);
 const check=await rpc('CheckTransaction',{id:p.id});assert.equal(check.result.state,-1);assert.equal(check.result.reason,4);
 assert.equal((await rpc('PerformTransaction',{id:p.id})).error.code,-31008);
 const fresh={...p,id:p.id+'retry',time:Date.now()};assert.equal((await rpc('CreateTransaction',fresh)).result.state,1);
 assert.equal((await rpc('CancelTransaction',{id:fresh.id,reason:1})).result.state,-1);
 assert.equal((await user.req('/api/billing/orders/'+o.id+'/cancel','POST',{})).status,200);
});
test('environment isolation and malformed RPC do not grant a subscription',async()=>{
 const o=await newOrder(),p=txParams(o);
 app.config.paymeTest=false;app.config.origin='https://example.test';
 assert.throws(()=>app.payme.dispatch('CheckPerformTransaction',p),e=>e.code===-31050);
 assert.throws(()=>app.payme.checkout(o,{amount:99000,payer_name:'Payer'},'https://example.test'),e=>e.status===409 || e.statusCode===409);
 app.config.paymeTest=true;app.config.origin='';
 const r=await fetch(base+'/api/payme',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Basic '+Buffer.from('Paycom:'+key).toString('base64')},body:'broken'});
 assert.equal(r.status,200);assert.equal((await r.json()).error.code,-32700);
 assert.equal((await rpc('Unknown',{})).error.code,-32601);
 assert.equal((await user.req('/api/billing')).data.plan.id,'free');
});
