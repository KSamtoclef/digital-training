import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {onRequestGet as orders} from '../functions/api/admin/orders.js';
import {onRequestGet as stats} from '../functions/api/admin/stats.js';
import {sha256} from '../lib/academy.js';

test('admin shows actual reminder acceptance for modern and legacy checkouts', async(t)=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 for(const file of ['0001_initial','0003_admin_auth','0006_events','0007_checkout_recovery','0008_recovery_policy','0009_payment_reconciliation','0011_payment_provider_checks','0017_guide_country_traffic','0018_promo_order_sources']) db.exec(readFileSync(new URL('../migrations/'+file+'.sql',import.meta.url),'utf8'));
 const mail='owner@example.invalid', token='a'.repeat(64);
 db.prepare("INSERT INTO admin_sessions(token_hash,email,expires_at) VALUES(?,?,datetime('now','+1 hour'))").run(await sha256(token),mail);
 db.exec("INSERT INTO products(id,slug,name,type,price_kobo,currency,status) VALUES ('skills','skills','SkillSpark','course',200000,'NGN','published'),('screen','screen','Screen','course',350000,'NGN','published')");
 function add(ref,{product='skills',state='pending',age=45,opt=1,policy=5,kind,status,email=ref+'@example.invalid'}={}){
   db.prepare("INSERT INTO orders(reference,product_id,buyer_email,amount_kobo,status,created_at,paid_at) VALUES(?,?,?,?,?,datetime('now',?),CASE WHEN ?='paid' THEN datetime('now') END)").run(ref,product,email,200000,state,'-'+age+' minutes',state);
   db.prepare("INSERT INTO checkout_recovery(reference,checkout_url,reminder_opt_in,policy_version) VALUES(?,?,?,?)").run(ref,'https://example.invalid/pay',opt,policy);
   if(kind)db.prepare("INSERT INTO email_outbox(id,kind,recipient,related_reference,status,delivered_at) VALUES(?,?,?,?,?,CASE WHEN ?='sent' THEN datetime('now','-5 minutes') END)").run((kind==='checkout_reminder'?'reminder':kind)+':'+ref,kind,email,ref,status,status);
 }
 const single='clef_course_checkout_once';
 add('promo-sent',{kind:single,status:'sent'});
 add('paid-sent',{policy:4,state:'paid',kind:single,status:'sent'});
 add('legacy-sent',{policy:2,kind:'checkout_reminder',status:'sent'});
 add('failed-email',{state:'failed',kind:single,status:'failed'});
 add('queued-email',{kind:single,status:'queued'});
 add('screen-no-opt',{product:'screen',opt:0});
 add('transfer-open');
 add('expired',{age:1500});
 const repeat='repeat@example.invalid';
 add('dtg-c1e3-source',{email:repeat,kind:single,status:'sent'});
 add('dtg-c1e3-retry',{email:'Repeat@example.invalid',kind:single,status:'failed',age:35});
 add('dtg-c1e3-older',{email:repeat,age:1500});
 add('dtg-c1e4-screen',{product:'screen',email:repeat});
 add('dtg-c1e3-other-product',{product:'screen',email:repeat});
 add('dtg-c1e3-other-buyer');
 const env={ADMIN_ENABLED:'true',ADMIN_EMAIL:mail,ADMIN_PASSWORD:'fixture-only',CLEF_SINGLE_REMINDER_ENABLED:'true',DB:{prepare(sql){
   const st=db.prepare(sql);let args=[];const o={bind(...v){args=v;return o},async first(){return st.get(...args)},async all(){return {results:st.all(...args)}}};return o;
 }}};
 const req=(name,extra='',authed=true)=>new Request('https://example.invalid/api/admin/'+name+'?range=all'+extra,{headers:authed?{Cookie:'dt_admin='+token}:{}});
 assert.equal((await orders({request:req('orders','',false),env})).status,403);
 const all=await (await orders({request:req('orders'),env})).json();
 assert.equal(all.total,14);
 const by=Object.fromEntries(all.orders.map(o=>[o.reference,o]));
 assert.deepEqual(Object.fromEntries(Object.entries(by).map(([k,o])=>[k,o.reminder_status])),{'promo-sent':'sent','paid-sent':'sent','legacy-sent':'sent','failed-email':'failed','queued-email':'queued','screen-no-opt':'not_requested','transfer-open':'waiting','expired':'expired','dtg-c1e3-source':'sent','dtg-c1e3-retry':'sent','dtg-c1e3-older':'expired','dtg-c1e4-screen':'waiting','dtg-c1e3-other-product':'waiting','dtg-c1e3-other-buyer':'waiting'});
 assert.ok(by['promo-sent'].reminder_sent_at);
 const filtered=await (await orders({request:req('orders','&reminder=sent'),env})).json();
 assert.equal(filtered.total,5);
 assert.equal(by["dtg-c1e3-retry"].reminder_on_retry,1);
 assert.equal(by["dtg-c1e3-retry"].reminder_sent_at,by["dtg-c1e3-source"].reminder_sent_at);
 assert.equal(filtered.revenue_kobo,200000);
 const metrics=await (await stats({request:req('stats'),env})).json();
 assert.ok(metrics.recovery, JSON.stringify(metrics));
 assert.equal(metrics.recovery.enabled,true);
 assert.equal(metrics.recovery.sent_in_range,4);
 assert.equal(metrics.recovery.failed,2);
 assert.equal(metrics.recovery.queued,1);
 assert.equal(metrics.recovery.recovered,1);
});
