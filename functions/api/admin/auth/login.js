import {response,sameOrigin,emailAddress,sha256,randomToken} from '../../../../lib/academy.js';
import {adminReady,adminCookie,constantTimePasswordMatch,attemptIdentity} from '../../../../lib/admin-auth.js';

export const onRequestPost=async({request,env})=>{
  if(!sameOrigin(request,env))return response({error:'invalid_origin'},403);
  if(!adminReady(env))return response({error:'admin_setup_pending',message:'Admin password has not been configured in Cloudflare.'},503);
  if(Number(request.headers.get('content-length')||'0')>2000)return response({error:'invalid_input'},413);
  let input;
  try{input=await request.json()}catch{return response({error:'invalid_request'},400)}
  const email=emailAddress(input?.email);
  const password=typeof input?.password==='string'?input.password:'';
  if(!email||password.length<6||password.length>256)return response({error:'invalid_credentials',message:'Enter at least 6 characters.'},401);
  const identity=await attemptIdentity(request,env);
  const accountIdentity=await sha256('dt-admin-global-limit:'+env.ADMIN_EMAIL);
  const prior=await env.DB.prepare(
    "SELECT SUM(CASE WHEN identifier_hash=? THEN 1 ELSE 0 END) AS ip_count, SUM(CASE WHEN identifier_hash=? THEN 1 ELSE 0 END) AS global_count FROM admin_password_attempt_log WHERE attempted_at > datetime('now','-15 minutes') AND identifier_hash IN (?,?)"
  ).bind(identity,accountIdentity,identity,accountIdentity).first();
  if(Number(prior?.ip_count||0)>=5 || Number(prior?.global_count||0)>=30){
    return response({error:'too_many_attempts',message:'Too many sign-in attempts. Try again in 15 minutes.'},429);
  }
  const allowedAdmins=[env.ADMIN_EMAIL,'samtoclef@gmail.com','clefdigitalacademy@gmail.com'].map(e=>String(e||'').trim().toLowerCase()).filter(Boolean);
  const correctEmail=!!email&&allowedAdmins.includes(email);
  const correctPass=await constantTimePasswordMatch(password,env.ADMIN_PASSWORD);
  if(!correctEmail || !correctPass){
    await env.DB.batch([
      env.DB.prepare("INSERT INTO admin_password_attempt_log(id,identifier_hash) VALUES(?,?)").bind(crypto.randomUUID(),identity),
      env.DB.prepare("INSERT INTO admin_password_attempt_log(id,identifier_hash) VALUES(?,?)").bind(crypto.randomUUID(),accountIdentity)
    ]);
    return response({error:'invalid_credentials',message:'Email or password is incorrect.'},401);
  }
  const session=randomToken();
  const seconds=8*60*60;
  await env.DB.prepare(
    "INSERT INTO admin_sessions(token_hash,email,expires_at) VALUES(?,?,datetime('now','+8 hours'))"
  ).bind(await sha256(session),email).run();
  await env.DB.prepare(
    "DELETE FROM admin_password_attempt_log WHERE identifier_hash=?"
  ).bind(identity).run().catch(()=>{});
  const res=response({ok:true,role:'admin'});
  res.headers.set('set-cookie',adminCookie(session,seconds));
  return res;
};
