import {effectiveCoursePrice,siteOrigin} from '../../../lib/academy.js';
const delays=[0,30,180,720,1440,2880];
const subjects=['Your requested course details','Ready to enroll?','What you will learn','Need help with payment?','Your Digital Training enrollment','Final enrollment follow-up'];
const copy=['Thanks for requesting information about our faceless YouTube course.','You can enroll whenever you are ready.','Learn channel setup, content planning and production in our step-by-step training.','If you need help completing payment, contact our Telegram support.','If you are still interested, review the course and current price.','This is our final scheduled follow-up. You can enroll whenever you are ready.'];
export async function processLeadFollowups(env){
 const product=await env.DB.prepare("SELECT slug,name,price_kobo FROM products WHERE slug='youtube-automation' AND status='published'").first();
 if(!product)return {sent:0};
 const {results=[]}=await env.DB.prepare("SELECT l.* FROM lead_followups l WHERE step<6 AND NOT EXISTS(SELECT 1 FROM email_recovery_optouts u WHERE u.email=l.email) AND NOT EXISTS(SELECT 1 FROM orders o WHERE lower(o.buyer_email)=l.email AND o.status IN ('paid','pending')) AND julianday('now')-julianday(l.created_at)>=CASE l.step WHEN 0 THEN 0 WHEN 1 THEN 30.0/1440 WHEN 2 THEN 180.0/1440 WHEN 3 THEN 0.5 WHEN 4 THEN 1 WHEN 5 THEN 2 END AND (last_sent_at IS NULL OR last_sent_at<=datetime('now','-30 minutes')) ORDER BY COALESCE(last_sent_at,created_at) LIMIT 20").all();
 let sent=0;
 for(const l of results){
  const id='lead-followup:'+l.token+':'+l.step;
  const price='₦'+(effectiveCoursePrice(product)/100).toLocaleString('en-NG');
  const unsubscribe=siteOrigin(env)+'/api/recovery-unsubscribe?token='+l.token;
  try{
   const claim=await env.DB.prepare("INSERT OR IGNORE INTO email_outbox(id,kind,recipient,status) SELECT ?,'lead_followup',email,'queued' FROM lead_followups WHERE email=? AND step=? AND NOT EXISTS(SELECT 1 FROM email_recovery_optouts WHERE email=lead_followups.email) AND NOT EXISTS(SELECT 1 FROM orders WHERE lower(buyer_email)=lead_followups.email AND status IN ('paid','pending'))").bind(id,l.email,l.step).run();
   if(!claim.meta?.changes){
     const existing=await env.DB.prepare("SELECT status,created_at FROM email_outbox WHERE id=?").bind(id).first();
     if(existing?.status==='sent'){await env.DB.prepare("UPDATE lead_followups SET step=step+1,last_sent_at=datetime('now') WHERE email=? AND step=?").bind(l.email,l.step).run();continue;}
     // Retry only recent uncertain/transient failures, within provider idempotency retention.
     const retry=await env.DB.prepare("UPDATE email_outbox SET status='queued' WHERE id=? AND status IN ('failed','queued') AND created_at>=datetime('now','-23 hours') AND (status='failed' OR created_at<=datetime('now','-10 minutes'))").bind(id).run();
     if(!retry.meta?.changes)continue;
   }
   const r=await fetch('https://api.resend.com/emails',{method:'POST',signal:AbortSignal.timeout(10000),headers:{authorization:'Bearer '+env.RESEND_API_KEY,'content-type':'application/json','Idempotency-Key':id},body:JSON.stringify({from:env.EMAIL_FROM,to:[l.email],subject:subjects[l.step],text:copy[l.step]+'\nCurrent price: '+price+'\nEnroll: '+siteOrigin(env)+'\nIf you already paid, do not pay again.\nSupport: https://t.me/clefdigital\nUnsubscribe: '+unsubscribe+'\nDigital Training'})});
   await env.DB.prepare("UPDATE email_outbox SET status=?,delivered_at=CASE WHEN ?='sent' THEN datetime('now') ELSE NULL END WHERE id=?").bind(r.ok?'sent':'failed',r.ok?'sent':'failed',id).run();
   await env.DB.prepare("UPDATE lead_followups SET step=CASE WHEN ? THEN step+1 ELSE step END,last_sent_at=datetime('now') WHERE email=? AND step=?").bind(r.ok?1:0,l.email,l.step).run();if(r.ok)sent++;
  }catch{await env.DB.prepare("UPDATE email_outbox SET status='failed' WHERE id=? AND status='queued'").bind(id).run();await env.DB.prepare("UPDATE lead_followups SET last_sent_at=datetime('now') WHERE email=?").bind(l.email).run();}
 }
 return {sent};
}
