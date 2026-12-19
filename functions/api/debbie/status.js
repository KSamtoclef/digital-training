import {response,verifyAndFulfill,dispatchPurchaseEmail} from '../../../lib/academy.js';
import {DEBBIE_SLUG,DEBBIE_KOBO} from '../../../lib/debbie.js';
export async function onRequestGet({request,env,waitUntil}){
 const ref=new URL(request.url).searchParams.get('reference')||'';
 if(!/^dtg-db15[a-f0-9]{26}$/.test(ref))return response({status:'not_found'},404);
 if(!env.DB||!env.PAYSTACK_SECRET_KEY)return response({status:'unavailable'},503);
 try{
 const hit=await env.DB.prepare("SELECT 1 AS yes FROM orders o JOIN products p ON p.id=o.product_id WHERE o.reference=? AND p.slug=? AND o.amount_kobo=? AND o.currency='NGN'").bind(ref,DEBBIE_SLUG,DEBBIE_KOBO).first();
 if(!hit)return response({status:'not_found'},404);
 const result=await verifyAndFulfill(env,ref);
 if(result.status==='paid')waitUntil(dispatchPurchaseEmail(env,ref));
 return response({status:result.status});
 }catch{return response({status:'verification_pending'},503)}
}
