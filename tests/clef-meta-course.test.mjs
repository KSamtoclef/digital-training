import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import {clefCourseMetaPayload} from '../lib/clef-meta-course.js';
const root='https://digital-training.pages.dev';
const main={slug:'ai-digital-marketing-guide',amount_kobo:200000,currency:'NGN'},screen={slug:'screen-youtube-18',amount_kobo:350000,currency:'NGN'};
const paid={status:'paid',provider_mode:'live'};
const db=row=>({prepare:()=>({bind:()=>({first:async()=>row})})});
const data=(item=main,reference='dtg-c1e3'+'1'.repeat(26))=>({env:{DB:db({offer:item===screen?'screen':'skillspark'})},request:new Request(root+'/api/access'),reference,item,result:paid});
test('verified purchases have the real price, product-specific ID and stable deduplication',async()=>{
 const a=await clefCourseMetaPayload(data()),b=await clefCourseMetaPayload(data(screen,'dtg-c1e4'+'2'.repeat(26)));
 assert.deepEqual([a.offer,a.value,a.currency,a.content_id],['skillspark',2000,'NGN',main.slug]);
 assert.deepEqual([b.offer,b.value,b.currency,b.content_id],['screen',3500,'NGN',screen.slug]);
 assert.match(a.id,/^clef_[a-f0-9]{64}$/);assert.notEqual(a.id,b.id);assert.equal((await clefCourseMetaPayload(data())).id,a.id);
});
test('declines pending, test, wrong domains, mismatched offers, and promo orders',async()=>{
 for(const o of [
  {result:{status:'pending',provider_mode:'live'}},{result:{status:'paid',provider_mode:'other'}},
  {request:new Request('https://december-promo.pages.dev/api/access')},{item:screen},
  {item:{...main,amount_kobo:350000}},{reference:'dtg-c1e2'+'1'.repeat(26)},
  {env:{DB:db(null)}},{env:{DB:db({offer:'screen'})}},{env:{DB:undefined}},
 ])assert.equal(await clefCourseMetaPayload({...data(),...o}),null);
});
const init=fs.readFileSync(new URL('../public/clef-meta-purchase.js',import.meta.url),'utf8');
function script({url=root+'/payment?offer=skillspark',check=false,gpc=false,referrer=root+'/'}={}){
 const memory=new Map(),nodes={};let frames=0;
 const window={};const location=new URL(url);
 nodes['clef-ad-measurement']={hidden:true};nodes['clef-meta-opt-in']={checked:check};
 vm.runInNewContext(init,{window,location,navigator:{globalPrivacyControl:gpc},URL,Date,localStorage:{setItem:(k,v)=>memory.set(k,v),getItem:k=>memory.get(k)},document:{referrer,getElementById:id=>nodes[id],createElement:()=>{frames++;throw Error('fixture stops before external SDK');}}});
 return {api:window.ClefMetaPurchase,nodes,memory,frames:()=>frames};
}
test('no consent record for promo traffic, GPC, other offers, or people who leave opt-in unchecked',()=>{
 const ref=data().reference;
 for(const args of [{check:true,url:root+'/payment?offer=skillspark&src=december-promo'},{check:true,url:root+'/payment'},{check:true,gpc:true},{check:true,referrer:''},{check:true,referrer:'https://december-promo.pages.dev/digital-training/'},{check:true,referrer:root+'/?src=december-promo'},{}]){
  const b=script(args);b.api.show('skillspark');b.api.remember('skillspark',ref);assert.equal(b.memory.size,0);assert.equal(b.api.checkoutSignal('skillspark'),undefined);
 }
 const b=script({check:true});b.api.remember('skillspark',ref);assert.equal(b.memory.size,1);assert.equal(b.api.checkoutSignal('skillspark'),'skillspark');
 b.api.verified(ref,{status:'pending'});assert.equal(b.frames(),0);
});
test('Screen requires the original Screen page before checkout and affirmative opt-in',()=>{
 const url=root+'/screen/checkout/';
 assert.equal(script({url,check:true,referrer:root+'/screen/'}).api.checkoutSignal('screen'),'screen');
 assert.equal(script({url,check:true,referrer:root+'/'}).api.checkoutSignal('screen'),undefined);
 assert.equal(script({url,check:true,referrer:'https://december-promo.pages.dev/screen/'}).api.checkoutSignal('screen'),undefined);
});
test('receipt frame targets one pixel only and does not send a PageView',async()=>{
 const id='clef_'+'a'.repeat(64),posted=[],calls=[];let handle;
 const src=fs.readFileSync(new URL('../public/clef-meta-receipt.html',import.meta.url),'utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
 const parent={postMessage:(...args)=>posted.push(args)},window={};
 const document={createElement:()=>({}),head:{append:s=>{window.fbq.callMethod=(...a)=>calls.push(a);s.onload()}}};
 vm.runInNewContext(src,{window,parent,location:new URL(root+'/clef-meta-receipt.html'),navigator:{},document,addEventListener:(n,f)=>{handle=f;}});
 const event={id,offer:'skillspark',value:2000,currency:'NGN',content_id:main.slug};
 handle({source:parent,origin:'https://december-promo.pages.dev',data:{mode:'clef-meta-purchase',event}});assert.equal(calls.length,0);
 handle({source:parent,origin:root,data:{mode:'clef-meta-purchase',event}});
 assert.equal(calls.length,3);assert.deepEqual(calls.at(-1).slice(0,3),['trackSingle','277386131662358','Purchase']);
 assert.equal(calls.at(-1)[3].value,2000);assert.equal(calls.at(-1)[4].eventID,id);
 assert.equal(posted.at(-1)[0].queued,id);
 handle({source:parent,origin:root,data:{mode:'clef-meta-purchase',event}});assert.equal(calls.length,3);
});
