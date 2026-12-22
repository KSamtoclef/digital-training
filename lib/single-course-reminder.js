import {escapeHtml,paystack} from './academy.js';
import {DECEMBER_PROMO_END} from '../functions/api/checkout.js';

const origin='https://digital-training.pages.dev';
const kind='clef_course_checkout_once';
const catalog={
  'dtg-c1e3':{name:'SkillSpark',path:'/payment?offer=skillspark',id:'ai-digital-marketing-guide-2026'},
  'dtg-c1e4':{name:'Screen',path:'/screen/checkout/',id:'screen-youtube-18'}
};
const source=`FROM orders o JOIN checkout_recovery r ON r.reference=o.reference JOIN products p ON p.id=o.product_id`;
const same=(alias)=>`lower(${alias}.buyer_email)=lower(o.buyer_email) AND ${alias}.product_id=o.product_id AND substr(${alias}.reference,1,8)=substr(o.reference,1,8)`;
const eligible=`
  p.status='published' AND o.status IN ('pending','failed') AND o.provider='paystack'
  AND r.policy_version IN (4,5) AND r.reminder_opt_in=1 AND length(r.unsubscribe_token)=48
  AND datetime(o.created_at) BETWEEN datetime('now','-24 hours') AND datetime('now', ?)
  AND NOT EXISTS(SELECT 1 FROM email_recovery_optouts u WHERE u.email=lower(o.buyer_email))
  AND NOT EXISTS(SELECT 1 FROM orders x WHERE ${same('x')} AND
    (x.status IN ('paid','refunded','reversed') OR datetime(x.created_at)>datetime(o.created_at)
    OR (datetime(x.created_at)=datetime(o.created_at) AND x.reference>o.reference)))
  AND NOT EXISTS(SELECT 1 FROM email_outbox e JOIN orders x ON x.reference=e.related_reference
    WHERE ${same('x')} AND e.kind='${kind}' AND datetime(e.created_at)>=datetime('now','-24 hours'))
`;

export function reminderOffer(row,now){
  if(!/^dtg-c1e[34][0-9a-f]{26}$/.test(row.reference))return null;
  if(row.policy_version!==4&&row.policy_version!==5)return null;
  const offer=catalog[row.reference.slice(0,8)];
  if(row.product_id!==offer.id||row.policy_version===5&&now>=DECEMBER_PROMO_END)return null;
  const url=new URL(offer.path,origin);
  if(row.policy_version===5)url.searchParams.set('src','december-promo');
  return {name:offer.name,url:url.href};
}

export function checkoutHelpStart(env){
  const start=env.CLEF_CHECKOUT_HELP_FROM||'';
  return /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(start)&&Number.isFinite(Date.parse(start))?start:null;
}

