import {response,getSession,DECEMBER_VIDEO_SLUG,DECEMBER_VIDEO_RESOURCE} from '../../lib/academy.js';
export const onRequestGet=async({request,env})=>{
 if(!env.DB)return response({error:'unavailable'},503);
 const ref=new URL(request.url).searchParams.get('reference')||'';
 try{
 const base="SELECT o.reference FROM orders o JOIN products p ON p.id=o.product_id JOIN enrollments e ON e.order_reference=o.reference WHERE p.slug=? AND p.resource_url=? AND p.type='ebook' AND o.status='paid'";
 let entitled;
 if(ref){
 if(!/^(?:dtg|cda)-[a-f0-9]{30}$/.test(ref))return response({error:'not_purchased'},403);
 entitled=await env.DB.prepare(base+" AND o.reference=? LIMIT 1").bind(DECEMBER_VIDEO_SLUG,DECEMBER_VIDEO_RESOURCE,ref).first();
 }else{
 const user=await getSession(request,env);
 if(!user)return response({error:'unauthorized'},401);
 entitled=await env.DB.prepare(base+" AND e.student_id=? LIMIT 1").bind(DECEMBER_VIDEO_SLUG,DECEMBER_VIDEO_RESOURCE,user.id).first();
 }
 if(!entitled)return response({error:'not_purchased'},403);
 const {results=[]}=await env.DB.prepare("SELECT part_no,data_b64 FROM december_video_pdf_parts ORDER BY part_no").all();
 if(results.length!==28||results.some((p,i)=>p.part_no!==i))return response({error:'material_pending'},503);
 const bytes=Uint8Array.from(atob(results.map(p=>p.data_b64).join('')),c=>c.charCodeAt(0));
 if(bytes.length!==245193)return response({error:'material_pending'},503);
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 if(hash!=='990ad74df23f86f0e0170f7de99b51f2796ef90fadf075e8789bd51d72d7a639')return response({error:'material_pending'},503);
 return new Response(bytes,{headers:{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="Digital-Training-AI-Video-Masterclass.pdf"','Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'}});
 }catch{return response({error:'unavailable'},503)}
};
