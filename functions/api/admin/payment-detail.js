import {response,paystack} from '../../../lib/academy.js';
import {getAdmin} from '../../../lib/admin-auth.js';
export const onRequestGet=async({request,env})=>{
  if(!await getAdmin(request,env))return response({error:'forbidden'},403);
  const ref=new URL(request.url).searchParams.get('reference')||'';
  if(!/^(?:dtg|cda)-[a-f0-9]{30}$/.test(ref))return response({error:'invalid_reference'},400);
  const o=await env.DB.prepare('SELECT status FROM orders WHERE reference=?').bind(ref).first();
  if(!o)return response({error:'not_found'},404);
  try{
    const d=await paystack(env,'/transaction/verify/'+encodeURIComponent(ref),{signal:AbortSignal.timeout(10000)});
    return response({status:d.status,channel:d.channel||null,reason:d.gateway_response||null});
  }catch{return response({error:'verification_unavailable'},503)}
};
