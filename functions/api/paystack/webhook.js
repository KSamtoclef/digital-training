import {handleRefundEvent} from '../../../lib/refunds.js';
import {response,verifyAndFulfill,dispatchPurchaseEmail} from '../../../lib/academy.js';

function constantTimeEqual(a,b) {
  if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;
  let diff=0;
  for(let i=0;i<a.length;i++)diff |= a.charCodeAt(i)^b.charCodeAt(i);
  return diff===0;
}
function hex(buffer) {return Array.from(new Uint8Array(buffer),v=>v.toString(16).padStart(2,'0')).join('')}
async function hmac(secret,bytes){
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),
    {name:'HMAC',hash:'SHA-512'},false,['sign']);
  return hex(await crypto.subtle.sign('HMAC',key,bytes));
}
async function verifyV2(header,raw,secret) {
  if(!secret || !secret.startsWith('whsec_') || !header)return false;
  const bits=header.split(',').map(p=>p.trim());
  const times=bits.filter(p=>p.startsWith('t='));
  const signatures=bits.filter(p=>p.startsWith('v1='));
  if(times.length!==1||!signatures.length||!/^t=[0-9]{9,12}$/.test(times[0]))return false;
  const timestamp=Number(times[0].slice(2));
  if(!Number.isFinite(timestamp)||Math.abs(Date.now()/1000-timestamp)>300)return false;
  const prefix=new TextEncoder().encode(String(timestamp)+'.');
  const payload=new Uint8Array(prefix.length+raw.byteLength);
  payload.set(prefix,0);payload.set(new Uint8Array(raw),prefix.length);
  const expected=await hmac(secret,payload);
  for(const entry of signatures){
    const match=/^v1=whk_[a-zA-Z0-9]+:([a-f0-9]{128})$/.exec(entry);
    if(match && constantTimeEqual(expected,match[1]))return true;
  }
  return false;
}
async function verifyLegacy(header,raw,key) {
  if(!key||typeof header!=='string'||!/^[a-f0-9]{128}$/.test(header))return false;
  return constantTimeEqual(await hmac(key,raw),header);
}
export const onRequestPost=async({request,env,waitUntil})=>{
  if(!env.DB || !env.PAYSTACK_SECRET_KEY) return response({error:'unavailable'},503);
  const raw=await request.arrayBuffer();
  if(raw.byteLength>200000)return response({error:'oversized'},413);
  const sig=request.headers.get('paystack-signature');
  const configured=Boolean(env.PAYSTACK_WEBHOOK_SECRET);
  let valid=false;
  if(sig){
    if(configured)valid=await verifyV2(sig,raw,env.PAYSTACK_WEBHOOK_SECRET);
    else valid=await verifyLegacy(request.headers.get('x-paystack-signature'),raw,env.PAYSTACK_SECRET_KEY);
  }else {
    // Paystack temporarily supports the deprecated header while a webhook
    // signing secret is not yet enabled for this account.
    valid=await verifyLegacy(request.headers.get('x-paystack-signature'),raw,env.PAYSTACK_SECRET_KEY);
  }
  if(!valid)return response({error:'invalid_signature'},401);
  let event;
  try{event=JSON.parse(new TextDecoder().decode(raw))}
  catch{return response({error:'invalid_json'},400)}
  if(['refund.pending','refund.processing','refund.processed','refund.failed','charge.dispute.create','charge.dispute.remind','charge.dispute.resolve'].includes(event?.event)){
    try{await handleRefundEvent(env,event);return response({ok:true})}
    catch{return response({error:'refund_sync_pending'},503)}
  }
  if(event?.event!=='charge.success')return response({ok:true,ignored:true});
  const ref=event?.data?.reference;
  if(typeof ref!=='string'||!/^(?:cda|dtg)-[a-f0-9]{30}$/.test(ref))return response({ok:true,ignored:true});
  // We do not acknowledge payment until the order is durably verified.
  // For temporary provider/database failures return 503 so Paystack can retry.
  try {
    const result=await verifyAndFulfill(env,ref);
    if(result.status==='paid') {
      waitUntil(dispatchPurchaseEmail(env,ref));
      return response({ok:true,status:'paid'});
    }
    if(result.status==='not_found'||result.status==='revoked') {
      return response({ok:true,ignored:true});
    }
    return response({ok:false,status:'verification_pending'},503);
  } catch {
    return response({ok:false,status:'verification_pending'},503);
  }
};
