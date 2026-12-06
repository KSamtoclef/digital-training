import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {onRequestGet} from '../functions/api/access.js';
import {dispatchPurchaseEmail} from '../lib/academy.js';

test('successful access schedules purchase email; failed mail retries and sent mail is skipped',async()=>{
  const db=new DatabaseSync(':memory:');
  for(const file of ['0001_initial.sql','0002_auth_and_delivery.sql'])db.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));
  const DB={prepare(sql){const st=db.prepare(sql);let args=[];const q={bind(...v){args=v;return q},async first(){return st.get(...args)},async run(){return {meta:st.run(...args)}}};return q},async batch(q){return Promise.all(q.map(x=>x.run()))}};
  const ref='dtg-'+'a'.repeat(30),email='buyer@example.com';
  db.prepare("UPDATE products SET resource_url=? WHERE slug='youtube-automation'").run('https://drive.google.com/example');
  db.prepare("INSERT INTO orders(reference,product_id,buyer_email,amount_kobo,currency,status) VALUES(?,'youtube-automation-2026',?,250000,'NGN','pending')").run(ref,email);
  const env={DB,PAYSTACK_SECRET_KEY:'mock',PAYSTACK_MODE:'live',EMAIL_FROM:'Digital Training <test@example.com>',RESEND_API_KEY:'mock',SITE_ORIGIN:'https://example.com'};
  const originalFetch=globalThis.fetch;let sends=0,fail=true;const jobs=[];
  globalThis.fetch=async(url,init)=>{
    if(url.startsWith('https://api.paystack.co/'))return Response.json({status:true,data:{status:'success',reference:ref,amount:250000,currency:'NGN',customer:{email},domain:'live',id:1}});
    assert.equal(url,'https://api.resend.com/emails');assert.equal(init.headers['Idempotency-Key'],'purchase:'+ref);assert.equal(JSON.parse(init.body).to[0],email);sends++;return Response.json({}, {status:fail?500:200});
  };
  try{
    const res=await onRequestGet({request:new Request('https://example.com/api/access?reference='+ref),env,waitUntil:p=>jobs.push(p)});
    assert.equal((await res.json()).redirect_ready,true);assert.equal(jobs.length,1);await Promise.all(jobs);
    assert.equal(db.prepare('SELECT status FROM email_outbox').get().status,'failed');
    fail=false;await dispatchPurchaseEmail(env,ref);assert.equal(db.prepare('SELECT status FROM email_outbox').get().status,'sent');
    await dispatchPurchaseEmail(env,ref);assert.equal(sends,2);
  }finally{globalThis.fetch=originalFetch;db.close()}
});
