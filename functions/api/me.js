import {response,getSession,isTelegramUrl} from '../../lib/academy.js';
export const onRequestGet=async({request,env})=>{
  const user=await getSession(request,env);
  if(!user)return response({authenticated:false},401);
  const result=await env.DB.prepare(
    "SELECT p.slug,p.name,p.type,p.description,o.reference,o.paid_at FROM enrollments e JOIN products p ON p.id=e.product_id JOIN orders o ON o.reference=e.order_reference WHERE e.student_id=? AND o.status='paid' ORDER BY e.created_at DESC"
  ).bind(user.id).all();
  const courses=result.results||[];
  let telegram_channel_url='';
  if(courses.length){
    try{
      const setting=await env.DB.prepare("SELECT value FROM site_settings WHERE key='telegram_channel_url'").first();
      const candidate=String(setting?.value||'').trim();
      if(isTelegramUrl(candidate))telegram_channel_url=candidate;
    }catch{}
  }
  return response({authenticated:true,student:{email:user.email,name:user.display_name},courses,telegram_channel_url});
};
