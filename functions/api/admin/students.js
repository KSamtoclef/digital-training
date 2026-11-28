import {response} from '../../../lib/academy.js';
import {getAdmin} from '../../../lib/admin-auth.js';
export const onRequestGet=async({request,env})=>{
  if(!await getAdmin(request,env))return response({error:'forbidden'},403);
  try{
    const rows=await env.DB.prepare(
      "SELECT s.id,s.email,s.display_name,s.created_at,COUNT(DISTINCT e.product_id) AS courses,COUNT(DISTINCT CASE WHEN o.status='paid' THEN o.reference END) AS purchases FROM students s LEFT JOIN enrollments e ON e.student_id=s.id LEFT JOIN orders o ON o.buyer_email=s.email GROUP BY s.id ORDER BY s.created_at DESC LIMIT 150"
    ).all();
    return response({students:rows.results||[]});
  }catch{return response({error:'students_unavailable'},503)}
};
