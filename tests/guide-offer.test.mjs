import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {effectiveCoursePrice,guideOfferDetails,GUIDE_OFFER_END} from '../lib/academy.js';
import {onRequestGet as catalog} from '../functions/api/catalog.js';
import {onRequestGet as status} from '../functions/api/status.js';
import {onRequestPost as checkout} from '../functions/api/checkout.js';
import {onRequestGet as access} from '../functions/api/access.js';
import {reminderContent} from '../functions/api/internal/checkout-reminders.js';

const slug='ai-digital-marketing-guide',productId='ai-digital-marketing-guide-2026';
function fixture(t,storedPrice=150000){
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  for(const file of ['0001_initial.sql','0002_auth_and_delivery.sql','0007_checkout_recovery.sql','0008_recovery_policy.sql','0012_ai_marketing_guide.sql'])db.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));
  db.prepare("UPDATE products SET status='published',resource_url='https://drive.google.com/example',price_kobo=? WHERE slug=?").run(storedPrice,slug);
  const DB={prepare(sql){const st=db.prepare(sql);let args=[];const q={bind(...v){args=v;return q},async all(){return {results:st.all(...args)}},async first(){return st.get(...args)},async run(){return {meta:st.run(...args)}}};return q},async batch(q){return Promise.all(q.map(x=>x.run()))}};
  return {db,env:{DB,PAYSTACK_MODE:'live',PAYSTACK_SECRET_KEY:'sk_live_unit_test_only',LIVE_PAYMENTS_APPROVED:'true',CHECKOUT_ENABLED:'true',COURSE_DELIVERY_READY:'true',RESEND_API_KEY:'mock',EMAIL_FROM:'test@example.com',SITE_ORIGIN:'https://voicefornigeria.com'}};
}
function checkoutRequest(expected){
  return new Request('https://voicefornigeria.com/api/checkout',{method:'POST',headers:{origin:'https://voicefornigeria.com','content-type':'application/json'},body:JSON.stringify({slug,email:'buyer@example.com',expected_amount_kobo:expected,recovery_policy:'v3',reminder_opt_in:false})});
}

test('guide price changes at the fixed Lagos deadline regardless of the stored rollout price',()=>{
  assert.equal(new Date(GUIDE_OFFER_END).toISOString(),'2026-12-31T23:00:00.000Z');
  for(const price_kobo of [150000,200000,500000,1000000])for(const [offset,amount,active] of [[-1,150000,true],[0,1000000,false],[1,1000000,false]]){
    assert.equal(effectiveCoursePrice({slug,price_kobo},GUIDE_OFFER_END+offset),amount);
    assert.deepEqual(guideOfferDetails(GUIDE_OFFER_END+offset),{regular_price_kobo:1000000,offer_price_kobo:150000,offer_ends_at:'2026-12-31T23:00:00.000Z',offer_active:active});
  }
});

test('catalog and status expose the same current price and canonical offer metadata',async t=>{
  let now; t.mock.method(Date,'now',()=>now);
  for(const storedPrice of [150000,200000,500000,1000000]){
    const {env}=fixture(t,storedPrice);
    for(const [offset,amount,active] of [[-1,150000,true],[0,1000000,false]]){
      now=GUIDE_OFFER_END+offset;
      const res=await catalog({env});assert.equal(res.status,200);assert.equal(res.headers.get('cache-control'),'no-store');
      const product=(await res.json()).products.find(p=>p.slug===slug);
      assert.equal(product.price.amount_kobo,amount);assert.equal(product.regular_price_kobo,1000000);
      assert.equal(product.offer_price_kobo,150000);assert.equal(product.offer_active,active);assert.equal(product.offer_ends_at,'2026-12-31T23:00:00.000Z');
      const state=await (await status({env})).json();assert.equal(state.accepting_payments,true);
      assert.deepEqual(state.guide_offer,{...guideOfferDetails(now),price:product.price});
    }
  }
});

