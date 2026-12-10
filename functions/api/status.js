import {ready,response,deliveryUrlFor,mentorshipTarget,effectiveCoursePrice,guideOfferDetails} from '../../lib/academy.js';
export const onRequestGet=async({env})=>{
  let catalog=false,delivery=false,mentorship=false;
  let paidWeek=0;
  let startWeek=0;
  let guide_offer=null;
  if(env.DB){
    try{
      const sw=await env.DB.prepare("SELECT COUNT(DISTINCT buyer_email) AS n FROM orders WHERE created_at>=datetime('now','-7 days')").first();
      startWeek=Number(sw?.n||0);
    }catch{}
    try{
      const pw=await env.DB.prepare("SELECT COUNT(*) AS n FROM orders WHERE status='paid' AND created_at>=datetime('now','-7 days')").first();
      paidWeek=Number(pw?.n||0);
    }catch{}
    try{
      const course=await env.DB.prepare(
        "SELECT slug,type,resource_url,price_kobo,currency FROM products WHERE slug IN ('ai-digital-marketing-guide','youtube-automation') AND status='published' ORDER BY (slug='ai-digital-marketing-guide') DESC LIMIT 1"
      ).first();
      catalog=Boolean(course);
      delivery=Boolean(deliveryUrlFor(course))&&(course?.type!=='ebook'||Boolean(env.EMAIL_FROM&&env.RESEND_API_KEY));
      if(course?.slug==='ai-digital-marketing-guide'){
        const now=Date.now();
        guide_offer={...guideOfferDetails(now),price:{amount_kobo:effectiveCoursePrice(course,now),currency:course.currency}};
      }
    }catch{}
    try{
      const mentor=await env.DB.prepare(
        "SELECT resource_url FROM products WHERE slug='youtube-automation-mentorship' AND status='published'"
      ).first();
      mentorship=ready(env)&&Boolean(await mentorshipTarget(env,{...mentor,type:'mentorship'}));
    }catch{}
  }
  return response({
    brand:'Digital Training',
    stage:ready(env)&&delivery?(env.PAYSTACK_MODE==='live'?'enrollment_ready':'qa_testing'):'prelaunch',
    catalog_ready:catalog,
    accepting_payments:ready(env)&&delivery&&env.PAYSTACK_MODE==='live',
    accepting_mentorship:mentorship,
    test_checkout_available:ready(env)&&delivery&&env.PAYSTACK_MODE==='test',
    guide_offer,
    paid_week:paidWeek,
    started_week:startWeek
  });
};
