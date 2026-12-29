import {response,sameOrigin,emailAddress} from '../../lib/academy.js';
import {refundOrder,recordRefundRequest,validRefundOrderRef} from '../../lib/refunds.js';
// This endpoint only records a request. It never initiates a refund.
export const onRequestPost=async({request,env})=>{
  if(!sameOrigin(request,env))return response({error:'Invalid origin'},403);
  let body;try{const text=await request.text();if(text.length>4096)return response({error:'Request too large'},413);body=JSON.parse(text)}catch{return response({error:'Invalid request'},400)}
  const email=emailAddress(body?.email),ref=String(body?.reference||'').trim().toLowerCase();
  if(!email||!validRefundOrderRef(ref))return response({error:'Enter your purchase email and Paystack reference'},400);
  try{
    const order=await refundOrder(env,ref);
    if(!order||emailAddress(order.buyer_email)!==email||!['paid','refunded'].includes(order.status))return response({error:'No matching paid order. Check your receipt or email support.'},404);
    await recordRefundRequest(env,order,{source:'website',reason:String(body.reason||'Customer requested refund').trim().slice(0,300)});
    return response({ok:true,message:'Refund request received. Our support team will review it.'});
  }catch{return response({error:'Unable to record request. Please email admin@clefdigitaltraining.com.'},503)}
};