test('checkout honors the current price and rejects stale or unacknowledged expiry prices before charging',async t=>{
  let now;const initialized=[];t.mock.method(Date,'now',()=>now);
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    assert.equal(url,'https://api.paystack.co/transaction/initialize');const data=JSON.parse(init.body);initialized.push(data);
    return Response.json({status:true,data:{authorization_url:'https://checkout.paystack.com/guide-offer-test',reference:data.reference}});
  });
  for(const [offset,expected,code,amount] of [[-1,150000,200,150000],[-1,1000000,409,150000],[-1,200000,409,150000],[-1,500000,409,150000],[0,150000,409,1000000],[0,undefined,409,1000000],[0,1000000,200,1000000]]){
    const {db,env}=fixture(t);now=GUIDE_OFFER_END+offset;initialized.length=0;
    const res=await checkout({request:checkoutRequest(expected),env});assert.equal(res.status,code);
    const result=await res.json();assert.equal(result.amount_kobo,amount);
    const orders=db.prepare('SELECT amount_kobo,status FROM orders').all();
    if(code===200){assert.equal(initialized.length,1);assert.equal(initialized[0].amount,amount);assert.deepEqual(orders.map(o=>({...o})),[{amount_kobo:amount,status:'pending'}]);}
    else{assert.equal(result.error,'price_changed');assert.equal(initialized.length,0);assert.equal(orders.length,0);}
  }
});

test('a legitimate promotional order still fulfills at its original amount after the offer ends',async t=>{
  t.mock.method(Date,'now',()=>GUIDE_OFFER_END+60000);
  const {db,env}=fixture(t,1000000),reference='dtg-'+'e'.repeat(30),email='buyer@example.com',jobs=[],messages=[];
  db.prepare("INSERT INTO orders(reference,product_id,buyer_email,amount_kobo,currency,status,created_at) VALUES(?,?,?,200000,'NGN','pending','2026-12-10 12:00:00')").run(reference,productId,email);
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    if(url.startsWith('https://api.paystack.co/'))return Response.json({status:true,data:{status:'success',reference,amount:200000,currency:'NGN',customer:{email},domain:'live',id:1}});
    assert.equal(url,'https://api.resend.com/emails');messages.push(JSON.parse(init.body));return Response.json({});
  });
  const res=await access({request:new Request('https://voicefornigeria.com/api/access?reference='+reference),env,waitUntil:p=>jobs.push(p)});
  const result=await res.json();assert.equal(result.status,'paid');assert.equal(result.redirect_ready,true);assert.equal(result.product.amount_kobo,200000);
  await Promise.all(jobs);assert.equal(messages.length,1);assert.equal(messages[0].to[0],email);
  assert.equal(db.prepare('SELECT amount_kobo FROM orders').get().amount_kobo,200000);
  assert.equal(db.prepare('SELECT count(*) AS n FROM enrollments').get().n,1);
  assert.equal(db.prepare('SELECT status FROM email_outbox').get().status,'sent');
});

test('guide reminders advertise the fixed discount only while it remains available',()=>{
  const product={slug,price_kobo:150000,policy_version:3};
  const before=reminderContent(product,'https://example.com/resume',GUIDE_OFFER_END-1);
  assert.match(before.text,/₦1,500/);assert.match(before.text,/85% off/);assert.match(before.text,/₦10,000/);assert.match(before.text,/Thursday,? 31 December at 11:59 pm WAT/);
  const after=reminderContent(product,'https://example.com/resume',GUIDE_OFFER_END);
  assert.match(after.text,/The promotional offer has ended\. The guide is now ₦10,000\./);assert.doesNotMatch(after.text,/₦1,500|85% off/);
});


test('initialization error records only a safe provider classification and never marks an order paid',async t=>{
  const {db,env}=fixture(t);db.exec("CREATE TABLE IF NOT EXISTS checkout_diagnostics(kind TEXT,reason TEXT)");
  t.mock.method(Date,'now',()=>GUIDE_OFFER_END-1);
  t.mock.method(globalThis,'fetch',async()=>Response.json({status:false,message:'private provider detail'},{status:503}));
  const res=await checkout({request:checkoutRequest(150000),env});assert.equal(res.status,503);
  assert.equal((await res.json()).error,'checkout_unavailable');
  assert.equal(db.prepare('SELECT status FROM orders').get().status,'failed');
  assert.equal(db.prepare('SELECT reason FROM checkout_diagnostics').get().reason,'provider_http_503');
});
