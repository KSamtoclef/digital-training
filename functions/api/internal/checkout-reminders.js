import {processSingleCourseReminders} from '../../../lib/single-course-reminder.js';
import {reconcileRefunds} from '../../../lib/refunds.js';
import {response,paystack,siteOrigin,escapeHtml,sha256,effectiveCoursePrice,COURSE_OFFER_END,GUIDE_OFFER_END,GUIDE_REGULAR_PRICE_KOBO,DECEMBER_VIDEO_SLUG,DECEMBER_VIDEO_END,randomToken,dispatchPurchaseEmail,verifyAndFulfill} from '../../../lib/academy.js';
import {processLeadFollowups} from './lead-followups.js';
export const FINAL_START=COURSE_OFFER_END-5*3600e3;
const deadlineFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Africa/Lagos', weekday: 'long', day: 'numeric', month: 'long',
  hour: 'numeric', minute: '2-digit', hour12: true
});
const courseDeadline=deadlineFormatter.format(COURSE_OFFER_END - 60000);
const guideDeadline=deadlineFormatter.format(GUIDE_OFFER_END - 60000);
const base=`p.status='published' AND o.status='pending' AND r.reminder_opt_in=1 AND r.policy_version<4 AND NOT EXISTS(SELECT 1 FROM email_recovery_optouts u WHERE u.email=lower(o.buyer_email)) AND NOT EXISTS(SELECT 1 FROM orders x WHERE lower(x.buyer_email)=lower(o.buyer_email) AND x.product_id=o.product_id AND (x.status='paid' OR x.created_at>o.created_at OR (x.created_at=o.created_at AND x.reference>o.reference)))`;
const prior=kind=>`EXISTS(SELECT 1 FROM email_outbox e JOIN orders x ON x.reference=e.related_reference WHERE e.kind='${kind}' AND lower(x.buyer_email)=lower(o.buyer_email) AND x.product_id=o.product_id AND e.created_at>=datetime('now','-3 days'))`;
export const initialFilter=`${base} AND o.created_at>=datetime('now','-24 hours') AND NOT ${prior('checkout_reminder')}`;
export const finalFilter=`${base} AND r.policy_version=2 AND p.slug='youtube-automation' AND o.created_at>=datetime('now','-3 days') AND EXISTS(SELECT 1 FROM email_outbox e JOIN orders x ON x.reference=e.related_reference WHERE e.kind='checkout_reminder' AND e.status='sent' AND e.delivered_at<=datetime('now','-30 minutes') AND e.created_at>=datetime('now','-3 days') AND lower(x.buyer_email)=lower(o.buyer_email) AND x.product_id=o.product_id) AND NOT ${prior('checkout_final')}`;

const CLEF_START='2026-12-18 16:05:00';
const clefStages=['clef-initial','clef-later','clef-morning'];
const clefScope=`p.slug='ai-digital-marketing-guide' AND r.policy_version=3 AND o.created_at>= '${CLEF_START}'`;
const clefKinds={'clef-initial':'clef_guide_checkout_initial','clef-later':'clef_guide_checkout_later','clef-morning':'clef_guide_checkout_morning'};
const clefCopies={
  'clef-initial': ['Need help finishing checkout?', 'Hi, it’s Clef. If you still want the ₦2,000 AI Digital Marketing Guide, you can finish your checkout here.', 'Finish your checkout', 'Already paid? Please don’t pay again.'],
  'clef-later': ['What’s inside the guide', 'Hi, it’s Clef. The guide shows you how to use AI to create your first ebook and find people who want to buy it. The Smartphone Ebook Creation video course is included.', 'Get both for ₦2,000', ''],
  'clef-morning': ['Ready to get started?', 'Good morning, it’s Clef. If you’re ready to create your first digital product, you can get the guide and video course for ₦2,000.', 'Get the guide and video course for ₦2,000', '']
};
export function clefReminderContent(stage, unsubscribe){
  const [subject, message, cta, note]=clefCopies[stage];
  const payUrl='https://digital-training.pages.dev/payment';
  const signature='Clef from Clef Digital Training';
  const footer='You agreed to checkout reminders. Unsubscribe';
  return {subject, text:[message,cta+': '+payUrl,note,signature,footer+': '+unsubscribe].filter(Boolean).join('\n\n'),
    html:`<p>${escapeHtml(message)}</p><p><a href="${payUrl}">${escapeHtml(cta)}</a></p>${note?'<p>'+escapeHtml(note)+'</p>':''}<p>${signature}</p><p>You agreed to checkout reminders. <a href="${escapeHtml(unsubscribe)}">Unsubscribe</a></p>`};
}
const clefPrevious=(stage,at)=>`(SELECT MAX(COALESCE(e.delivered_at,e.created_at)) FROM email_outbox e WHERE e.related_reference=o.reference AND e.kind='${clefKinds[stage]}' AND e.status='sent' AND COALESCE(e.delivered_at,e.created_at) <= ${at})`;
export function clefReminderFilter(stage, now="datetime('now')"){
  const common=`${base} AND ${clefScope} AND o.created_at>=datetime(${now},'-2 days') AND NOT ${prior(clefKinds[stage])}`;
  const initial=clefPrevious('clef-initial',now);
  const later=clefPrevious('clef-later',now);
  // Lagos is UTC+1. 08:00 UTC is 09:00 on the next Lagos calendar day.
  const nextMorning=`datetime(date(${initial},'+1 hour','+1 day'),'08:00')`;
  if(stage==='clef-initial')return `${common} AND o.created_at<=datetime(${now},'-20 minutes') AND o.created_at>=datetime(${now},'-2 hours')`;
  if(stage==='clef-later')return `${common} AND ${now} BETWEEN datetime(${initial},'+5 hours') AND datetime(${initial},'+6 hours')`;
  return `${common} AND ${now} BETWEEN ${nextMorning} AND datetime(${nextMorning},'+2 hours') AND ${later}<=datetime(${now},'-2 hours')`;
}

