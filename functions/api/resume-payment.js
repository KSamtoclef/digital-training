import {response,emailAddress,sameOrigin,paystack,effectiveCoursePrice,isClefDirectPayment} from '../../lib/academy.js';

// Require the checkout reference AND the original email. Never expose buyer details.
export const onRequestPost=async({request,env})=>{
  if(!sameOrigin(request,env))return response({error:'invalid_origin'},403);
  let body;try{body=await request.json()}catch{return response({error:'invalid_json'},400)}
  const ref=String(body.reference||''),email=emailAddress(body.email);
  if(!/^(?:dtg|cda)-[a-f0-9]{30}$/.test(ref)||!email)return response({error:'invalid_details'},400);
  // The final Guide reminder gets up to 24 hours from send acceptance, capped at 96 hours from checkout.
  const o=await env.DB.prepare(`SELECT o.status,o.amount_kobo,o.product_id,p.slug,p.price_kobo,r.checkout_url FROM orders o JOIN products p ON p.id=o.product_id LEFT JOIN checkout_recovery r ON r.reference=o.reference WHERE o.reference=? AND o.buyer_email=? AND (
    o.created_at>=datetime('now','-2 days')
    OR (
      p.slug='ai-digital-marketing-guide'
      AND unixepoch(o.created_at)>=unixepoch('now')-96*3600
      AND EXISTS (
        SELECT 1 FROM email_outbox e
        WHERE e.related_reference=o.reference
          AND lower(e.recipient)=lower(o.buyer_email)
          AND e.kind='checkout_followup_48h' AND e.status='sent'
          AND unixepoch(e.delivered_at)>=unixepoch(o.created_at)+48*3600
          AND unixepoch(e.delivered_at) BETWEEN unixepoch('now')-24*3600 AND unixepoch('now')
      )
    )
  )`).bind(ref,email).first();
  if(!o)return response({error:'not_found',message:'Check the email used for your original enrollment.'},404);
  try{
    const d=await paystack(env,'/transaction/verify/'+encodeURIComponent(ref),{signal:AbortSignal.timeout(10000)});
    if(d.status==='success'||o.status==='paid')return response({status:'paid',reference:ref});
    const existing=await env.DB.prepare("SELECT 1 AS found FROM orders WHERE buyer_email=? AND product_id=? AND status='paid' LIMIT 1").bind(email,o.product_id).first();
    if(existing)return response({status:'support',message:'An earlier payment may have completed. Please check your receipt or contact support before paying again.'});
    if(o.status==='refunded'||d.status==='reversed')return response({status:'support'});
    // Never resume the old offer at a different price or initialize a second charge while payment is processing.
    if(['pending','processing','queued'].includes(d.status))return response({status:'processing'});
    if(d.status==='ongoing'){
      if((isClefDirectPayment(o,ref)||o.amount_kobo===effectiveCoursePrice(o))&&/^https:\/\/checkout\.paystack\.com\//.test(o.checkout_url||''))return response({status:'resume',checkout_url:o.checkout_url});
      return response({status:'processing'});
    }
    if(['abandoned','failed'].includes(d.status))return response({status:'retry',slug:o.slug,...(isClefDirectPayment(o,ref)?{retry_path:'/payment'}:{})});
    return response({status:'support'});
  }catch{return response({status:'verification_pending',message:'We could not check your existing payment. Please try again or contact support.'},503)}
};
