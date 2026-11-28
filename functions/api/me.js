import {response,getSession} from '../../lib/academy.js';
export const onRequestGet=async({request,env})=>{
  const user=await getSession(request,env);
  if(!user)return response({authenticated:false},401);
  const result=await env.DB.prepare(
    "SELECT p.slug,p.name,p.type,p.description,o.reference,o.paid_at FROM enrollments e JOIN products p ON p.id=e.product_id JOIN orders o ON o.reference=e.order_reference WHERE e.student_id=? AND o.status='paid' ORDER BY e.created_at DESC"
  ).bind(user.id).all();
  return response({authenticated:true,student:{email:user.email,name:user.display_name},courses:result.results||[]});
};
