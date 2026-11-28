import {response,getSession} from '../../lib/academy.js';
export const onRequestGet=async({request,env})=>{
  const user=await getSession(request,env);
  if(!user)return response({error:'unauthorized'},401);
  const slug=new URL(request.url).searchParams.get('slug')||'';
  if(!/^[a-z0-9-]{3,80}$/.test(slug))return response({error:'invalid_course'},400);
  const product=await env.DB.prepare(
    "SELECT p.name,p.description,p.resource_url FROM products p JOIN enrollments e ON e.product_id=p.id JOIN orders o ON o.reference=e.order_reference WHERE p.slug=? AND e.student_id=? AND o.status='paid' LIMIT 1"
  ).bind(slug,user.id).first();
  if(!product)return response({error:'not_purchased'},403);
  // This requires owner-controlled Drive sharing. Never return the URL without entitlement.
  if(!product.resource_url)return response({error:'material_pending'},503);
  return response({name:product.name,description:product.description,resource_url:product.resource_url});
};
