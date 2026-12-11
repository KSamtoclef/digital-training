import {response,verifyAndFulfill,deliveryUrlFor,mentorshipTarget,emailAddress,dispatchPurchaseEmail} from '../../lib/academy.js';
// Self-service access recovery. Paystack sends every buyer a payment receipt
// containing the order reference. Email plus that unguessable reference is the
// key, so buyers can always reach their delivery link even when transactional
// mail is not configured. Server-side re-verification keeps status honest:
// a pending order that actually paid is marked paid here like every other path.
export const onRequestPost=async({request,env,waitUntil})=>{
  if(!env.DB || !env.PAYSTACK_SECRET_KEY)return response({status:'unavailable'},503);
  let input;try{input=await request.json()}catch{return response({error:'invalid_json'},400)}
  const email=emailAddress(input?.email);
  const ref=String(input?.reference||'').trim().toLowerCase();
  if(!email||!/^(?:cda|dtg)-[a-f0-9]{30}$/.test(ref))return response({error:'no_match'},404);
  const order=await env.DB.prepare('SELECT reference,buyer_email,product_id,status FROM orders WHERE reference=?').bind(ref).first();
  if(!order||order.buyer_email!==email)return response({error:'no_match'},404);
  let result;
  try{result=await verifyAndFulfill(env,ref)}
  catch{return response({status:'verification_pending'},503)}
  if(result.status!=='paid')return response({status:result.status});
  waitUntil(dispatchPurchaseEmail(env,ref));
  const item=await env.DB.prepare(
    "SELECT p.slug,p.name,p.type,p.resource_url FROM orders o JOIN products p ON p.id=o.product_id WHERE o.reference=?"
  ).bind(ref).first();
  const url=item?.type==='mentorship'
    ? await mentorshipTarget(env,item)
    : deliveryUrlFor(item||{},ref);
  if(!url)return response({status:'paid',redirect_ready:false,name:item?.name||'Your purchase'});
  return response({status:'paid',redirect_ready:true,name:item.name,redirect_url:url});
};
