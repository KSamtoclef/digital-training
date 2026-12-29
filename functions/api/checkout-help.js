import {paystack} from '../../lib/academy.js';

const headers={
 'content-type':'text/html; charset=utf-8','cache-control':'no-store','x-robots-tag':'noindex, nofollow',
 'referrer-policy':'no-referrer','x-content-type-options':'nosniff',
 'content-security-policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
};
const support='admin@clefdigitaltraining.com';
const page=(message,status=200)=>new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Check your payment | Clef Digital Training</title><style>body{font:1rem/1.6 system-ui;color:#201923;background:#fff9f1;margin:0;padding:24px}main{max-width:520px;margin:10vh auto;padding:24px;border:1px solid #ddcfc5;border-radius:16px;background:white}a{color:#702341}</style><main><h1>Check your payment</h1><p>${message}</p><p>If your bank debited you, don’t pay again. Reply to your email or <a href="mailto:${support}">contact Clef Digital Training</a> with your payment reference.</p></main></html>`,{status,headers});
const unknown='We can’t confirm this payment right now.';
export const onRequestGet=async({request,env})=>{
 const reference=new URL(request.url).searchParams.get('reference')||'';
 if(!/^dtg-c1e[34][0-9a-f]{26}$/.test(reference))return page(unknown,404);
 if(!env.DB||!env.PAYSTACK_SECRET_KEY)return page(unknown,503);
 try{
  const o=await env.DB.prepare("SELECT status,buyer_email,amount_kobo,currency FROM orders WHERE reference=? AND provider='paystack'").bind(reference).first();
  if(!o)return page(unknown,404);
  if(o.status==='refunded'||o.status==='reversed')return page('This payment was reversed or refunded. Contact us if you need help.');
  const data=await paystack(env,'/transaction/verify/'+encodeURIComponent(reference),{signal:AbortSignal.timeout(5000)});
  if(data.reference!==reference||data.amount!==o.amount_kobo||data.currency!==o.currency||
     data.domain!==(env.PAYSTACK_MODE==='test'?'test':'live')||
     String(data.customer?.email||'').toLowerCase()!==o.buyer_email.toLowerCase())return page(unknown,503);
  if(data.status==='success')return page('Paystack confirmed your payment. Check your email for course access. Do not make another payment.');
  if(['ongoing','pending','processing'].includes(data.status))return page('Your payment has not been confirmed yet. It may still be in progress. Refresh this page to check again.');
  if(['abandoned','failed'].includes(data.status))return page('Paystack has not confirmed this attempt. If you had trouble checking out, reply to the email so we can help.');
  return page(unknown);
 }catch{return page(unknown,503);}
};