export function courseReminderContent(offer,firstName,unsubscribe,{statusUrl}={}){
  const name=typeof firstName==='string'&&/^[\p{L}\p{M}][\p{L}\p{M}’' .-]{0,69}$/u.test(firstName.trim())?firstName.trim():'';
  const greeting=name?`Hi ${name},`:'Hi,';
  if(statusUrl){
    const intro=`We haven’t confirmed your ${offer.name} payment yet.`;
    const warning='If your bank debited you or a transfer is still processing, please don’t pay again. If checkout gave you trouble, reply and tell us where it stopped.';
    return {subject:'Need help with your Clef payment?',
      text:[greeting,intro,'Check your payment: '+statusUrl,warning,'Clef Digital Training','Unsubscribe: '+unsubscribe].join('\n\n'),
      html:`<p>${escapeHtml(greeting)}</p><p>${escapeHtml(intro)}</p><p><a href="${escapeHtml(statusUrl)}">Check my payment</a></p><p>${escapeHtml(warning)}</p><p>Clef Digital Training</p><p><a href="${escapeHtml(unsubscribe)}">Unsubscribe</a></p>`};
  }
  const intro=`Your checkout for ${offer.name} wasn’t completed. If you’d still like to join, you can continue here:`;
  const help='If payment gave you trouble, reply and we’ll help.';
  return {subject:'Need help finishing your checkout?',
    text:[greeting,intro+' '+offer.url,help,'Clef Digital Training','Unsubscribe: '+unsubscribe].join('\n\n'),
    html:`<p>${escapeHtml(greeting)}</p><p>${escapeHtml(intro)} <a href="${escapeHtml(offer.url)}">Continue checkout</a>.</p><p>${escapeHtml(help)}</p><p>Clef Digital Training</p><p><a href="${escapeHtml(unsubscribe)}">Unsubscribe</a></p>`};
}

export async function processSingleCourseReminders(env,{now=Date.now,request=fetch}={}){
  const report={sent:0,checked:0,failed:0};
  if(env.CLEF_SINGLE_REMINDER_ENABLED!=='true'||!env.RESEND_API_KEY||!env.EMAIL_FROM||!env.PAYSTACK_SECRET_KEY)return report;
  const mailbox=env.EMAIL_FROM.match(/<([^<>]+)>\s*$/)?.[1]??env.EMAIL_FROM;
  if(!/^[^\s@<>]+@[^\s@<>]+$/.test(mailbox))return report;
  const rollout=checkoutHelpStart(env);
  const delay=rollout?'-10 minutes':'-30 minutes';
  const newer=rollout?" AND o.created_at>=datetime(?)":"";
  const opened=now()<DECEMBER_PROMO_END?1:0;
  const tail=rollout?[rollout]:[];
  const {results=[]}=await env.DB.prepare(`SELECT o.reference,o.product_id,o.buyer_email,r.policy_version,r.unsubscribe_token ${source} WHERE ${eligible} AND (?=1 OR r.policy_version=4)${newer}
    ORDER BY datetime(o.reconcile_checked_at) DESC,datetime(o.created_at) DESC LIMIT 10`).bind(delay,opened,...tail).all();
  for(const row of results){
    report.checked++;
    const offer=reminderOffer(row,now());
    if(!offer||!/^[a-f0-9]{48}$/.test(row.unsubscribe_token))continue;
    const id=kind+':'+row.reference;
    let claimed=false;
    try{
      const {results:attempts=[]}=await env.DB.prepare(`SELECT reference,amount_kobo,currency FROM orders WHERE lower(buyer_email)=lower(?) AND product_id=?
        AND substr(reference,1,8)=? AND status IN ('pending','failed') AND datetime(created_at)>=datetime('now','-24 hours')
        ORDER BY datetime(created_at) DESC LIMIT 21`).bind(row.buyer_email,row.product_id,row.reference.slice(0,8)).all();
      if(attempts.length>=(rollout?21:6)||!attempts.some(x=>x.reference===row.reference))continue;
      let safe=true,firstName,unresolved=false;
      for(const attempt of attempts){
        const data=await paystack(env,'/transaction/verify/'+encodeURIComponent(attempt.reference),{signal:AbortSignal.timeout(5000)});
        if(!['abandoned','failed',...(rollout?['ongoing','pending','processing']:[])].includes(data.status)||data.reference!==attempt.reference||data.amount!==attempt.amount_kobo||
           data.currency!==attempt.currency||String(data.customer?.email||'').toLowerCase()!==row.buyer_email.toLowerCase()||
           data.domain!==(env.PAYSTACK_MODE==='test'?'test':'live')){safe=false;break}
        if(!['abandoned','failed'].includes(data.status))unresolved=true;
        if(attempt.reference===row.reference)firstName=data.customer?.first_name||(Array.isArray(data.metadata?.custom_fields)?data.metadata.custom_fields.find(f=>f?.variable_name==='first_name')?.value:null);
      }
      if(!safe||!reminderOffer(row,now()))continue;
      const claim=await env.DB.prepare(`INSERT OR IGNORE INTO email_outbox(id,kind,recipient,related_reference,status)
        SELECT ?,?,o.buyer_email,o.reference,'queued' ${source} WHERE o.reference=? AND ${eligible}${newer}`).bind(id,kind,row.reference,delay,...tail).run();
      claimed=!!claim.meta?.changes;
      if(!claimed)continue;
      if(!reminderOffer(row,now()))throw Error('offer_closed');
      const content=courseReminderContent(offer,firstName,origin+'/api/recovery-unsubscribe?token='+row.unsubscribe_token,{statusUrl:unresolved?origin+'/api/checkout-help?reference='+encodeURIComponent(row.reference):null});
      const reply=await request('https://api.resend.com/emails',{method:'POST',signal:AbortSignal.timeout(10000),headers:{
        authorization:'Bearer '+env.RESEND_API_KEY,'content-type':'application/json','Idempotency-Key':id
      },body:JSON.stringify({from:'Clef Digital Training <'+mailbox+'>',to:[row.buyer_email],reply_to:'clefdigitalacademy@gmail.com',...content})});
      if(!reply.ok)throw Error('provider_rejected');
      await env.DB.prepare("UPDATE email_outbox SET status='sent',delivered_at=datetime('now') WHERE id=?").bind(id).run();
      report.sent++;
    }catch{
      if(claimed)await env.DB.prepare("UPDATE email_outbox SET status='failed' WHERE id=? AND status='queued'").bind(id).run();
      report.failed++;
    }
  }
  return report;
}
