import {ready,response,deliveryUrlFor,mentorshipTarget} from '../../lib/academy.js';
export const onRequestGet=async({env})=>{
  let catalog=false,delivery=false,mentorship=false;
  let paidWeek=0;
  let startWeek=0;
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
        "SELECT resource_url FROM products WHERE slug='youtube-automation' AND status='published'"
      ).first();
      catalog=Boolean(course);
      delivery=Boolean(deliveryUrlFor({...course,type:'course'}));
    }catch{}
    try{
      const mentor=await env.DB.prepare(
        "SELECT resource_url FROM products WHERE slug='youtube-automation-mentorship' AND status='published'"
      ).first();
      mentorship=ready(env)&&Boolean(await mentorshipTarget(env,{...mentor,type:'mentorship'}));
    }catch{}
  }
  return response({
    brand:'Clef Digital Academy',
    stage:ready(env)&&delivery?(env.PAYSTACK_MODE==='live'?'enrollment_ready':'qa_testing'):'prelaunch',
    catalog_ready:catalog,
    accepting_payments:ready(env)&&delivery&&env.PAYSTACK_MODE==='live',
    accepting_mentorship:mentorship,
    test_checkout_available:ready(env)&&delivery&&env.PAYSTACK_MODE==='test',
    paid_week:paidWeek,
    started_week:startWeek
  });
};
