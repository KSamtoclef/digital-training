import {clefCourseMetaPayload} from '../../lib/clef-meta-course.js';
import {isSkillSparkOrder} from '../../lib/skillspark.js';
import {response,verifyAndFulfill,deliveryUrlFor,mentorshipTarget,dispatchPurchaseEmail,isTelegramUrl,clefBonusUrlFor} from '../../lib/academy.js';
// Instant post-payment handoff. The buyer's unguessable order reference is
// re-verified against Paystack server-side before any resource URL is returned.
async function paidChannelLink(env){
  try{
    const setting=await env.DB.prepare("SELECT value FROM site_settings WHERE key='telegram_channel_url'").first();
    const url=String(setting?.value||'').trim();
    return isTelegramUrl(url)?url:'';
  }catch{return ''}
}
export const onRequestGet=async({request,env,waitUntil})=>{
  if(!env.DB || !env.PAYSTACK_SECRET_KEY)return response({status:'unavailable'},503);
  const ref=new URL(request.url).searchParams.get('reference')||'';
  if(!/^(?:cda|dtg)-[a-f0-9]{30}$/.test(ref))return response({error:'invalid_reference'},400);
  try{
    const result=await verifyAndFulfill(env,ref);
    if(result.status!=='paid')return response({status:result.status,...(result.status==='pending'?{provider_status:result.provider_status||'unknown'}:{})});
    waitUntil(dispatchPurchaseEmail(env,ref));
    const [telegram_channel_url,item]=await Promise.all([
      paidChannelLink(env),
      env.DB.prepare(
        "SELECT p.slug,p.name,p.type,p.resource_url,o.amount_kobo,o.currency FROM orders o JOIN products p ON p.id=o.product_id WHERE o.reference=?"
      ).bind(ref).first()
    ]);
    const url=item?.type==='mentorship'
      ? await mentorshipTarget(env,item)
      : deliveryUrlFor(item||{},ref);
    if(!url)return response({status:'paid',redirect_ready:false,telegram_channel_url});
    const metaCourse=await clefCourseMetaPayload({env,request,reference:ref,item,result});
    return response({
      ...(metaCourse?{meta_course_purchase:metaCourse}:{}),
      status:'paid',
      redirect_ready:true,
      product:{slug:item.slug,name:item.name,type:item.type,amount_kobo:Number(item.amount_kobo)||0,...(new URL(request.url).hostname==='digital-training.pages.dev'&&item.slug==='december-ai-video'?{currency:item.currency,provider_mode:result.provider_mode}:{})},
      redirect_url:url,
      ...(isSkillSparkOrder(item,ref)?{learning_url:'/learning#skillspark'}:{}),
      ...(clefBonusUrlFor(item,ref)?{bonus_url:clefBonusUrlFor(item,ref)}:{}),
      telegram_channel_url
    });
  }catch{
    return response({status:'verification_pending'},503);
  }
};
