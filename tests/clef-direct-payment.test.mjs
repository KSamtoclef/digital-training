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
test('the server charges 200000 kobo only for this offer and keeps the existing callback',async(t)=>{
 t.mock.method(Date,'now',()=>Date.parse('2026-12-17T03:00:00Z'));
 const orders=[],provider=[],meta=[],recovery=[];let brokenMeta=false;
 t.mock.method(globalThis,'fetch',async(url,init)=>{
  assert.equal(url,'https://api.paystack.co/transaction/initialize');
  provider.push(JSON.parse(init.body));return Response.json({status:true,data:{authorization_url:'https://checkout.paystack.com/test-session'}});
 });
 const env={DB:{prepare(sql){return{bind(...args){return{first:async()=>guide,run:async()=>{if(sql.startsWith('INSERT INTO orders'))orders.push(args);if(sql.startsWith('INSERT INTO checkout_recovery'))recovery.push(args);if(sql.startsWith('INSERT INTO clef_meta_course_orders')){if(brokenMeta)throw Error('missing table');meta.push(args)};if(sql.startsWith('INSERT INTO promo_order_sources'))throw Error('promo analytics unavailable')}}}}}},
  PAYSTACK_MODE:'live',PAYSTACK_SECRET_KEY:'sk_live_mock',LIVE_PAYMENTS_APPROVED:'true',CHECKOUT_ENABLED:'true',COURSE_DELIVERY_READY:'true',RESEND_API_KEY:'mock',EMAIL_FROM:'checkout@example.com'};
 const post=(over={}, origin=host)=>onRequestPost({request:new Request(host+'/api/checkout',{method:'POST',headers:{'origin':origin,'content-type':'application/json'},body:JSON.stringify({slug:guide.slug,email:'test@example.com',checkout_context:'clef-free-guide',expected_amount_kobo:200000,...over})}),env});
 assert.equal((await post({expected_amount_kobo:1})).status,400);
 assert.equal((await post({slug:'youtube-automation'})).status,400);
 assert.equal((await post({},'https://voicefornigeria.com')).status,400);
 assert.equal(orders.length,0);
 const ok=await post();
 assert.equal(ok.status,200);
 assert.equal(provider[0].callback_url,host+'/payment');
 assert.match(provider[0].reference,/^dtg-c1e2[a-f0-9]{26}$/);
 assert.equal(provider[0].amount,200000);assert.equal(orders[0][3],200000);
 assert.equal((await post({checkout_context:undefined,expected_amount_kobo:200000})).status,200);
 assert.equal(provider[1].amount,200000);
 const profile={details_version:1,checkout_context:'clef-skillspark',first_name:' Ada ',last_name:'Okafor',phone:'+234 800 000 0000',recovery_policy:'v3',reminder_opt_in:false};
 assert.equal((await post({...profile,last_name:'  '})).status,400);
 assert.equal((await post({...profile,phone:'invalid number'})).status,400);
 assert.equal(orders.length,2);
 const named=await post(profile);
 assert.equal(named.status,200);
 assert.equal(provider[2].amount,200000);
 assert.equal(provider[2].callback_url,host+'/payment');
 assert.equal(provider[2].metadata.checkout_context,'clef-skillspark');
 assert.deepEqual(provider[2].metadata.custom_fields.map(({variable_name,value})=>[variable_name,value]),[['first_name','Ada'],['last_name','Okafor'],['phone','+2348000000000']]);
 assert.equal((await post({...profile,phone:''})).status,200);
 assert.equal(provider[3].metadata.custom_fields.length,2);
 assert.equal(meta.length,0); // Ordinary checkout never creates affirmative metadata.
 const tagged={...profile,clef_meta_original_opt_in:'skillspark'};
 assert.equal((await post({...tagged,promo_source:'promo-skillspark'})).status,200);
 assert.equal(meta.length,0); // Neither a spoofed opt-in nor a failed Promo row can opt Promo in.
 assert.equal((await post(tagged)).status,200);
 assert.deepEqual(meta,[[orders.at(-1)[0],'skillspark']]);
 assert.equal(Object.hasOwn(provider.at(-1).metadata,'clef_meta_original_opt_in'),false);
 brokenMeta=true;
 assert.equal((await post(tagged)).status,200);
 assert.equal(meta.length,1); // Missing attribution does not block payment.
 const optIn={...profile,recovery_policy:'clef-single',reminder_opt_in:true,reminder_contact:"button_v1"};
 assert.equal((await post(optIn)).status,200);
 assert.deepEqual(recovery.at(-1).slice(2,4),[0,4]);
 env.CLEF_SINGLE_REMINDER_ENABLED='true';
 assert.equal((await post(optIn)).status,200);
 assert.deepEqual(recovery.at(-1).slice(2,4),[0,4]);
 assert.equal((await post({...optIn,promo_source:'promo-skillspark'})).status,200);
 assert.deepEqual(recovery.at(-1).slice(2,4),[0,5]); // Independent of the failed Promo analytics write.
 assert.equal((await post({...optIn,reminder_opt_in:false})).status,200);
 assert.deepEqual(recovery.at(-1).slice(2,4),[0,4]);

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
test('the bonus is only for the new paid guide offer, with no retroactive entitlement',async(t)=>{
  const {clefBonusUrlFor,dispatchPurchaseEmail}=await import('../lib/academy.js');
  const ref='dtg-c1e2'+'f'.repeat(26);
  const old='dtg-c1ef'+'a'.repeat(26);
  const item={...guide,amount_kobo:200000};
  const url=clefBonusUrlFor(item,ref);
  assert.match(url,/^https:\/\/drive\.google\.com\/drive\/folders\//);
  assert.equal(clefBonusUrlFor(item,old),null);
  assert.equal(clefBonusUrlFor({...item,amount_kobo:150000},ref),null);
  assert.equal(clefBonusUrlFor({...item,slug:'youtube-automation'},ref),null);
  const mail=[];
  t.mock.method(globalThis,'fetch',async(u,init)=>{
    assert.equal(u,'https://api.resend.com/emails');
    mail.push(JSON.parse(init.body));
    return Response.json({id:'mail-mock'});
  });
  let paid=false;
  const env={EMAIL_FROM:'guide@example.com',RESEND_API_KEY:'mock',DB:{prepare(sql){return{
    bind(){return {first:async()=>{assert.match(sql,/o.status='paid'/);return paid?{...item,id:'mock-outbox-id',recipient:'buyer@example.com',status:'pending'}:null;},run:async()=>({})}}
  }}}};
  await dispatchPurchaseEmail(env,ref);
  assert.equal(mail.length,0);
  paid=true;
  await dispatchPurchaseEmail(env,ref);
  assert.equal(mail.length,1);
  assert(mail[0].html.includes(url));
  assert(mail[0].html.includes(guide.resource_url));
});
