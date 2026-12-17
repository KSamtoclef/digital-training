import assert from 'node:assert/strict';
import test from 'node:test';
import {onRequestPost} from '../functions/api/checkout.js';
import {onRequest} from '../functions/_middleware.js';
const host='https://digital-training.pages.dev';
const guide={id:'guide1',slug:'ai-digital-marketing-guide',type:'ebook',price_kobo:200000,name:'Guide',resource_url:'https://drive.google.com/file/d/example/view',currency:'NGN'};
test('checkout entry serves the dedicated form only before Paystack returns',async()=>{
 for(const hostPath of ['/payment','/payment/?utm_source=telegram']){
  const result=await onRequest({request:new Request(host+hostPath),env:{ASSETS:{fetch:async req=>new Response(new URL(req.url).pathname)}},next(){throw Error('should serve new form')}});
  assert.equal(await result.text(),'/clef-payment/');
 }
 for(const path of ['/payment?reference=dtg-abc','/payment?trxref=abc','/payment?resume=abc']){
  const result=await onRequest({request:new Request(host+path),env:{},next:()=>new Response('original callback')});
  assert.equal(await result.text(),'original callback');
 }
});
test('the server charges 150000 kobo only for this offer and keeps the existing callback',async(t)=>{
 t.mock.method(Date,'now',()=>Date.parse('2026-12-17T03:00:00Z'));
 const orders=[],provider=[];
 t.mock.method(globalThis,'fetch',async(url,init)=>{
  assert.equal(url,'https://api.paystack.co/transaction/initialize');
  provider.push(JSON.parse(init.body));return Response.json({status:true,data:{authorization_url:'https://checkout.paystack.com/test-session'}});
 });
 const env={DB:{prepare(sql){return{bind(...args){return{first:async()=>guide,run:async()=>{if(sql.startsWith('INSERT INTO orders'))orders.push(args)}}}}}},
  PAYSTACK_MODE:'live',PAYSTACK_SECRET_KEY:'sk_live_mock',LIVE_PAYMENTS_APPROVED:'true',CHECKOUT_ENABLED:'true',COURSE_DELIVERY_READY:'true',RESEND_API_KEY:'mock',EMAIL_FROM:'checkout@example.com'};
 const post=(over={}, origin=host)=>onRequestPost({request:new Request(host+'/api/checkout',{method:'POST',headers:{'origin':origin,'content-type':'application/json'},body:JSON.stringify({slug:guide.slug,email:'test@example.com',checkout_context:'clef-free-guide',expected_amount_kobo:150000,...over})}),env});
 assert.equal((await post({expected_amount_kobo:1})).status,400);
 assert.equal((await post({slug:'youtube-automation'})).status,400);
 assert.equal((await post({},'https://voicefornigeria.com')).status,400);
 assert.equal(orders.length,0);
 const ok=await post();
 assert.equal(ok.status,200);
 assert.equal(provider[0].callback_url,host+'/payment');
 assert.match(provider[0].reference,/^dtg-c1ef[a-f0-9]{26}$/);
 assert.equal(provider[0].amount,150000);assert.equal(orders[0][3],150000);
 assert.equal((await post({checkout_context:undefined,expected_amount_kobo:200000})).status,200);
 assert.equal(provider[1].amount,200000);
});
test('only the Pages homepage serves the direct sales design',async()=>{
  const env={ASSETS:{fetch:async req=>new Response(new URL(req.url).pathname)}};
  assert.equal(await (await onRequest({request:new Request(host+'/?utm_source=telegram'),env,next:()=>new Response('old')})).text(),'/buy/');
  assert.equal(await (await onRequest({request:new Request('https://voicefornigeria.com/'),env,next:()=>new Response('old')})).text(),'old');
});
test('historical Clef checkout references remain recognizable',async()=>{
  const {isClefDirectPayment}=await import('../lib/academy.js');
  const ref='dtg-c1ef'+'a'.repeat(26);
  assert.equal(isClefDirectPayment({...guide,amount_kobo:250000},ref),true);
  assert.equal(isClefDirectPayment({...guide,amount_kobo:150000},ref),true);
  assert.equal(isClefDirectPayment({...guide,amount_kobo:200000},ref),false);
});
