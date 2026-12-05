import {response,paystack,siteOrigin,escapeHtml,sha256,effectiveCoursePrice,COURSE_OFFER_END} from '../../../lib/academy.js';

// The price and deadline come from the same rule as checkout, not the old order amount.
export function reminderContent(product,link,now=Date.now()){
  const mentor=product.slug==='youtube-automation-mentorship',course=product.slug==='youtube-automation';
  const weekend=(course||mentor)&&now<COURSE_OFFER_END;
  const price='₦'+(effectiveCoursePrice(product,now)/100).toLocaleString('en-NG');
  const subject=weekend?`${mentor?'Start your YouTube mentorship':'Start your faceless YouTube journey'} for ${price}`:'Ready to continue your Digital Training enrollment?';
  const intro=mentor?'Your next step could be getting personal guidance on your YouTube channel.':'Every channel starts with a first video. You don’t need to show your face or have experience to start learning.';
  const value=mentor?'Get one-on-one guidance, practical feedback and help planning your channel.':'Learn how to find video ideas, create faceless content, grow your channel and qualify for monetization. Get lifetime course access after payment.';
  const offer=weekend?`This weekend: ${price} one-time payment. The offer ends Sunday, 6 December at 11:59 pm WAT.`:'Check the current price before completing payment.';
  const help='Had trouble paying? On Paystack, select bank transfer, OPay, USSD or card where available. For assistance, contact us on Telegram.';
  const footer='You requested this single reminder. If you already paid, do not pay again.';
  return {subject,text:`Hi there,\n\n${intro}\n\n${value}\n\n${offer}\n\nCheck and continue your enrollment: ${link}\n\n${help} https://t.me/clefdigital\n\n${footer}\nDigital Training`,html:`<div style="font-family:Arial,sans-serif;color:#17241c;line-height:1.6;max-width:520px;margin:auto;padding:20px"><p>Hi there,</p><h2 style="font-size:21px;line-height:1.35;color:#173b2b">${escapeHtml(intro)}</h2><p>${escapeHtml(value)}</p><p style="font-weight:bold;color:#173b2b">${escapeHtml(offer)}</p><p><a style="display:inline-block;background:#f3bd3b;color:#17241c;padding:12px 20px;border-radius:8px;font-weight:bold;text-decoration:none" href="${escapeHtml(link)}">Check &amp; continue enrollment</a></p><p>Had trouble paying? Select your preferred payment method on Paystack, or <a href="https://t.me/clefdigital">contact us on Telegram</a>.</p><p style="font-size:12px;color:#53665a">${escapeHtml(footer)}</p><p>Digital Training</p></div>`};
}

// Called by the scheduled recovery worker. No customer data is returned.
export const onRequestPost=async({request,env})=>{
  if(!env.RECOVERY_JOB_SECRET||!request.headers.get('authorization')||await sha256(request.headers.get('authorization'))!==await sha256('Bearer '+env.RECOVERY_JOB_SECRET))return response({error:'forbidden'},403);
  if(!env.RESEND_API_KEY||!env.EMAIL_FROM||env.RECOVERY_REMINDERS_ENABLED!=='true')return response({status:'sender_not_configured'},503);
  const {results=[]}=await env.DB.prepare(`SELECT o.reference,o.buyer_email,o.product_id,p.name,p.slug,p.price_kobo FROM orders o JOIN checkout_recovery r ON r.reference=o.reference JOIN products p ON p.id=o.product_id WHERE o.status='pending' AND r.reminder_opt_in=1 AND o.created_at<=datetime('now','-30 minutes') AND o.created_at>=datetime('now','-24 hours') AND NOT EXISTS(SELECT 1 FROM orders x WHERE x.buyer_email=o.buyer_email AND x.product_id=o.product_id AND (x.status='paid' OR x.created_at>o.created_at)) AND NOT EXISTS(SELECT 1 FROM email_outbox e JOIN orders x ON x.reference=e.related_reference WHERE e.kind='checkout_reminder' AND e.status IN ('queued','sent') AND x.buyer_email=o.buyer_email AND x.product_id=o.product_id AND e.created_at>=datetime('now','-2 days')) ORDER BY o.created_at LIMIT 10`).all();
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
        const r=await fetch('https://api.resend.com/emails',{method:'POST',signal:AbortSignal.timeout(10000),headers:{authorization:'Bearer '+env.RESEND_API_KEY,'content-type':'application/json','Idempotency-Key':id},body:JSON.stringify({from:env.EMAIL_FROM,to:[o.buyer_email],...reminderContent(o,link)})});
        if(!r.ok)throw Error('mail_failed');
        await env.DB.prepare("UPDATE email_outbox SET status='sent',delivered_at=datetime('now') WHERE id=?").bind(id).run();sent++;
      }catch{await env.DB.prepare("UPDATE email_outbox SET status='failed' WHERE id=?").bind(id).run()}
    }catch{}
  }
  return response({checked:results.length,sent});
};