export const recoveryFrom='FROM orders o JOIN checkout_recovery r ON r.reference=o.reference JOIN products p ON p.id=o.product_id';

// The price and deadline come from the same rule as checkout, not the old order amount.
export function reminderContent(product,link,now=Date.now(),unsubscribe='',final=false){
  const ebook=product.slug==='ai-digital-marketing-guide';
  const mentor=product.slug==='youtube-automation-mentorship',course=product.slug==='youtube-automation';
  const weekend=course&&now<COURSE_OFFER_END;
  const guideOffer=ebook&&now<GUIDE_OFFER_END;
  const price='₦'+(effectiveCoursePrice(product,now)/100).toLocaleString('en-NG');
  const video=product.slug===DECEMBER_VIDEO_SLUG;
  const subject=video?'Your AI Video Masterclass checkout is unfinished':ebook?'Your AI Digital Marketing Guide checkout is unfinished':final&&weekend?`Last call: ${price} offer ends tonight` : weekend?`Don't miss the ${price} ${mentor?'mentorship':'YouTube course'} offer`:'Your Digital Training enrollment is still unfinished';
  const intro=video?`Finish getting your AI Video Masterclass for ${price}.`:ebook?`Finish getting your AI Digital Marketing Guide for ${price}.`:weekend?`Don't miss your chance to ${mentor?'get personal YouTube guidance':'start learning YouTube automation'} for just ${price}.`:`Ready to ${mentor?'get personal YouTube guidance':'start your faceless YouTube journey'}?`;
  const value=video?'Learn AI video creation, build a portfolio and sell video services. Your PDF is delivered after payment.':ebook?'Learn how to create content, build digital products, and market them online. Your PDF access link is sent by email after payment.':mentor?'Get direct, one-on-one guidance and practical feedback on building your channel.':'Get our full step-by-step faceless YouTube course and learn the methods behind our own channels’ earnings. Work towards your first $1,000 with practical skills and lifetime access. Results vary.';
  const offer=video?(now<DECEMBER_VIDEO_END?'The December offer is ₦3,000 (85% off ₦20,000) through 31 December, 11:59 PM Lagos time.':'The December offer has ended. The masterclass is now ₦20,000.'):ebook?(guideOffer?`The ${price} offer is ${Math.round((1-effectiveCoursePrice(product,now)/GUIDE_REGULAR_PRICE_KOBO)*100)}% off the regular ₦${(GUIDE_REGULAR_PRICE_KOBO/100).toLocaleString('en-NG')} price and ends ${guideDeadline} WAT.`:`The promotional offer has ended. The guide is now ${price}.`):weekend?`Course offer ends ${courseDeadline} WAT. After that, the price returns to ₦${(effectiveCoursePrice(product,COURSE_OFFER_END)/100).toLocaleString('en-NG')}.`:'Check the current price before completing payment.';
  const help='Payment issue? Contact us on Telegram.';
  const footer=product.policy_version===1?'You requested this single reminder. If you already paid, do not pay again.':'If you already paid, do not pay again.';
  return {subject,text:`${intro}\n\n${value}\n\n${offer}\n\nComplete your enrollment: ${link}\n\n${help} https://t.me/clefdigital\n\n${footer}\nUnsubscribe: ${unsubscribe}\nDigital Training`,html:`<div style="font-family:Arial,sans-serif;color:#17241c;line-height:1.6;max-width:520px;margin:auto;padding:20px"><h2 style="font-size:21px;line-height:1.35;color:#173b2b">${escapeHtml(intro)}</h2><p>${escapeHtml(value)}</p><p style="font-weight:bold;color:#173b2b">${escapeHtml(offer)}</p><p><a style="display:inline-block;background:#f3bd3b;color:#17241c;padding:12px 20px;border-radius:8px;font-weight:bold;text-decoration:none" href="${escapeHtml(link)}">Complete your enrollment</a></p><p>Payment issue? <a href="https://t.me/clefdigital">Contact us on Telegram</a>.</p><p style="font-size:12px;color:#53665a">${escapeHtml(footer)} <a href="${escapeHtml(unsubscribe)}">Unsubscribe</a></p><p>Digital Training</p></div>`};
}

