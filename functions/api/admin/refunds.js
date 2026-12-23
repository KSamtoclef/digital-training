import {response,sameOrigin} from '../../../lib/academy.js';
import {getAdmin} from '../../../lib/admin-auth.js';
import {refundOrder,refundCase,recordRefundRequest,syncRefund,issueRefund,liveRefundReady,validRefundOrderRef} from '../../../lib/refunds.js';
const list=async env=>{
  const {results=[]}=await env.DB.prepare("SELECT r.*,o.buyer_email,o.amount_kobo,o.currency,o.status AS order_status,p.name FROM refund_requests r JOIN orders o ON o.reference=r.reference JOIN products p ON p.id=o.product_id WHERE lower(o.buyer_email) NOT LIKE '%@example.com' AND NOT EXISTS(SELECT 1 FROM refund_requests newer WHERE newer.reference=r.reference AND (newer.received_at>r.received_at OR (newer.received_at=r.received_at AND newer.rowid>r.rowid))) ORDER BY CASE WHEN r.status='processed' THEN 1 ELSE 0 END,r.received_at DESC LIMIT 100").all();
  const count=await env.DB.prepare("SELECT count(DISTINCT r.reference) AS n FROM refund_requests r JOIN orders o ON o.reference=r.reference WHERE r.status<>'processed' AND lower(o.buyer_email) NOT LIKE '%@example.com'").first();
  return {requests:results,open:Number(count?.n||0),provider_ready:liveRefundReady(env)};
};
export const onRequestGet=async({request,env})=>{
  if(!await getAdmin(request,env))return response({error:'forbidden'},403);
  try{return response(await list(env))}catch{return response({error:'Refund list unavailable'},503)}
};
export const onRequestPost=async({request,env})=>{
  if(!sameOrigin(request,env))return response({error:'invalid_origin'},403);
  const admin=await getAdmin(request,env);
  if(!admin)return response({error:'forbidden'},403);
  let body;try{body=await request.json()}catch{return response({error:'invalid_request'},400)}
  const ref=body?.reference;
  if(!validRefundOrderRef(ref)||!['record','sync','refund'].includes(body?.action))return response({error:'Invalid request'},400);
  try{
    const order=await refundOrder(env,ref);
    if(!order)return response({error:'Order not found'},404);
    if(body.action==='record'){
      if(!['paid','refunded'].includes(order.status))return response({error:'Only paid orders qualify'},409);
      const row=await recordRefundRequest(env,order,{source:'admin',reason:String(body.reason||'Customer requested refund')});
      return response({request:row});
    }
    if(!await refundCase(env,ref))return response({error:'Record the request first'},409);
    if(body.action==='sync')return response({request:await syncRefund(env,ref)});
    if(body.confirm!==true)return response({error:'Explicit confirmation required'},400);
    return response({request:await issueRefund(env,ref,body.amount_kobo,admin.email)});
  }catch(e){
    const safe={
      refund_outcome_unknown:'Paystack outcome uncertain. Do not submit again. Refresh status or check Paystack.',
      existing_refund:'A refund already exists. Refresh status; do not submit another.',
      existing_dispute:'A dispute exists. Resolve it in Paystack to avoid a duplicate refund.',
      refund_not_ready:'Refund is not ready. Refresh status or check Paystack.',
      refund_already_claimed:'Refund submission already started. Refresh status.',
      refund_order_mismatch:'Payment details do not match. Check the order.',
      refund_transaction_unverified:'Paystack could not verify the original payment.',
      refund_provider_unavailable:'Live refund service unavailable.'
    };
    return response({error:safe[e.message]||'Could not verify Paystack status. Check Paystack before retrying.'},409);
  }
};
