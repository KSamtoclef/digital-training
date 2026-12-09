import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {onRequestPost,FINAL_START} from '../functions/api/internal/checkout-reminders.js';
import {onRequestPost as unsubscribe} from '../functions/api/recovery-unsubscribe.js';
import {COURSE_OFFER_END} from '../lib/academy.js';

test('recovery lifecycle: verified pending only, opt-out, legacy limit, duplicate prevention and deadline',async()=>{
  const db=new DatabaseSync(':memory:');
  for(const f of ['0001_initial.sql','0007_checkout_recovery.sql','0008_recovery_policy.sql','0009_payment_reconciliation.sql','0010_lead_followups.sql'])db.exec(readFileSync(new URL('../migrations/'+f,import.meta.url),'utf8'));
  const DB={prepare(sql){const st=db.prepare(sql);let args=[];const q={bind(...v){args=v;return q},async all(){return {results:st.all(...args)}},async first(){return st.get(...args)},async run(){return {meta:st.run(...args)}}};return q}};
  const add=(ref,version=2,opt=1,age=45)=>{db.prepare("INSERT INTO orders(reference,product_id,buyer_email,amount_kobo,status,created_at) VALUES(?,'youtube-automation-2026',?,250000,'pending',datetime('now',?))").run(ref,ref+'@example.com',`-${age} minutes`);db.prepare('INSERT INTO checkout_recovery(reference,checkout_url,reminder_opt_in,policy_version) VALUES(?,?,?,?)').run(ref,'https://checkout.paystack.com/test',opt,version)};
  add('pending');add('paid');add('optout');add('legacy',1);add('tooearly',2,1,10);add('declined',2,0);add('mailfail');
  db.exec("INSERT INTO email_recovery_optouts(email) VALUES('optout@example.com')");
  const env={DB,RECOVERY_JOB_SECRET:'test',RESEND_API_KEY:'mock',EMAIL_FROM:'Digital Training <test@example.com>',RECOVERY_REMINDERS_ENABLED:'true',SITE_ORIGIN:'https://example.com'};
  const originalFetch=globalThis.fetch,originalNow=Date.now;const emails=[];
  globalThis.fetch=async(url,init)=>{if(url.startsWith('https://api.paystack.co/'))return Response.json({status:true,data:{status:url.endsWith('/paid')?'success':'abandoned'}});assert.equal(url,'https://api.resend.com/emails');const body=JSON.parse(init.body);emails.push(body);return Response.json({}, {status:body.to[0]==='mailfail@example.com'?400:200})};
  const run=async()=>{const r=await onRequestPost({env,request:new Request('https://example.com',{method:'POST',headers:{authorization:'Bearer test'}})});assert.equal(r.status,200);return r.json()};
  try{
    Date.now=()=>FINAL_START-3600000;
    const result=await run();assert.equal(result.sent,2);assert.equal(result.failed,1);assert.equal(emails.length,3);
    assert.match(emails[0].text,/₦3,500/);assert.match(emails[0].text,/Wednesday,? 9 December at 11:59 pm WAT/);assert.match(emails[0].text,/#resume=/);assert.match(emails[0].text,/Unsubscribe:/);
    await run();assert.equal(emails.length,3);
    db.exec("UPDATE email_outbox SET delivered_at=datetime('now','-40 minutes') WHERE status='sent'");
    Date.now=()=>FINAL_START;assert.equal((await run()).sent,1);assert.equal(emails.length,4);assert.match(emails[3].subject,/Last call/);assert.equal(emails[3].to[0],'pending@example.com');
    await run();assert.equal(emails.length,4);
    const token=db.prepare("SELECT unsubscribe_token FROM checkout_recovery WHERE reference='pending'").get().unsubscribe_token;
    await unsubscribe({env,request:new Request('https://example.com',{method:'POST',body:new URLSearchParams({token})})});
    assert.ok(db.prepare("SELECT 1 FROM email_recovery_optouts WHERE email='pending@example.com'").get());
    Date.now=()=>COURSE_OFFER_END;await run();assert.equal(emails.length,4);
  }finally{globalThis.fetch=originalFetch;Date.now=originalNow;db.close()}
});
