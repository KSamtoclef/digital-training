import {response} from '../../../lib/academy.js';
import {getAdmin} from '../../../lib/admin-auth.js';
import {customAdminDates} from '../../../lib/admin-dates.js';

// Paid orders are filtered by payment date; other orders by checkout creation date.
export const onRequestGet=async({request,env})=>{
  if(!(await getAdmin(request,env)))return response({error:'forbidden'},403);
  if(!env.DB)return response({error:'admin_unavailable'},503);
  const p=new URL(request.url).searchParams;
  const range=p.get('range')||'today',status=p.get('status')||'all',reminder=p.get('reminder')||'all';
  if(!['today','yesterday','7d','all','custom'].includes(range)||!['all','paid','pending','failed','refunded'].includes(status))return response({error:'invalid_filter'},400);
  const custom=range==='custom'?customAdminDates(p):null;
  if(range==='custom'&&!custom)return response({error:'invalid_filter'},400);
  const product=(p.get('product')||'').trim(),source=(p.get('source')||'').trim(),search=(p.get('q')||'').trim().slice(0,254);
  if(product&&!/^[a-z0-9-]{3,80}$/.test(product))return response({error:'invalid_product'},400);
  const isSummary=p.get('summary')==='1';
  if(isSummary&&(!product||search||status!=='all'||reminder!=='all'))return response({error:'invalid_filter'},400);
  const page=Math.max(1,Math.min(100000,Math.trunc(Number(p.get('page'))||1))),limit=25;
  const date=(n)=>new Date(Date.now()+3600000-n*86400000).toISOString().slice(0,10);
  const start=(n)=>new Date(Date.parse(date(n)+'T00:00:00+01:00')).toISOString().slice(0,19).replace('T',' ');
  const activity="CASE WHEN o.status='paid' THEN COALESCE(o.paid_at,o.created_at) ELSE o.created_at END";
  const conditions=["lower(o.buyer_email) NOT LIKE '%@example.com'"],args=[]; // test orders excluded
  let from,to;
  const reminderState="CASE WHEN COALESCE(e.status,'')='sent' OR related.id IS NOT NULL THEN 'sent' WHEN e.status IS NOT NULL THEN e.status WHEN o.status NOT IN ('pending','failed') THEN 'none' WHEN COALESCE(r.reminder_opt_in,0)=0 THEN 'not_requested' WHEN o.created_at<datetime('now','-24 hours') THEN 'expired' ELSE 'waiting' END";
  if(!['all','sent','queued','failed','waiting','not_requested','expired'].includes(reminder))return response({error:'invalid_filter'},400);
  if(reminder!=='all'){conditions.push(`(${reminderState})=?`);args.push(reminder)}
  if(range!=='all'){
    from=custom?.start??(range==='today'?start(0):range==='yesterday'?start(1):start(6));
    to=custom?.end??(range==='yesterday'?start(0):start(-1));
    conditions.push(`(${activity})>=? AND (${activity})<?`);args.push(from,to);
  }
  if(status==='pending')conditions.push("o.status='pending' AND COALESCE(pc.provider_status,'')<>'failed'");
  else if(status==='failed')conditions.push("(o.status='failed' OR (o.status='pending' AND pc.provider_status='failed'))");
  else if(status!=='all'){conditions.push('o.status=?');args.push(status)}
  if(product){conditions.push('p.slug=?');args.push(product)}
if(source&&!['digital-clef','december-promo','google-ads','x-ads','openai-ads','digital-training','voice-for-nigeria'].includes(source))return response({error:'invalid_filter'},400);
if(source==='december-promo')conditions.push("pos.source IN ('promo-skillspark','promo-screen')");
else if(source==='digital-clef')conditions.push("(os.source='digital-clef' OR (os.source IS NULL AND p.slug='ai-digital-marketing-guide' AND o.amount_kobo=350000))");
else if(source){conditions.push('os.source=?');args.push(source)}
  if(product==='debbie-digital-15-courses')conditions.push("o.provider='paystack'");
  if(search){conditions.push("(instr(lower(o.buyer_email),lower(?))>0 OR instr(lower(o.reference),lower(?))>0 OR instr(lower(p.name),lower(?))>0)");args.push(search,search,search)}
  // One row per buyer checkout: once the same buyer has a verified paid order for
  // the same product and amount (whenever it was paid), their earlier pending/
  // abandoned/failed attempts disappear and only Paid remains. Repeated pending
  // (or failed) retries by the same buyer collapse to the latest attempt.
  // Paid/refunded rows are never hidden, so paid count and revenue are unchanged.
  // Applied in SQL before COUNT/LIMIT, so total and pagination are deduped too.
  conditions.push(`NOT (o.status IN ('pending','failed') AND EXISTS (
    SELECT 1 FROM orders paid
    WHERE paid.status='paid'
      AND lower(paid.buyer_email)=lower(o.buyer_email)
      AND paid.product_id=o.product_id
      AND paid.amount_kobo=o.amount_kobo
  ))`);
  // Collapse retries within the viewed date window (all-time = any time), so a
  // retry today does not erase yesterday's row from yesterday's list. Skipped
  // under a reminder filter, where the older row may be the one emailed.
  if(reminder==='all'){
    const newerWindow=range==='all'?'':' AND newer.created_at>=? AND newer.created_at<?';
    conditions.push(`NOT (o.status IN ('pending','failed') AND EXISTS (
      SELECT 1 FROM orders newer
      WHERE newer.status=o.status
        AND lower(newer.buyer_email)=lower(o.buyer_email)
        AND newer.product_id=o.product_id
        AND newer.amount_kobo=o.amount_kobo
        AND (newer.created_at>o.created_at
          OR (newer.created_at=o.created_at AND newer.reference>o.reference))${newerWindow}
    ))`);
    if(range!=='all')args.push(from,to);
  }
  const where=conditions.length?' WHERE '+conditions.join(' AND '):'';
  // The sender deduplicates checkout retries by customer, product and checkout type for 24 hours.
  // Report an accepted send on a matching retry, without counting it as a new email.
  const join=` FROM orders o JOIN products p ON p.id=o.product_id
    LEFT JOIN checkout_recovery r ON r.reference=o.reference
    LEFT JOIN email_outbox e ON e.id=(SELECT direct.id FROM email_outbox direct
      WHERE direct.id IN ('clef_course_checkout_once:'||o.reference,'reminder:'||o.reference)
      AND direct.kind IN ('clef_course_checkout_once','checkout_reminder')
      AND direct.related_reference=o.reference AND lower(direct.recipient)=lower(o.buyer_email)
      ORDER BY (direct.status='sent') DESC,(direct.kind='clef_course_checkout_once') DESC LIMIT 1)
    LEFT JOIN email_outbox related ON o.status IN ('pending','failed') AND COALESCE(e.status,'')<>'sent'
      AND related.id=(SELECT mail.id FROM email_outbox mail JOIN orders x ON x.reference=mail.related_reference
        WHERE mail.kind='clef_course_checkout_once' AND mail.status='sent' AND x.reference<>o.reference
        AND lower(x.buyer_email)=lower(o.buyer_email) AND lower(mail.recipient)=lower(o.buyer_email)
        AND x.product_id=o.product_id AND substr(x.reference,1,8)=substr(o.reference,1,8)
        AND substr(o.reference,1,8) IN ('dtg-c1e3','dtg-c1e4')
        AND x.created_at BETWEEN datetime(o.created_at,'-24 hours') AND datetime(o.created_at,'+24 hours')
        AND mail.delivered_at BETWEEN datetime(o.created_at,'-24 hours') AND datetime(o.created_at,'+24 hours')
        ORDER BY mail.delivered_at DESC,mail.id DESC LIMIT 1)
    LEFT JOIN payment_provider_checks pc ON pc.reference=o.reference LEFT JOIN order_sources os ON os.reference=o.reference LEFT JOIN promo_order_sources pos ON pos.reference=o.reference`;
  try{
    if(isSummary){
      const found=await env.DB.prepare("SELECT status FROM products WHERE slug=?").bind(product).first();
      const debbie=product==='debbie-digital-15-courses';
      if(!found&&!debbie)return response({available:false});
      const totals=await env.DB.prepare("SELECT COUNT(*) AS orders,COALESCE(SUM(o.status=\x27paid\x27),0) AS paid,COALESCE(SUM(o.status=\x27pending\x27 AND COALESCE(pc.provider_status,\x27\x27)<>\x27failed\x27),0) AS pending,COALESCE(SUM(o.status=\x27failed\x27 OR (o.status=\x27pending\x27 AND pc.provider_status=\x27failed\x27)),0) AS failed,COALESCE(SUM(o.status=\x27refunded\x27),0) AS refunded,COALESCE(SUM(CASE WHEN o.status=\x27paid\x27 THEN o.amount_kobo ELSE 0 END),0) AS revenue_kobo FROM orders o JOIN products p ON p.id=o.product_id LEFT JOIN payment_provider_checks pc ON pc.reference=o.reference"+where).bind(...args).first();
      // Traffic belongs to a landing path, not to the order cohort. Do not mix the home and Screen.
      const paths=product==='ai-digital-marketing-guide'?['/']:product==='screen-youtube-18'?['/screen','/screen/']:product==='debbie-digital-15-courses'?['/debbie-digital/']:null;
      let traffic=null;
      if(paths){
        const bounded=range!=='all';
        const whereTraffic=" WHERE kind='view' AND bot=0 AND slug IN ("+paths.map(()=>'?').join(',')+")"+(bounded?" AND ts>=? AND ts<?":"");
        try{
          const row=await env.DB.prepare("SELECT COUNT(*) AS views,COUNT(DISTINCT ip_hash) AS visitors FROM events"+whereTraffic).bind(...paths,...(bounded?[from,to]:[])).first();
          traffic={views:Number(row?.views||0),visitors:Number(row?.visitors||0)};
          if(product==='debbie-digital-15-courses'){
            const engagement=await env.DB.prepare("SELECT COUNT(CASE WHEN kind='course_click' THEN 1 END) AS course_clicks,COUNT(CASE WHEN kind='checkout_click' THEN 1 END) AS checkout_clicks FROM events WHERE bot=0 AND slug=?"+(bounded?" AND ts>=? AND ts<?":"")).bind(paths[0],...(bounded?[from,to]:[])).first();
            const recent=await env.DB.prepare("SELECT COUNT(DISTINCT ip_hash) AS online, EXISTS(SELECT 1 FROM events WHERE bot=0 AND slug=?) AS recording FROM events WHERE bot=0 AND slug=? AND kind IN ('view','course_click','checkout_click') AND ts BETWEEN datetime('now','-15 minutes') AND datetime('now')").bind(paths[0],paths[0]).first();
            traffic.course_clicks=Number(engagement?.course_clicks||0);
            traffic.checkout_clicks=Number(engagement?.checkout_clicks||0);
            traffic.active_15m=Number(recent?.online||0);
            if(!recent?.recording)traffic=null;
          }
        }catch{/* An unavailable traffic query does not hide checkout totals. */}
      }
      return response({available:true,status:found?.status||'not_configured',totals:found?totals:null,traffic});
    }
    const countQuery=env.DB.prepare("SELECT COUNT(*) AS total,COALESCE(SUM(CASE WHEN o.status='paid' THEN o.amount_kobo ELSE 0 END),0) AS revenue_kobo"+join+where);
    const [count,rows]=await Promise.all([
      (args.length?countQuery.bind(...args):countQuery).first(),
      env.DB.prepare(`SELECT o.reference,o.buyer_email,o.amount_kobo,o.status,CASE WHEN o.status='pending' AND pc.provider_status='failed' THEN 'failed' ELSE o.status END AS display_status,o.created_at,o.paid_at,o.provider_transaction_id,p.name,p.slug,pc.provider_status,pc.checked_at AS provider_checked_at,(${reminderState}) AS reminder_status,COALESCE(related.created_at,e.created_at) AS reminder_attempt_at,CASE WHEN e.status='sent' THEN e.delivered_at ELSE related.delivered_at END AS reminder_sent_at,(related.id IS NOT NULL) AS reminder_on_retry,os.source AS traffic_source,CASE WHEN pos.source IS NOT NULL THEN 'december-promo' END AS promo_source,p.slug AS product_slug`+join+where+` ORDER BY (${activity}) DESC,o.reference DESC LIMIT ? OFFSET ?`).bind(...args,limit,(page-1)*limit).all()
    ]);
    return response({orders:rows.results||[],total:Number(count?.total||0),revenue_kobo:Number(count?.revenue_kobo||0),page,limit});
  }catch{return response({error:'orders_unavailable'},503)}
};
