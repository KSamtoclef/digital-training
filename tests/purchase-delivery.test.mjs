import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {onRequestGet} from '../functions/api/access.js';
import {dispatchPurchaseEmail} from '../lib/academy.js';

for(const product of [
  {id:'youtube-automation-2026',amount:150000,type:'course'},
  {id:'ai-digital-marketing-guide-2026',amount:200000,type:'ebook'},
  {id:'ai-digital-marketing-guide-2026',amount:200000,type:'ebook',initialStatus:'failed'}
])test(`${product.type} access from ${product.initialStatus||'pending'} schedules purchase email and retries failed delivery`,async()=>{
  const db=new DatabaseSync(':memory:');
  for(const file of ['0001_initial.sql','0002_auth_and_delivery.sql','0012_ai_marketing_guide.sql'])db.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));
  const DB={prepare(sql){const st=db.prepare(sql);let args=[];const q={bind(...v){args=v;return q},async first(){return st.get(...args)},async run(){return {meta:st.run(...args)}}};return q},async batch(q){return Promise.all(q.map(x=>x.run()))}};
  const ref='dtg-'+'a'.repeat(30),email='buyer@example.com';
  db.prepare("UPDATE products SET resource_url=? WHERE id=?").run('https://drive.google.com/example',product.id);
  db.prepare("INSERT INTO orders(reference,product_id,buyer_email,amount_kobo,currency,status) VALUES(?,?,?,?,'NGN',?)").run(ref,product.id,email,product.amount,product.initialStatus||'pending');
  const env={DB,PAYSTACK_SECRET_KEY:'mock',PAYSTACK_MODE:'live',EMAIL_FROM:'Digital Training <test@example.com>',RESEND_API_KEY:'mock',SITE_ORIGIN:'https://example.com'};
  const originalFetch=globalThis.fetch;let sends=0,fail=true;const jobs=[];
  globalThis.fetch=async(url,init)=>{
    if(url.startsWith('https://api.paystack.co/'))return Response.json({status:true,data:{status:'success',reference:ref,amount:product.amount,currency:'NGN',customer:{email},domain:'live',id:1}});
    assert.equal(url,'https://api.resend.com/emails');assert.equal(init.headers['Idempotency-Key'],'purchase:'+ref);const message=JSON.parse(init.body);assert.equal(message.to[0],email);if(product.type==='ebook')assert.match(message.html,/Open your AI Digital Marketing Guide/);sends++;return Response.json({}, {status:fail?500:200});
  };
  try{
    const res=await onRequestGet({request:new Request('https://example.com/api/access?reference='+ref),env,waitUntil:p=>jobs.push(p)});
    const access=await res.json();assert.equal(access.redirect_ready,true);assert.equal(access.product.amount_kobo,product.amount);assert.equal(jobs.length,1);await Promise.all(jobs);
    assert.equal(db.prepare('SELECT status FROM orders').get().status,'paid');
    assert.equal(db.prepare('SELECT count(*) AS n FROM enrollments').get().n,1);
    assert.equal(db.prepare('SELECT count(*) AS n FROM email_outbox').get().n,1);
    assert.equal(db.prepare('SELECT status FROM email_outbox').get().status,'failed');
    fail=false;await dispatchPurchaseEmail(env,ref);assert.equal(db.prepare('SELECT status FROM email_outbox').get().status,'sent');
    await dispatchPurchaseEmail(env,ref);assert.equal(sends,2);
  }finally{globalThis.fetch=originalFetch;db.close()}
});

for(const timing of ['before','during'])test(`refund ${timing} payment verification prevents access and purchase email`,async()=>{
  const db=new DatabaseSync(':memory:');
  for(const file of ['0001_initial.sql','0002_auth_and_delivery.sql','0012_ai_marketing_guide.sql'])db.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));
  const DB={prepare(sql){const st=db.prepare(sql);let args=[];const q={bind(...v){args=v;return q},async first(){return st.get(...args)},async run(){return {meta:st.run(...args)}}};return q},async batch(q){return Promise.all(q.map(x=>x.run()))}};
  const ref='dtg-'+'b'.repeat(30),email='buyer@example.com';
  db.prepare("UPDATE products SET resource_url=? WHERE id='ai-digital-marketing-guide-2026'").run('https://drive.google.com/example');
  db.prepare("INSERT INTO orders(reference,product_id,buyer_email,amount_kobo,currency,status) VALUES(?,'ai-digital-marketing-guide-2026',?,200000,'NGN',?)").run(ref,email,timing==='before'?'refunded':'pending');
  const env={DB,PAYSTACK_SECRET_KEY:'mock',PAYSTACK_MODE:'live',EMAIL_FROM:'test@example.com',RESEND_API_KEY:'mock'};
  const originalFetch=globalThis.fetch,jobs=[];let checks=0;
  globalThis.fetch=async url=>{
    assert.equal(url,'https://api.paystack.co/transaction/verify/'+ref);checks++;
    db.prepare("UPDATE orders SET status='refunded' WHERE reference=?").run(ref);
    return Response.json({status:true,data:{status:'success',reference:ref,amount:200000,currency:'NGN',customer:{email},domain:'live',id:1}});
  };
  try{
    const res=await onRequestGet({request:new Request('https://example.com/api/access?reference='+ref),env,waitUntil:p=>jobs.push(p)});
    assert.deepEqual(await res.json(),{status:'revoked'});
    assert.equal(checks,timing==='before'?0:1);
    assert.equal(jobs.length,0);
    assert.equal(db.prepare('SELECT status FROM orders').get().status,'refunded');
    assert.equal(db.prepare('SELECT count(*) AS n FROM enrollments').get().n,0);
    assert.equal(db.prepare('SELECT count(*) AS n FROM email_outbox').get().n,0);
    await dispatchPurchaseEmail(env,ref);
  }finally{globalThis.fetch=originalFetch;db.close()}
});
