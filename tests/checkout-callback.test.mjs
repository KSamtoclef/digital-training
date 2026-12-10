import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {onRequestPost} from '../functions/api/checkout.js';

function fixture(t){
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  for(const file of ['0001_initial.sql','0002_auth_and_delivery.sql','0007_checkout_recovery.sql','0008_recovery_policy.sql']){
    db.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));
  }
  db.prepare("UPDATE products SET resource_url=? WHERE slug='youtube-automation'").run('https://drive.google.com/example');
  const DB={prepare(sql){
    const statement=db.prepare(sql);let args=[];
    const query={bind(...values){args=values;return query},async first(){return statement.get(...args)},async run(){return {meta:statement.run(...args)}}};
    return query;
  }};
  return {db,env:{DB,PAYSTACK_MODE:'live',PAYSTACK_SECRET_KEY:'sk_live_unit_test_only',LIVE_PAYMENTS_APPROVED:'true',CHECKOUT_ENABLED:'true',COURSE_DELIVERY_READY:'true',SITE_ORIGIN:'https://voicefornigeria.com'}};
}
function checkoutRequest(host,origin=host){
  return new Request(host+'/api/checkout?ignore=this',{
    method:'POST',
    headers:{'content-type':'application/json',origin},
    body:JSON.stringify({slug:'youtube-automation',email:'buyer@example.com',expected_amount_kobo:150000,recovery_policy:'v3',reminder_opt_in:false})
  });
}

for(const host of ['https://voicefornigeria.com','https://digital-training.pages.dev']){
  test('Paystack returns to the verified checkout host '+host,async t=>{
    t.mock.method(Date,'now',()=>Date.parse('2026-12-10T06:00:00Z'));
    const {db,env}=fixture(t);
    const initialized=[];
    t.mock.method(globalThis,'fetch',async(url,init)=>{
      assert.equal(url,'https://api.paystack.co/transaction/initialize');
      const body=JSON.parse(init.body);initialized.push(body);
      return Response.json({status:true,data:{authorization_url:'https://checkout.paystack.com/unit-test-session',reference:body.reference}});
    });
    const response=await onRequestPost({request:checkoutRequest(host),env});
    assert.equal(response.status,200);
    const result=await response.json();
    assert.equal(initialized.length,1);
    assert.equal(initialized[0].callback_url,host+'/payment');
    assert.equal(initialized[0].amount,150000);
    assert.equal(initialized[0].currency,'NGN');
    assert.equal(result.amount_kobo,150000);
    assert.equal(result.checkout_url,'https://checkout.paystack.com/unit-test-session');
    const order=db.prepare('SELECT status,amount_kobo FROM orders WHERE reference=?').get(result.reference);
    assert.equal(order.status,'pending');
    assert.equal(order.amount_kobo,150000);
  });
}

test('untrusted browser Origin is rejected before any order or Paystack initialization',async t=>{
  const {db,env}=fixture(t);
  let calls=0;
  t.mock.method(globalThis,'fetch',async()=>{calls++;throw Error('No outbound request allowed')});
  const response=await onRequestPost({request:checkoutRequest('https://voicefornigeria.com','https://untrusted.example'),env});
  assert.equal(response.status,403);
  assert.equal((await response.json()).error,'invalid_origin');
  assert.equal(calls,0);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM orders').get().count,0);
});
