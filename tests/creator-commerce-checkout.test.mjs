import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import vm from 'node:vm';
import {onRequestPost,CREATOR_COMMERCE_SLUG as slug} from '../functions/api/checkout.js';
const origin='https://digital-training.pages.dev';

test('new offer is a separate unsellable draft in the existing product table',()=>{
 const db=new DatabaseSync(':memory:');
 db.exec(readFileSync(new URL('../migrations/0001_initial.sql',import.meta.url),'utf8'));
 const migration=readFileSync(new URL('../migrations/0020_creator_commerce_studio_draft.sql',import.meta.url),'utf8');
 db.exec(migration);db.exec(migration);
 assert.deepEqual({...db.prepare('SELECT slug,price_kobo,status,resource_url FROM products WHERE slug=?').get(slug)},{slug,price_kobo:150000,status:'draft',resource_url:null});
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM orders').get().n,0);
 db.close();
});
test('same checkout style: form sends only the product, known payment choice and displayed price',()=>{
 const html=readFileSync(new URL('../public/creator-commerce/checkout/index.html',import.meta.url),'utf8');
 for(const m of html.matchAll(/<script>([\s\S]+?)<\/script>/g))new vm.Script(m[1]);
 for(const s of ['bank_transfer','Continue with Paystack','Pay with bank transfer','150000','/learning'])assert.ok(html.includes(s));
});
test('no live or sandbox payment without both readiness gates and delivery; Paystack receives the correct method and fixed amount',async(t)=>{
 const seen=[],writes=[];
 let ready=false,resource_url=null,itemStatus='published';
 const env={DB:{prepare(sql){let args=[];const q={bind(...a){args=a;return q},async first(){
  if(sql.includes('creator_commerce_delivery_ready'))return {value:ready?'true':'false'};
  if(sql.includes('FROM products'))return itemStatus==='published'?{id:slug,slug,type:'course',price_kobo:150000,currency:'NGN',resource_url}:null;
  throw Error(sql);
 },async run(){writes.push([sql,args]);return{meta:{changes:1}}}};return q}},
 PAYSTACK_MODE:'live',PAYSTACK_SECRET_KEY:'sk_live_mock',LIVE_PAYMENTS_APPROVED:'true',CHECKOUT_ENABLED:'true',COURSE_DELIVERY_READY:'true',RESEND_API_KEY:'mock',EMAIL_FROM:'test@example.invalid'};
 t.mock.method(globalThis,'fetch',async(url,init)=>{
   assert.equal(url,'https://api.paystack.co/transaction/initialize');
   seen.push(JSON.parse(init.body));
   return Response.json({status:true,data:{authorization_url:'https://checkout.paystack.com/mock'}});
 });
 const post=(override={})=>onRequestPost({env,request:new Request(origin+'/api/checkout',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({slug,checkout_context:slug,email:'buyer@example.invalid',first_name:'Ada',last_name:'Okafor',expected_amount_kobo:150000,payment_method:'standard',...override})})});
 assert.equal((await post()).status,503);
 env.CLEF_CREATOR_CHECKOUT_ENABLED='true';
 assert.equal((await post()).status,503);
 ready=true;
 assert.equal((await post()).status,503);
 resource_url='https://drive.google.com/drive/folders/mock';
 itemStatus='draft';assert.equal((await post()).status,503);
 itemStatus='published';
 assert.equal((await post({expected_amount_kobo:1})).status,400);
 assert.equal((await post({payment_method:'other'})).status,400);
 assert.equal((await post({slug:'screen-youtube-18'})).status,400);
 assert.equal(seen.length,0);assert.equal(writes.length,0);
 assert.equal((await post({payment_method:'standard',recovery_policy:'v2'})).status,200);
 assert.equal((await post({payment_method:'bank_transfer',promo_source:'promo-skillspark'})).status,200);
 assert.equal(seen[0].channels,undefined);assert.deepEqual(seen[1].channels,['bank_transfer']);
 for(const p of seen){assert.equal(p.amount,150000);assert.equal(p.currency,'NGN');assert.match(p.reference,/^dtg-cc01[a-f0-9]{26}$/);assert.equal(p.callback_url,origin+'/creator-commerce/checkout/');}
 assert.ok(writes.filter(([sql])=>sql.includes('INSERT INTO checkout_recovery')).every(([,args])=>args[2]===0));
 assert.ok(writes.filter(([sql])=>sql.includes('INSERT INTO orders')).every(([,args])=>args[1]===slug));
 assert.ok(!writes.some(([sql])=>sql.includes('promo_order_sources')||sql.includes('clef_meta_course_orders')));
});

test('checkout remains closed by default and does not request buyer details',async()=>{
 const {onRequestGet}=await import('../functions/api/creator-commerce-status.js');
 const r=await onRequestGet({env:{}});
 assert.deepEqual(await r.json(),{open:false});
 const h=readFileSync(new URL('../public/creator-commerce/checkout/index.html',import.meta.url),'utf8');
 assert.match(h,/fieldset id="fields" disabled/);
});
