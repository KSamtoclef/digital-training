import {response,sameOrigin,sha256} from '../../../../lib/academy.js';
import {adminCookie} from '../../../../lib/admin-auth.js';
export const onRequestPost=async({request,env})=>{
  if(!sameOrigin(request,env))return response({error:'invalid_origin'},403);
  const token=(request.headers.get('cookie')||'').split(';').map(c=>c.trim())
    .find(c=>c.startsWith('clef_admin='))?.slice('clef_admin='.length);
  if(env.DB && token && /^[a-f0-9]{64}$/.test(token)){
    await env.DB.prepare('DELETE FROM admin_sessions WHERE token_hash=?')
      .bind(await sha256(token)).run();
  }
  const res=response({ok:true});
  res.headers.set('set-cookie',adminCookie('',0));
  return res;
};
