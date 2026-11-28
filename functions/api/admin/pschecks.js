import {response} from '../../../lib/academy.js';
import {getAdmin} from '../../../lib/admin-auth.js';
// Admin-only: verify recent pending orders directly against Paystack
// to show why payments stall (decline reason, channel, attempts).
export const onRequestGet=async({request,env})=>{
  const user=await getAdmin(request,env);
  if(!user)return response({error:'forbidden'},403);
  if(!env.PAYSTACK_SECRET_KEY)return response({error:'no_key'},503);
  const rows=await env.DB.prepare(
    "SELECT reference,buyer_email,amount_kobo,created_at FROM orders WHERE status='pending' ORDER BY created_at DESC LIMIT 12"
  ).all();
  const out=[];
  for(const r of rows.results||[]){
    try{
      const res=await fetch('https://api.paystack.co/transaction/verify/'+encodeURIComponent(r.reference),{headers:{authorization:'Bearer '+env.PAYSTACK_SECRET_KEY}});
      const j=await res.json();
      const d=j?.data||{};
      out.push({ref:r.reference.slice(4,10),email:r.buyer_email,when:r.created_at,ps:d.status,channel:d.channel||null,gateway:d.gateway_response||null,attempts:d.attempt_count??null,paid_kobo:d.amount??null,expected:r.amount_kobo});
    }catch{out.push({ref:r.reference.slice(4,10),email:r.buyer_email,err:'verify_failed'})}
  }
  return response({checked:out.length,rows:out});
};
