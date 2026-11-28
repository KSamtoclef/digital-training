import {response,sameOrigin,readSessionToken,sha256,cookie} from '../../../lib/academy.js';
export const onRequestPost=async({request,env})=>{
  if(!sameOrigin(request,env))return response({error:'invalid_origin'},403);
  const token=readSessionToken(request);
  if(token&&/^[a-f0-9]{64}$/.test(token)&&env.DB){
    await env.DB.prepare("DELETE FROM student_sessions WHERE token_hash=?").bind(await sha256(token)).run();
  }
  const out=response({ok:true});
  out.headers.set('set-cookie',cookie('',0));
  return out;
};
