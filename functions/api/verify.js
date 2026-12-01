import {response,verifyAndFulfill,dispatchPurchaseEmail} from '../../lib/academy.js';

export const onRequestGet = async ({request,env,waitUntil}) => {
  if(!env.DB || !env.PAYSTACK_SECRET_KEY)return response({status:'unavailable'},503);
  const ref=new URL(request.url).searchParams.get('reference')||'';
  if(!/^(?:cda|dtg)-[a-f0-9]{30}$/.test(ref))return response({error:'invalid_reference'},400);
  try {
    const result=await verifyAndFulfill(env,ref);
    if(result.status==='paid')waitUntil(dispatchPurchaseEmail(env,ref));
    return response({status:result.status});
  }catch{
    return response({status:'verification_pending',message:'We could not confirm this payment yet. Contact support if you were charged.'},503);
  }
};
