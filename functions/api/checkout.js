import { response,emailAddress,sameOrigin,ready,paystack,siteOrigin,randomToken,deliveryUrlFor,mentorshipTarget } from '../../lib/academy.js';

export const onRequestPost = async ({ request, env }) => {
  if(!sameOrigin(request,env)) return response({error:'invalid_origin'},403);
  if(!ready(env)) return response({error:'checkout_not_ready',message:'Enrollment is being configured.'},503);
  if((Number(request.headers.get('content-length'))||0)>4000) return response({error:'invalid_request'},413);
  let body;
  try{body=await request.json()}catch{return response({error:'invalid_json'},400)}
  const email=emailAddress(body?.email);
  const slug=typeof body?.slug==='string'?body.slug.trim():'';
  if(!email || !/^[a-z0-9-]{3,80}$/.test(slug))return response({error:'invalid_details'},400);
  if(env.PAYSTACK_MODE==='test' && (!env.QA_ALLOWED_EMAIL || email!==emailAddress(env.QA_ALLOWED_EMAIL))){
    return response({error:'test_checkout_restricted'},403);
  }
  const item=await env.DB.prepare(
    "SELECT id,slug,name,type,price_kobo,currency,resource_url FROM products WHERE slug=? AND status='published'"
  ).bind(slug).first();
  if(!item || !['course','mentorship','ebook'].includes(item.type))return response({error:'product_unavailable'},404);
  // Do not charge until this product's delivery destination is configured.
  // Mentorship has no delivery link: it falls back to the admin's Telegram links.
  const deliverable=item.type==='mentorship'
    ? Boolean(await mentorshipTarget(env,item))
    : Boolean(deliveryUrlFor(item));
  if(!deliverable){
    return response({error:'delivery_not_ready',message:'Access for this product is not yet ready.'},503);
  }
  let amountKobo=item.price_kobo;
  try{
    const sr=await env.DB.prepare("SELECT key,value FROM site_settings WHERE key IN ('bf_start','bf_end','bf_price_kobo')").all();
    const s2={};for(const r of (sr.results||[]))s2[r.key]=String(r.value||'').trim();
    const bp=Number(s2.bf_price_kobo||0);
    const st=Date.parse(s2.bf_start||'');const en=Date.parse(s2.bf_end||'');
    if(bp>=1000&&!isNaN(st)&&!isNaN(en)&&Date.now()>=st&&Date.now()<=en)amountKobo=bp;
  }catch{}
  const ref='dtg-'+randomToken(15);
  try {
    await env.DB.prepare(
      "INSERT INTO orders(reference,product_id,buyer_email,amount_kobo,currency,status) VALUES(?,?,?,?,?,'pending')"
    ).bind(ref,item.id,email,amountKobo,item.currency).run();
    const pay=await paystack(env,'/transaction/initialize',{
      method:'POST',
      signal:AbortSignal.timeout(18000),
      body:JSON.stringify({
        email,
        amount:amountKobo,
        currency:item.currency,
        reference:ref,
        callback_url:siteOrigin(env)+'/payment',
        metadata:{course_slug:item.slug,brand:item.slug==='creator-bundle'?'Clevdata':'Digital Training'}
      })
    });
    if(!/^https:\/\/checkout\.paystack\.com\//.test(pay?.authorization_url||'')){
      throw Error('bad_checkout_url');
    }
    return response({checkout_url:pay.authorization_url,reference:ref});
  }catch(e){
    await env.DB.prepare("UPDATE orders SET status='failed' WHERE reference=? AND status='pending'").bind(ref).run().catch(()=>{});
    return response({error:'checkout_unavailable',message:'Could not open the payment page. Please check your connection and try again.'},503);
  }
};
