import {sha256,randomToken,cookie,siteOrigin} from '../../../lib/academy.js';
export const onRequestGet=async({request,env})=>{
  const referrer={'referrer-policy':'no-referrer','cache-control':'no-store'};
  const here=new URL(request.url);
  const debbie=here.origin==='https://digital-training.pages.dev'&&here.searchParams.get('next')==='debbie';
  const origin=debbie?here.origin:siteOrigin(env);
  const target=debbie?'/debbie/library/':'/learning';
  if(!env.DB)return Response.redirect(origin+target+'?login=unavailable',303);
  const token=new URL(request.url).searchParams.get('token')||'';
  if(!/^[0-9a-f]{64}$/.test(token))return new Response(null,{status:303,headers:{location:origin+target+'?login=expired',...referrer}});
  const hash=await sha256(token);
  const found=await env.DB.prepare(
    "SELECT email FROM login_tokens WHERE token_hash=? AND consumed_at IS NULL AND expires_at>datetime('now')"
  ).bind(hash).first();
  if(!found)return new Response(null,{status:303,headers:{location:origin+target+'?login=expired',...referrer}});
  const update=await env.DB.prepare(
    "UPDATE login_tokens SET consumed_at=datetime('now') WHERE token_hash=? AND consumed_at IS NULL AND expires_at>datetime('now')"
  ).bind(hash).run();
  if(update.meta?.changes!==1)return new Response(null,{status:303,headers:{location:origin+target+'?login=expired',...referrer}});
  const student=await env.DB.prepare('SELECT id FROM students WHERE email=?').bind(found.email).first();
  if(!student)return new Response(null,{status:303,headers:{location:origin+target+'?login=expired',...referrer}});
  const session=randomToken();
  await env.DB.prepare(
    "INSERT INTO student_sessions(token_hash,student_id,expires_at) VALUES(?,?,datetime('now','+7 days'))"
  ).bind(await sha256(session),student.id).run();
  const wantsAdmin=new URL(request.url).searchParams.get('next')==='admin';
  const adminAllowed=wantsAdmin && env.ADMIN_ENABLED==='true' && found.email===String(env.ADMIN_EMAIL||'').trim().toLowerCase();
  return new Response(null,{status:303,headers:{location:origin+(adminAllowed?'/admin/':target),...referrer,'set-cookie':cookie(session,7*86400)}});
};
