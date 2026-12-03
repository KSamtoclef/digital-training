import {response,paystack,siteOrigin,escapeHtml,sha256} from '../../../lib/academy.js';

// Called by the scheduled recovery worker. No customer data is returned.
export const onRequestPost=async({request,env})=>{
  if(!env.RECOVERY_JOB_SECRET||!request.headers.get('authorization')||await sha256(request.headers.get('authorization'))!==await sha256('Bearer '+env.RECOVERY_JOB_SECRET))return response({error:'forbidden'},403);
  if(!env.RESEND_API_KEY||!env.EMAIL_FROM||env.RECOVERY_REMINDERS_ENABLED!=='true')return response({status:'sender_not_configured'},503);
  const {results=[]}=await env.DB.prepare(`SELECT o.reference,o.buyer_email,o.product_id,p.name FROM orders o JOIN checkout_recovery r ON r.reference=o.reference JOIN products p ON p.id=o.product_id WHERE o.status='pending' AND r.reminder_opt_in=1 AND o.created_at<=datetime('now','-30 minutes') AND o.created_at>=datetime('now','-24 hours') AND NOT EXISTS(SELECT 1 FROM orders x WHERE x.buyer_email=o.buyer_email AND x.product_id=o.product_id AND (x.status='paid' OR x.created_at>o.created_at)) AND NOT EXISTS(SELECT 1 FROM email_outbox e JOIN orders x ON x.reference=e.related_reference WHERE e.kind='checkout_reminder' AND e.status IN ('queued','sent') AND x.buyer_email=o.buyer_email AND x.product_id=o.product_id AND e.created_at>=datetime('now','-2 days')) ORDER BY o.created_at LIMIT 10`).all();
  let sent=0;
  for(const o of results){
    try{
      const {results:attempts=[]}=await env.DB.prepare("SELECT reference FROM orders WHERE buyer_email=? AND product_id=? AND status='pending' AND created_at>=datetime('now','-2 days')").bind(o.buyer_email,o.product_id).all();
      let eligible=true;
      for(const a of attempts){const d=await paystack(env,'/transaction/verify/'+encodeURIComponent(a.reference),{signal:AbortSignal.timeout(8000)});if(!['abandoned','failed','ongoing'].includes(d.status)){eligible=false;break}}
      if(!eligible)continue;
      const id='reminder:'+o.reference;
      const claim=await env.DB.prepare(`INSERT OR IGNORE INTO email_outbox(id,kind,recipient,related_reference,status) SELECT ?,'checkout_reminder',buyer_email,reference,'queued' FROM orders WHERE reference=? AND status='pending' AND NOT EXISTS(SELECT 1 FROM orders x WHERE x.buyer_email=orders.buyer_email AND x.product_id=orders.product_id AND x.status='paid')`).bind(id,o.reference).run();
      if(!claim.meta?.changes)continue;
      const link=siteOrigin(env)+'/#resume='+encodeURIComponent(o.reference);
      try{
        const r=await fetch('https://api.resend.com/emails',{method:'POST',signal:AbortSignal.timeout(10000),headers:{authorization:'Bearer '+env.RESEND_API_KEY,'content-type':'application/json','Idempotency-Key':id},body:JSON.stringify({from:env.EMAIL_FROM,to:[o.buyer_email],subject:'Need help completing your Digital Training enrollment?',text:`You asked for a reminder about ${o.name}. If you still want to enroll, check and continue here: ${link}. If you already paid, please do not pay again. Help: https://t.me/clefdigital. No further reminders for this order.`,html:`<p>You asked for a reminder about ${escapeHtml(o.name)}.</p><p><a href="${escapeHtml(link)}">Check and continue your payment</a></p><p>If you already paid, please do not pay again. <a href="https://t.me/clefdigital">Get help</a>. No further reminders for this order.</p>`})});
        if(!r.ok)throw Error('mail_failed');
        await env.DB.prepare("UPDATE email_outbox SET status='sent',delivered_at=datetime('now') WHERE id=?").bind(id).run();sent++;
      }catch{await env.DB.prepare("UPDATE email_outbox SET status='failed' WHERE id=?").bind(id).run()}
    }catch{}
  }
  return response({checked:results.length,sent});
};
