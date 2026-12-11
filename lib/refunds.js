import {paystack,emailAddress} from './academy.js';

export const validRefundOrderRef=ref=>typeof ref==='string'&&/^(?:dtg|cda)-[a-f0-9]{30}$/.test(ref);
export const liveRefundReady=env=>Boolean(env.DB&&env.PAYSTACK_MODE==='live'&&env.LIVE_PAYMENTS_APPROVED==='true'&&String(env.PAYSTACK_SECRET_KEY||'').startsWith('sk_live_'));
const timeout=()=>({signal:AbortSignal.timeout(10000)});
export async function refundOrder(env,ref){
  if(!validRefundOrderRef(ref))return null;
  return env.DB.prepare("SELECT o.reference,o.buyer_email,o.amount_kobo,o.currency,o.status,o.provider_transaction_id,o.paid_at,p.name,p.type FROM orders o JOIN products p ON p.id=o.product_id WHERE o.reference=?").bind(ref).first();
}
export async function refundCase(env,ref){
  return env.DB.prepare("SELECT * FROM refund_requests WHERE reference=?").bind(ref).first();
}
export function targetBusinessDay(utc){
  const d=new Date(utc); if(!Number.isFinite(d.getTime()))throw Error('invalid_date');
  // Weekday target (public holidays can be adjusted by support).
  const local=new Date(d.getTime()+3600000); let n=0;
  while(n<5){local.setUTCDate(local.getUTCDate()+1);if(local.getUTCDay()!==0&&local.getUTCDay()!==6)n++}
  return local.toISOString().slice(0,10);
}
export async function recordRefundRequest(env,order,{source='admin',reason='',receivedAt=new Date().toISOString(),dueAt=null}={}){
  if(!order||!['paid','refunded'].includes(order.status))throw Error('order_not_paid');
  const stamp=new Date(receivedAt).toISOString().slice(0,19).replace('T',' ');
  const due=dueAt||targetBusinessDay(receivedAt);
  await env.DB.prepare("INSERT INTO refund_requests(reference,source,reason,received_at,due_at,status,refund_reference) VALUES(?,?,?,?,?,?,?) ON CONFLICT(reference) DO NOTHING").bind(order.reference,source,String(reason).slice(0,300),stamp,due,order.status==='refunded'?'processed':'requested','dt-refund-'+order.reference).run();
  return refundCase(env,order.reference);
}
const idOf=x=>String(typeof x==='object'&&x!==null?x.id??'':x??'');
const positiveId=x=>/^[0-9]+$/.test(String(x||''))&&Number(x)>0;
export function classifyRefunds(order,rows){
  if(!Array.isArray(rows)||rows.length>=100)throw Error('refund_list_unverified');
  if(!rows.length)return null;
  const seen=new Set();let completed=0;
  for(const r of rows){
    if(!r||!positiveId(r.id)||idOf(r.transaction)!==String(order.provider_transaction_id)||r.domain!=='live'||r.currency!==order.currency||!Number.isSafeInteger(Number(r.amount))||Number(r.amount)<=0||seen.has(String(r.id)))throw Error('refund_record_mismatch');
    seen.add(String(r.id));
    if(r.status==='processed')completed+=Number(r.amount);
  }
  if(completed===Number(order.amount_kobo))return {status:'processed',id:rows.length===1?String(rows[0].id):null};
  if(rows.length!==1||Number(rows[0].amount)!==Number(order.amount_kobo))return {status:'review_required',id:null};
  const r=rows[0];
  return {status:['pending','processing','needs-attention','failed'].includes(r.status)?r.status:'review_required',id:String(r.id)};
}
async function applyRefunds(env,order,rows){
  const next=classifyRefunds(order,rows);
  if(!next)return null;
  if(next.status==='processed'){
    await env.DB.batch([
      env.DB.prepare("UPDATE refund_requests SET status='processed',provider_refund_id=COALESCE(?,provider_refund_id),provider_checked_at=datetime('now'),updated_at=datetime('now') WHERE reference=?").bind(next.id,order.reference),
      env.DB.prepare("UPDATE orders SET status='refunded' WHERE reference=? AND status='paid'").bind(order.reference)
    ]);
  }else{
    await env.DB.prepare("UPDATE refund_requests SET status=?,provider_refund_id=COALESCE(?,provider_refund_id),provider_checked_at=datetime('now'),updated_at=datetime('now') WHERE reference=? AND status<>'processed'").bind(next.status,next.id,order.reference).run();
  }
  return next;
}
async function listRefunds(env,order){
  if(!liveRefundReady(env)||!positiveId(order.provider_transaction_id))throw Error('refund_provider_unavailable');
  const rows=await paystack(env,'/refund?transaction='+encodeURIComponent(order.provider_transaction_id)+'&perPage=100',timeout());
  classifyRefunds(order,rows);
  return rows;
}
async function checkDisputes(env,order){
  const rows=await paystack(env,'/dispute?transaction='+encodeURIComponent(order.provider_transaction_id)+'&perPage=100',timeout());
  if(!Array.isArray(rows)||rows.length>=100)throw Error('dispute_list_unverified');
  if(rows.some(r=>idOf(r.transaction)!==String(order.provider_transaction_id)&&r.transaction_reference!==order.reference&&r.merchant_transaction_reference!==order.reference))throw Error('dispute_record_mismatch');
  // Even resolved disputes require manual review, to avoid double-crediting a chargeback.
  const status=rows.length?'Paystack dispute — review in Paystack':null;
  if(status)await env.DB.prepare("UPDATE refund_requests SET dispute_status=?,updated_at=datetime('now') WHERE reference=?").bind(status,order.reference).run();
  return Boolean(status);
}
export async function syncRefund(env,ref){
  const order=await refundOrder(env,ref);
  if(!order||!['paid','refunded'].includes(order.status))return null;
  const existing=await refundCase(env,ref);
  if(!existing)return null;
  const rows=await listRefunds(env,order);
  await applyRefunds(env,order,rows);
  await env.DB.prepare("UPDATE refund_requests SET provider_checked_at=datetime('now') WHERE reference=?").bind(ref).run();
  await checkDisputes(env,order);
  return refundCase(env,ref);
}
export async function issueRefund(env,ref,expectedAmount,adminEmail){
  if(!liveRefundReady(env))throw Error('refund_provider_unavailable');
  const order=await refundOrder(env,ref);
  if(!order||order.status!=='paid'||order.currency!=='NGN'||!positiveId(order.provider_transaction_id)||!Number.isSafeInteger(expectedAmount)||expectedAmount!==Number(order.amount_kobo)||expectedAmount<=0)throw Error('refund_order_mismatch');
  const current=await refundCase(env,ref);
  if(!current||current.status!=='requested'||current.dispute_status)throw Error('refund_not_ready');
  const transaction=await paystack(env,'/transaction/verify/'+encodeURIComponent(ref),timeout());
  if(transaction?.status!=='success'||transaction.reference!==ref||String(transaction.id)!==String(order.provider_transaction_id)||transaction.currency!==order.currency||Number(transaction.amount)!==expectedAmount||transaction.domain!=='live'||emailAddress(transaction.customer?.email)!==emailAddress(order.buyer_email))throw Error('refund_transaction_unverified');
  const rows=await listRefunds(env,order);
  if(rows.length){await applyRefunds(env,order,rows);throw Error('existing_refund')}
  if(await checkDisputes(env,order))throw Error('existing_dispute');
  const stable='dt-refund-'+ref;
  const claim=await env.DB.prepare("UPDATE refund_requests SET status='submitting',refund_reference=?,initiated_by=?,initiated_at=datetime('now'),updated_at=datetime('now') WHERE reference=? AND status='requested' AND dispute_status IS NULL AND EXISTS(SELECT 1 FROM orders WHERE reference=? AND status='paid' AND amount_kobo=?)").bind(stable,adminEmail,ref,ref,expectedAmount).run();
  if(!claim.meta?.changes)throw Error('refund_already_claimed');
  try{
    const result=await paystack(env,'/refund',{method:'POST',signal:AbortSignal.timeout(15000),body:JSON.stringify({transaction:ref,amount:expectedAmount,currency:order.currency,merchant_note:'Full refund requested by customer; internal case '+stable})});
    await applyRefunds(env,order,[result]);
    return refundCase(env,ref);
  }catch{
    // A timeout may mean Paystack accepted the refund. Never retry blindly.
    await env.DB.prepare("UPDATE refund_requests SET status='unknown',updated_at=datetime('now') WHERE reference=? AND status='submitting'").bind(ref).run();
    throw Error('refund_outcome_unknown');
  }
}
export async function handleRefundEvent(env,event){
  if(!liveRefundReady(env))return;
  const d=event?.data||{};
  let ref=d.transaction_reference||d.merchant_transaction_reference||d.transaction?.reference;
  if(!validRefundOrderRef(ref)){
    const tx=idOf(d.transaction);
    if(!positiveId(tx))return;
    ref=(await env.DB.prepare("SELECT reference FROM orders WHERE provider_transaction_id=? LIMIT 1").bind(tx).first())?.reference;
  }
  const order=await refundOrder(env,ref);
  if(!order||!['paid','refunded'].includes(order.status))return;
  await recordRefundRequest(env,order,{source:'paystack',reason:'Paystack notification'});
  if(event.event.startsWith('charge.dispute.')){
    await env.DB.prepare("UPDATE refund_requests SET dispute_status=?,updated_at=datetime('now') WHERE reference=?").bind('Paystack dispute — review in Paystack',ref).run();
  }
  await syncRefund(env,ref);
}
export async function reconcileRefunds(env){
  if(!liveRefundReady(env))return {checked:0};
  const {results=[]}=await env.DB.prepare("SELECT reference FROM refund_requests WHERE status IN ('submitting','unknown','pending','processing','needs-attention') ORDER BY COALESCE(provider_checked_at,'1970-01-01') LIMIT 3").all();
  let errors=0;
  for(const r of results){try{await syncRefund(env,r.reference)}catch{errors++}}
  return {checked:results.length,errors};
}
