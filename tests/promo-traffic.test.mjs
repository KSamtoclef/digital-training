import test from 'node:test';
import assert from 'node:assert/strict';
import {onRequestPost} from '../functions/api/promo-track.js';
const call=async(payload,{origin='https://december-promo.pages.dev',ua='Mozilla/5.0',type='text/plain'}={})=>{
  const writes=[];
  const req=new Request('https://digital-training.pages.dev/api/promo-track',{method:'POST',headers:{origin,'user-agent':ua,'content-type':type,'cf-connecting-ip':'192.0.2.12'},body:payload});
  const res=await onRequestPost({request:req,env:{DB:{prepare:()=>({bind:(...values)=>({run:async()=>{writes.push(values);return {success:true};}})})}}});
  return {status:res.status,writes};
};
test('three anonymous activity counters are separated by offer',async()=>{
  for(const [offer,path] of [['main','digital-training'],['screen','screen']]){
    for(const [kind,event] of [['view','promo_view'],['checkout','promo_checkout_click'],['video','promo_video_play']]){
      const {status,writes}=await call(offer+':'+kind);
      assert.equal(status,204);assert.equal(writes.length,1);
      assert.deepEqual(writes[0].slice(1,3),[event,'/december-promo/'+path]);
      assert.match(writes[0][3],/^[a-f0-9]{64}$/);
    }
  }
});
test('rejects non-promo traffic, non-allowlisted payloads, and bots',async()=>{
  assert.deepEqual(await call('main:view',{origin:'https://example.com'}),{status:403,writes:[]});
  assert.deepEqual(await call('main:paid'),{status:400,writes:[]});
  assert.deepEqual(await call('main:view:someone@example.com'),{status:400,writes:[]});
  assert.deepEqual(await call('main:view',{ua:'Googlebot'}),{status:204,writes:[]});
  assert.deepEqual(await call('a'.repeat(65)),{status:413,writes:[]});
});
