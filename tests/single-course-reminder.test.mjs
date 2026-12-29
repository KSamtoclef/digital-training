import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {processSingleCourseReminders,reminderOffer} from '../lib/single-course-reminder.js';
import {initialFilter,recoveryFrom} from '../functions/api/internal/checkout-reminders.js';
import {onRequestGet as status} from '../functions/api/checkout-reminder-status.js';

const screen='screen-youtube-18',skill='ai-digital-marketing-guide-2026';
const before=()=>Date.parse('2026-12-22T12:00:00Z'),after=()=>Date.parse('2027-01-01T11:00:00Z');
const envFlag={CLEF_SINGLE_REMINDER_ENABLED:'true',RESEND_API_KEY:'mock',EMAIL_FROM:'mock@example.invalid',PAYSTACK_SECRET_KEY:'mock'};
const urls={
  'original-skill':'https://digital-training.pages.dev/payment?offer=skillspark',
  'promo-skill':'https://digital-training.pages.dev/payment?offer=skillspark&src=december-promo',
  'original-screen':'https://digital-training.pages.dev/screen/checkout/',
  'promo-screen':'https://digital-training.pages.dev/screen/checkout/?src=december-promo'
};
test('all four checkout links preserve exactly the offer and Promo source',()=>{
 for(const [key,url] of Object.entries(urls)){
   const isScreen=key.endsWith('screen'),promo=key.startsWith('promo');
   const row={reference:(isScreen?'dtg-c1e4':'dtg-c1e3')+'1'.repeat(26),product_id:isScreen?screen:skill,policy_version:promo?5:4};
   assert.equal(reminderOffer(row,before()).url,url);
   assert.equal(reminderOffer(row,after())?.url,promo?undefined:url);
 }
 assert.equal(reminderOffer({reference:'dtg-c1e2'+'1'.repeat(26),product_id:skill,policy_version:4},before()),null);
});
test('the reminder choice is enabled only with the flag and credentials',async()=>{
 assert.deepEqual(await status({env:{}}).json(),{enabled:false});
 assert.deepEqual(await status({env:envFlag}).json(),{enabled:true});
});
function fixture(t){
 const db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 for(const f of ['0001_initial.sql','0007_checkout_recovery.sql','0008_recovery_policy.sql','0009_payment_reconciliation.sql','0012_ai_marketing_guide.sql']){
   db.exec(readFileSync(new URL('../migrations/'+f,import.meta.url),'utf8'));
 }
 db.exec("INSERT INTO products(id,slug,name,type,price_kobo,currency,status) VALUES ('screen-youtube-18','screen-youtube-18','Screen','course',350000,'NGN','published'); UPDATE products SET status='published' WHERE id='ai-digital-marketing-guide-2026'");
 const DB={prepare(sql){const stmt=db.prepare(sql);let args=[];const out={bind(...v){args=v;return out;},async all(){return {results:stmt.all(...args)};},async run(){return {meta:stmt.run(...args)};}};return out;}};
 const provider=new Map(),sent=[];
 let n=0;
 const add=(name,{course=skill,version=4,opt=1,age=45,state='pending',providerStatus='abandoned',noDetails=false}={})=>{
   const ref=(course===skill?'dtg-c1e3':'dtg-c1e4')+(++n).toString(16).padStart(26,'0'), email=name+'@example.invalid', amount=course===skill?200000:350000;
   db.prepare("INSERT INTO orders(reference,product_id,buyer_email,amount_kobo,status,created_at) VALUES(?,?,?,?,?,datetime('now',?))").run(ref,course,email,amount,state,`-${age} minutes`);
   db.prepare("INSERT INTO checkout_recovery(reference,checkout_url,policy_version,reminder_opt_in,unsubscribe_token) VALUES(?,?,?,?,?)")
     .run(ref,'https://checkout.paystack.com/mock',version,opt,n.toString(16).padStart(48,'0'));
   provider.set(ref,{status:providerStatus,reference:ref,amount: noDetails?0:amount,currency:'NGN',domain:'live',customer:{email},metadata:{custom_fields:[{variable_name:'first_name',value:'Ada'}]}});
   return ref;
 };
 t.mock.method(globalThis,'fetch',async(url)=>{
   assert.match(url,/^https:\/\/api.paystack.co\/transaction\/verify\//);
   const data=provider.get(url.split('/').at(-1));
   return data?Response.json({status:true,data}):Response.json({}, {status:503});
 });
 const request=async(url,setup)=>{
   assert.equal(url,'https://api.resend.com/emails');
   sent.push({mail:JSON.parse(setup.body),key:setup.headers['Idempotency-Key']});
   return Response.json({id:'test'});
 };
 return {db,env:{...envFlag,DB},add,sent,request,provider};
}
test('one email for each of the four routes, with support reply and an unsubscribe link',async(t)=>{
 const {env,add,sent,request}=fixture(t);
 add('original-skill');add('promo-skill',{version:5});add('original-screen',{course:screen});add('promo-screen',{course:screen,version:5});
 const run=()=>processSingleCourseReminders(env,{now:before,request});
 assert.equal((await run()).sent,4);
 assert.equal((await run()).sent,0);
 assert.equal(new Set(sent.map(x=>x.key)).size,4);
 for(const {mail} of sent){
   assert.equal(mail.reply_to,'admin@clefdigitaltraining.com');
   assert.equal(mail.subject,'Need help finishing your checkout?');
   assert.match(mail.text,/^Hi Ada,/);
   assert.match(mail.text,/Unsubscribe: https:\/\/digital-training.pages.dev\/api\/recovery-unsubscribe\?token=[0-9a-f]{48}/);
   assert.ok(mail.text.includes(urls[mail.to[0].split('@')[0]]));
 }
});
test('skip a transfer underway, paid or ambiguous payment, a newer checkout, opt-outs, old records, and the closed promo',async(t)=>{
 const {db,env,add,sent,request}=fixture(t);
 add('paying',{providerStatus:'ongoing'});add('not-verified',{noDetails:true});
 add('changed');add('changed',{age:10,opt:0});
 add('didpay');add('didpay',{age:65,opt:0,state:'paid'});
 add('provider-paid',{providerStatus:'success'});
 add('suppressed');db.exec("INSERT INTO email_recovery_optouts(email) VALUES ('suppressed@example.invalid')");
 add('no-yes',{opt:0});add('too-old',{age:1441});add('too-new',{age:29});add('old-version',{version:3});
 add('promo-closed',{version:5});add('still-eligible',{course:screen,state:'failed',providerStatus:'failed'});
 assert.equal((await processSingleCourseReminders(env,{now:after,request})).sent,1);
 assert.equal(sent[0].mail.to[0],'still-eligible@example.invalid');
 const legacy=db.prepare(`SELECT o.reference ${recoveryFrom} WHERE ${initialFilter}`).all();
 assert.equal(legacy.length,1);
 assert.equal(db.prepare("SELECT policy_version FROM checkout_recovery WHERE reference=?").get(legacy[0].reference).policy_version,3);
});
test('a repeat run does not resend after uncertain provider delivery',async(t)=>{
 const {env,add}=fixture(t);
 add('timeout');
 let calls=0;
 const run=()=>processSingleCourseReminders(env,{now:before,request:async()=>{calls++;throw Error('connection interrupted');}});
 assert.equal((await run()).failed,1);
 assert.equal((await run()).checked,0);
 assert.equal(calls,1);
});

test('overlapping workers cannot both submit a reminder',async(t)=>{
 const {env,add,sent,request}=fixture(t);
 add('overlap');
 const run=()=>processSingleCourseReminders(env,{now:before,request});
 const outcomes=await Promise.all([run(),run()]);
 assert.equal(outcomes.reduce((sum,x)=>sum+x.sent,0),1);
 assert.equal(sent.length,1);
});

test('rollout sends one help-only email after 10 minutes on an ongoing attempt, with no backfill or payment retry link',async(t)=>{
 const {db,env,add,sent,request}=fixture(t);
 const ref=add('waiting',{providerStatus:'ongoing',age:11,opt:2});
 add('also-pending',{providerStatus:'pending',age:12,opt:2,course:screen});
 add('new',{providerStatus:'ongoing',age:9,opt:2});
 add('old',{providerStatus:'ongoing',age:21});
 add('not-opted-in',{providerStatus:'ongoing',age:12,opt:0});
 add('already-paid',{providerStatus:'success',age:12,opt:2});
 add('unmatched',{providerStatus:'ongoing',age:12,opt:2,noDetails:true});
 const run=()=>processSingleCourseReminders(env,{now:before,request});
 assert.equal((await run()).sent,2);
 assert.equal((await run()).sent,0);
 assert.match(sent[0].mail.text,/don’t pay again/);
 assert.ok(!sent.some(x=>/Continue checkout/.test(x.mail.html)));
 assert.ok(sent.find(x=>x.mail.to[0]==='waiting@example.invalid').mail.text.includes('/api/checkout-help?reference='+ref));
});

test('the ongoing payment status link shows no buyer details, does not grant access, and never starts another payment',async(t)=>{
 const {env,add,provider}=fixture(t);
 const {onRequestGet}=await import('../functions/api/checkout-help.js');
 const reference=add('private',{providerStatus:'ongoing'});
 const DB={prepare(sql){assert.match(sql,/^SELECT /);return {bind(ref){assert.equal(ref,reference);return {first:async()=>({status:'pending',buyer_email:'private@example.invalid',amount_kobo:200000,currency:'NGN'})}}}}};
 const request=new Request('https://digital-training.pages.dev/api/checkout-help?reference='+reference);
 let r=await onRequestGet({request,env:{...env,DB}});
 assert.equal(r.status,200);
 assert.equal(r.headers.get('cache-control'),'no-store');
 let text=await r.text();assert.match(text,/still be in progress/);assert.doesNotMatch(text,/private@example.invalid|checkout.paystack.com/);
 provider.get(reference).status='success';
 r=await onRequestGet({request,env:{...env,DB}});assert.match(await r.text(),/Paystack confirmed your payment/);
 provider.get(reference).amount=17;
 r=await onRequestGet({request,env:{...env,DB}});assert.equal(r.status,503);
});

test('both checkout forms require a separate affirmative button tap, with payment available either way',async()=>{
 for(const file of ['clef-payment/index.html','screen/checkout/index.html']){
  const html=readFileSync(new URL('../public/'+file,import.meta.url),'utf8');
  assert.match(html,/<button type="button" id="checkout-reminder-choice" hidden aria-pressed="false"/);
  assert.match(html,/reminder_opt_in:promo&&!reminderChoice\.hidden&&reminderChoice\.getAttribute\('aria-pressed'\)==='true'/);
  assert.match(html,/reminder_contact:'button_v1'/);
  assert.doesNotMatch(html,/id="checkout-reminder" type="checkbox"/);
  const code=html.split("const reminderChoice=")[1].split("});")[0]+"});";
  let press; const state={value:'false',textContent:'',getAttribute(){return this.value},setAttribute(_k,v){this.value=v},addEventListener(k,f){assert.equal(k,'click');press=f}};
  Function('document','const reminderChoice='+code)({querySelector:()=>state});
  assert.equal(state.value,'false');press();assert.equal(state.value,'true');press();assert.equal(state.value,'false');
 }
});

test('both checkouts offer shopper-initiated Clef Gmail help without enrolling them in reminders',async()=>{
 for(const file of ['clef-payment/index.html','screen/checkout/index.html']){
  const html=readFileSync(new URL('../public/'+file,import.meta.url),'utf8');
  assert.match(html,/<a id="payment-help-link" href="mailto:admin@clefdigitaltraining.com\?subject=/);
  assert.match(html,/Need help paying\?/);
  assert.match(html,/If your bank debited you, don’t pay again/);
  assert.match(html,/promo\?' December Promo':''/);
  assert.match(html,/reminder_opt_in:promo&&!reminderChoice\.hidden&&reminderChoice/);
 }
});
