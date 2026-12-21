import test from 'node:test';
import assert from 'node:assert/strict';
import {onRequestGet} from '../functions/api/recent-course-purchases.js';
test('Creator notifications query only verified paid Creator orders with no buyer details',async()=>{
 const args=[];
 const env={DB:{prepare(sql){assert.match(sql,/v.provider_status='success'/);assert.match(sql,/o.status='paid'/);return {bind(...a){args.push(...a);return {first:async()=>({total:0})}}}}},PAYSTACK_SECRET_KEY:'sk_live_mock',PAYSTACK_MODE:'live'};
 const call=async(offer,origin)=>onRequestGet({env,request:new Request('https://digital-training.pages.dev/api/recent-course-purchases?offer='+offer,{headers:{origin}})});
 const ok=await call('creator','https://clef-opportunity2027.pages.dev');
 assert.equal(ok.headers.get('access-control-allow-origin'),'https://clef-opportunity2027.pages.dev');
 assert.deepEqual(await ok.json(),{count:0});
 assert.deepEqual(args.slice(0,3),['creator-commerce-studio',150000,'dtg-cc01']);
 assert.equal((await call('main','https://clef-opportunity2027.pages.dev')).status,403);
 assert.equal((await call('creator','https://december-promo.pages.dev')).status,403);
});
