import { response,emailAddress,sameOrigin,randomToken } from '../../lib/academy.js';

export const onRequestPost = async ({ request, env }) => {
  if(!sameOrigin(request,env)) return response({error:'invalid_origin'},403);
  if((Number(request.headers.get('content-length'))||0)>2000) return response({error:'invalid_request'},413);
  let body;
  try{body=await request.json()}catch{return response({error:'invalid_json'},400)}
  const email=emailAddress(body?.email);
  if(!email || email.length>254) return response({error:'invalid_email'},400);
  if(body?.consent!==true)return response({error:'consent_required'},400);
  try{
    await env.DB.prepare('INSERT OR IGNORE INTO leads(email,source) VALUES(?,?)').bind(email,'home').run();
    await env.DB.prepare("INSERT OR IGNORE INTO lead_followups(email,token) SELECT ?,? WHERE NOT EXISTS(SELECT 1 FROM email_recovery_optouts WHERE email=?)").bind(email,randomToken(24),email).run();
    await env.DB.prepare(
      "INSERT OR IGNORE INTO email_outbox(id,kind,recipient,status) VALUES(?,'lead_intro',?,'queued')"
    ).bind('lead:'+email,email).run();
    return response({saved:true});
  }catch{
    return response({error:'save_failed'},503);
  }
};
