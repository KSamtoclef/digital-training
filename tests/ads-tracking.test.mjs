import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext, runInContext} from 'node:vm';
import {fireOpenAIConversion} from '../lib/academy.js';

const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const helperStart=html.indexOf('function oaiqEvent(');
const helperEnd=html.indexOf('/* contents_viewed:',helperStart);
assert.ok(helperStart>=0 && helperEnd>helperStart,'Browser purchase helpers must be present');
const helpers=html.slice(helperStart,helperEnd);
const ref='dtg-'+'b'.repeat(30);
const product={type:'course',name:'YouTube Automation Course',amount_kobo:150000};

function storage(){
  const values=new Map();
  return {values,getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value)};
}
function browser(sdk,localStorage=storage()){
  const context=createContext({window:sdk?{oaiq:sdk}:{},localStorage});
  runInContext(helpers,context,{filename:'public/index.html:purchase-helpers'});
  return context;
}
function assertPurchase(args){
  assert.equal(args[0],'measure');
  assert.equal(args[1],'order_created');
  assert.equal(args[2].type,'contents');
  assert.equal(args[2].amount,150000);
  assert.equal(args[2].currency,'NGN');
  assert.equal(args[2].contents[0].amount,150000);
  assert.equal(args[2].contents[0].quantity,1);
  assert.equal(args[3].event_id,ref);
}

test('browser purchase queues the actual paid amount once for a stable reference',()=>{
  const queue=[];
  const local=storage();
  const context=browser((...args)=>queue.push(args),local);
  context.oaiqPurchase(ref,product);
  context.oaiqPurchase(ref,product);
  assert.equal(queue.length,1);
  assertPurchase(queue[0]);
  assert.equal(local.values.get('oaiq:'+ref),'1');
});

test('browser purchase still queues when storage read, write, or access is denied',async t=>{
  for(const failure of ['read','write','access']){
    await t.test(failure,()=>{
      const queued=[];
      const local=storage();
      if(failure==='read')local.getItem=()=>{throw Error('storage denied')};
      if(failure==='write')local.setItem=()=>{throw Error('storage full')};
      const context=browser((...args)=>queued.push(args),local);
      if(failure==='access')Object.defineProperty(context,'localStorage',{get(){throw Error('storage disabled')}});
      assert.doesNotThrow(()=>context.oaiqPurchase(ref,product));
      assert.equal(queued.length,1);
      assertPurchase(queued[0]);
    });
  }
});

test('an absent SDK does not cache a purchase before a later successful queue',()=>{
  const local=storage();
  const context=browser(undefined,local);
  assert.equal(context.oaiqEvent('order_created',{type:'contents'},{event_id:ref}),false);
  context.oaiqPurchase(ref,product);
  assert.equal(local.values.size,0);
  const queued=[];
  context.window.oaiq=(...args)=>queued.push(args);
  context.oaiqPurchase(ref,product);
  context.oaiqPurchase(ref,product);
  assert.equal(queued.length,1);
  assertPurchase(queued[0]);
});

test('a throwing SDK does not cache a purchase or prevent a later retry',()=>{
  const local=storage();
  const context=browser(()=>{throw Error('SDK unavailable')},local);
  assert.equal(context.oaiqEvent('order_created',{type:'contents'},{event_id:ref}),false);
  assert.doesNotThrow(()=>context.oaiqPurchase(ref,product));
  assert.equal(local.values.size,0);
  const queued=[];
  context.window.oaiq=(...args)=>queued.push(args);
  context.oaiqPurchase(ref,product);
  assert.equal(queued.length,1);
  assertPurchase(queued[0]);
});

test('server conversion keeps the ₦1,500 event and unit price in 150000 minor units',async t=>{
  const sent=[];
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    sent.push({url,init});
    return Response.json({});
  });
  const env={
    OPENAI_CONVERSION_KEY:'unit-test-token',
    SITE_ORIGIN:'https://voicefornigeria.com',
    DB:{prepare(){return {bind(){return this},async first(){return {slug:'youtube-automation',name:product.name}}}}}
  };
  await fireOpenAIConversion(env,{reference:ref,product_id:'youtube-automation-2026',amount_kobo:150000,currency:'NGN'});
  assert.equal(sent.length,1);
  assert.equal(sent[0].url,'https://bzr.openai.com/v1/events?pid=3xTiLwN2hmsy2M7Ct2dHJv');
  assert.equal(sent[0].init.method,'POST');
  const payload=JSON.parse(sent[0].init.body);
  assert.equal(payload.validate_only,false);
  assert.equal(payload.events.length,1);
  const event=payload.events[0];
  assert.equal(event.id,ref);
  assert.equal(event.type,'order_created');
  assert.equal(event.data.amount,150000);
  assert.equal(event.data.currency,'NGN');
  assert.equal(event.data.contents[0].amount,150000);
  assert.equal(event.data.contents[0].quantity,1);
  assert.ok(Number.isSafeInteger(event.timestamp_ms));
});

test('server conversion remains dormant without the existing secret binding',async t=>{
  let calls=0;
  t.mock.method(globalThis,'fetch',async()=>{calls++;throw Error('No request expected')});
  await fireOpenAIConversion({},{reference:ref,amount_kobo:150000,currency:'NGN'});
  assert.equal(calls,0);
});
