import { response,emailAddress,sameOrigin,randomToken,sha256,sendMail,siteOrigin } from '../../../lib/academy.js';
export const onRequestPost=async({request,env})=>{
  if(!sameOrigin(request,env))return response({error:'invalid_origin'},403);
  if(!env.DB||!env.RESEND_API_KEY||!env.EMAIL_FROM)return response({error:'access_unavailable'},503);
  let body;try{body=await request.json()}catch{return response({error:'bad_request'},400)}
  const email=emailAddress(body?.email);
  const debbie=body?.next==='debbie';
  if(debbie&&(new URL(request.url).origin!=='https://digital-training.pages.dev'||request.headers.get('origin')!=='https://digital-training.pages.dev'))return response({error:'invalid_origin'},403);
  if(!email)return response({error:'invalid_email'},400);
  // Same response for unknown and known addresses; no user enumeration.
  const safe={ok:true,message:'If this email has a purchase, check your inbox for a secure sign-in link.'};
  const student=await env.DB.prepare(
    "SELECT s.id FROM students s JOIN enrollments e ON e.student_id=s.id WHERE s.email=? LIMIT 1"
  ).bind(email).first();
  if(debbie){
    const paid=await env.DB.prepare("SELECT 1 AS allowed FROM enrollments e JOIN orders o ON o.reference=e.order_reference AND o.product_id=e.product_id JOIN products p ON p.id=e.product_id WHERE e.student_id=? AND p.slug='debbie-digital-15-courses' AND o.status='paid' LIMIT 1").bind(student?.id||'').first();
    if(!paid)return response(safe);
  }
  const isAdmin = !debbie && Boolean(env.ADMIN_EMAIL && env.ADMIN_ENABLED==='true' && email===emailAddress(env.ADMIN_EMAIL));
  if(!student && !isAdmin)return response(safe);
  if(isAdmin){
    await env.DB.prepare("INSERT INTO students(id,email) VALUES(?,?) ON CONFLICT(email) DO NOTHING").bind(crypto.randomUUID(),email).run();
  }
  const recent=await env.DB.prepare(
    "SELECT 1 FROM login_tokens WHERE email=? AND created_at>datetime('now','-5 minutes') LIMIT 1"
  ).bind(email).first();
  if(recent)return response(safe);
  const token=randomToken();
  const hash=await sha256(token);
  await env.DB.prepare(
    "INSERT INTO login_tokens(token_hash,email,expires_at) VALUES(?,?,datetime('now','+15 minutes'))"
  ).bind(hash,email).run();
  const link=(debbie?'https://digital-training.pages.dev':siteOrigin(env))+'/api/auth/confirm?token='+token+(debbie?'&next=debbie':isAdmin?'&next=admin':'');
  try{
    await sendMail(env,email,'Your secure Digital Training sign-in link',
      '<h2>Sign in to '+(debbie?'Clef Digital Training':'Digital Training')+'</h2><p>This one-time link expires in 15 minutes.</p><p><a href="'+link+'">'+(debbie?'Open your recorded courses':'Access My Learning')+'</a></p><p>If you did not request it, ignore this email.</p>');
  }catch{
    await env.DB.prepare("DELETE FROM login_tokens WHERE token_hash=?").bind(hash).run().catch(()=>{});
    return response({error:'email_unavailable',message:'Please try again later.'},503);
  }
  return response(safe);
};