// Called by the scheduled recovery worker. No customer data is returned.
// Reconcile independently of browser callbacks, webhooks and marketing consent.
// Rotate through the oldest unchecked orders, so abandoned orders cannot starve newer ones.
export async function reconcilePendingPayments(env){
  const {results=[]}=await env.DB.prepare("SELECT reference FROM orders WHERE (status='pending' OR (status='failed' AND created_at>=datetime('now','-2 days'))) AND created_at<=datetime('now','-1 minute') ORDER BY COALESCE(reconcile_checked_at,'1970-01-01'),created_at LIMIT 40").all();
  let paid=0,errors=0;
  for(let i=0;i<results.length;i+=5){
    await Promise.all(results.slice(i,i+5).map(async ({reference})=>{
      try{
        const result=await verifyAndFulfill(env,reference);
        if(result.status==='paid'){
          paid++;
          await dispatchPurchaseEmail(env,reference);
        }
      }catch{errors++}
      finally{
        await env.DB.prepare("UPDATE orders SET reconcile_checked_at=datetime('now') WHERE reference=?").bind(reference).run();
      }
    }));
  }
  return {checked:results.length,paid,errors};
}

export const onRequestPost=async({request,env})=>{
  if(!env.RECOVERY_JOB_SECRET||!request.headers.get('authorization')||await sha256(request.headers.get('authorization'))!==await sha256('Bearer '+env.RECOVERY_JOB_SECRET))return response({error:'forbidden'},403);
  const reconciliation=env.PAYSTACK_SECRET_KEY?await reconcilePendingPayments(env):{checked:0,paid:0,errors:0};
  let refunds={checked:0};try{refunds=await reconcileRefunds(env)}catch{refunds={error:true}}
  // Retry purchase access emails separately from promotional consent and offer deadlines.
  if(env.RESEND_API_KEY&&env.EMAIL_FROM){
    const {results=[]}=await env.DB.prepare("SELECT e.related_reference FROM email_outbox e JOIN orders o ON o.reference=e.related_reference WHERE e.kind='purchase_access' AND e.status IN ('queued','failed') AND o.status='paid' ORDER BY e.created_at LIMIT 25").all();
    await Promise.allSettled(results.map(x=>dispatchPurchaseEmail(env,x.related_reference)));
  }
  let single={sent:0};try{single=await processSingleCourseReminders(env)}catch{single={sent:0,error:true}}
  if(!env.RESEND_API_KEY||!env.EMAIL_FROM||env.RECOVERY_REMINDERS_ENABLED!=='true'){
    if(env.CLEF_SINGLE_REMINDER_ENABLED==='true'&&env.RESEND_API_KEY&&env.EMAIL_FROM)return response({single,reconciliation,refunds});
    return response({status:'sender_not_configured'},503);
  }
  let leads={sent:0};try{leads=await processLeadFollowups(env)}catch{leads={sent:0,error:true}}
  let sent=0,checked=0,failed=0;
  for(const stage of ['final','initial','3h','12h','24h','48h',...clefStages]){
    const clef=clefStages.includes(stage);
    if(clef&&Date.now()>=GUIDE_OFFER_END)continue;
    const final=stage==='final';
    if(final&&(Date.now()<FINAL_START||Date.now()>=COURSE_OFFER_END))continue;
    const extra=!final&&stage!=='initial';
    const kind=clef?clefKinds[stage]:final?'checkout_final':extra?'checkout_followup_'+stage:'checkout_reminder';
    const hours={'3h':3,'12h':12,'24h':24,'48h':48}[stage];
    const previous={'3h':'checkout_reminder','12h':'checkout_followup_3h','24h':'checkout_followup_12h','48h':'checkout_followup_24h'}[stage];
    const legacyFilter=final?finalFilter:extra?`${base} AND r.policy_version=3 AND o.created_at>=datetime('now','-3 days') AND o.created_at<=datetime('now','-${hours} hours') AND NOT ${prior(kind)} AND EXISTS(SELECT 1 FROM email_outbox e JOIN orders x ON x.reference=e.related_reference WHERE e.kind='${previous}' AND e.status='sent' AND e.delivered_at<=datetime('now','-2 hours') AND lower(x.buyer_email)=lower(o.buyer_email) AND x.product_id=o.product_id AND e.created_at>=datetime('now','-3 days'))`:initialFilter;
    const filter=clef?clefReminderFilter(stage):`(${legacyFilter}) AND NOT (${clefScope})`;
    const minAge=clef?20:30;
    const {results=[]}=await env.DB.prepare(`SELECT o.reference,o.buyer_email,o.product_id,p.name,p.slug,p.price_kobo,r.policy_version,r.unsubscribe_token ${recoveryFrom} WHERE ${filter} AND o.created_at<=datetime('now','-${minAge} minutes') ORDER BY o.created_at LIMIT 25`).all();
    checked+=results.length;
    for(const o of results){
    try{
      const {results:attempts=[]}=await env.DB.prepare("SELECT reference FROM orders WHERE lower(buyer_email)=lower(?) AND product_id=? AND status='pending'").bind(o.buyer_email,o.product_id).all();
      let eligible=attempts.some(a=>a.reference===o.reference);
      for(const a of attempts){const d=await paystack(env,'/transaction/verify/'+encodeURIComponent(a.reference),{signal:AbortSignal.timeout(8000)});if(!['abandoned','failed'].includes(d.status)){eligible=false;break}}
      if(!eligible)continue;
      if(clef&&(Date.now()>=GUIDE_OFFER_END||effectiveCoursePrice(o,Date.now())!==200000))continue;
      if(final&&Date.now()>=COURSE_OFFER_END)continue;
      const id=clef?kind+':'+o.reference:final?'final:'+await sha256(o.buyer_email.toLowerCase()+':'+o.product_id+':'+COURSE_OFFER_END):extra?'followup:'+stage+':'+o.reference:'reminder:'+o.reference;
      await env.DB.prepare('UPDATE checkout_recovery SET unsubscribe_token=? WHERE reference=? AND unsubscribe_token IS NULL').bind(randomToken(24),o.reference).run();
      const token=await env.DB.prepare('SELECT unsubscribe_token FROM checkout_recovery WHERE reference=?').bind(o.reference).first();
      const unsubscribe=siteOrigin(env)+'/api/recovery-unsubscribe?token='+token.unsubscribe_token;
      const claim=await env.DB.prepare(`INSERT OR IGNORE INTO email_outbox(id,kind,recipient,related_reference,status) SELECT ?,?,o.buyer_email,o.reference,'queued' ${recoveryFrom} WHERE o.reference=? AND ${filter}`).bind(id,kind,o.reference).run();
      if(!claim.meta?.changes)continue;
      const link=siteOrigin(env)+'/#resume='+encodeURIComponent(o.reference);
      try{
        if(final&&Date.now()>=COURSE_OFFER_END||clef&&Date.now()>=GUIDE_OFFER_END)throw Error('offer_expired');
        const mailbox=env.EMAIL_FROM.match(/<([^<>]+)>\s*$/)?.[1]??env.EMAIL_FROM;
        if(clef&&!/^[^\s@<>]+@[^\s@<>]+$/.test(mailbox))throw Error('invalid_sender');
        const content=clef?clefReminderContent(stage,unsubscribe):reminderContent(o,link,Date.now(),unsubscribe,final);
        const r=await fetch('https://api.resend.com/emails',{method:'POST',signal:AbortSignal.timeout(10000),headers:{authorization:'Bearer '+env.RESEND_API_KEY,'content-type':'application/json','Idempotency-Key':id},body:JSON.stringify({from:clef?'Clef from Clef Digital Training <'+mailbox+'>':env.EMAIL_FROM,to:[o.buyer_email],...content,...(o.slug==='ai-digital-marketing-guide'?{reply_to:'clefdigitalacademy@gmail.com'}:{})})});
        if(!r.ok)throw Error('mail_failed');
        await env.DB.prepare("UPDATE email_outbox SET status='sent',delivered_at=datetime('now') WHERE id=?").bind(id).run();sent++;
      }catch{failed++;await env.DB.prepare("UPDATE email_outbox SET status='failed' WHERE id=?").bind(id).run()}
    }catch{}
  }
  }
  return response({checked,sent,failed,reconciliation,leads,refunds,single});
};
