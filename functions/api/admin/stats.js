import {response} from '../../../lib/academy.js';
import {getAdmin} from '../../../lib/admin-auth.js';
import {customAdminDates} from '../../../lib/admin-dates.js';
import {initialFilter,finalFilter,recoveryFrom,FINAL_START} from '../internal/checkout-reminders.js';
import {COURSE_OFFER_END} from '../../../lib/academy.js';
// Range aware business stats in Lagos time (WAT, UTC+1).
// Cash receipts use paid_at; checkout conversion uses the original checkout cohort.
// Checkouts are unique buyer+product+amount: retries count once, and a paid
// buyer no longer counts as pending/ongoing. Paid count/revenue stay actual
// verified payments (real money is never deduped away).
// Test orders (@example.com) are excluded from every count/list below.
const NOT_TEST=a=>`lower(${a}.buyer_email) NOT LIKE '%@example.com'`;
export const onRequestGet=async({request,env})=>{
  const user=await getAdmin(request,env);
  if(!user)return response({error:'forbidden'},403);
  const params=new URL(request.url).searchParams,range=params.get('range')||'today';
  if(!['today','yesterday','7d','all','custom'].includes(range))return response({error:'bad_range'},400);
  const custom=range==='custom'?customAdminDates(params):null;
  if(range==='custom'&&!custom)return response({error:'bad_range'},400);
  if(!env.DB)return response({error:'admin_unavailable'},503);
  const localDay=n=>new Date(Date.now()+3600e3-n*86400e3).toISOString().slice(0,10);
  const startOf=n=>{const t=Date.parse(localDay(n)+'T00:00:00Z')-3600e3;return new Date(t).toISOString().slice(0,10)+' 23:00:00'};
  const FAR='9999-12-31 00:00:00';
  let s,e,ps,pe;
  if(range==='today'){s=startOf(0);e=startOf(-1);ps=startOf(1);pe=s}
  else if(range==='yesterday'){s=startOf(1);e=startOf(0);ps=startOf(2);pe=s}
  else if(range==='7d'){s=startOf(6);e=startOf(-1);ps=startOf(13);pe=s}
  else if(custom){s=custom.start;e=custom.end;ps=null;pe=null}
  else{s='1970-01-01 00:00:00';e=FAR;ps=null;pe=null}
  const q=sql=>env.DB.prepare(sql);
  try{
    const [ev,online,ord,receipts,nb,prods,dOrders,dPaid,dVis,pages,ab,apps,hourly,prevEv,prevOrd,prevPaid]=await Promise.all([
      q("SELECT COUNT(*) AS views,COUNT(DISTINCT ip_hash) AS visitors FROM events WHERE kind='view' AND bot=0 AND ts>=? AND ts<?").bind(s,e).first(),
      q("SELECT COUNT(DISTINCT ip_hash) AS a FROM events WHERE kind='view' AND bot=0 AND ts>datetime('now','-15 minutes')").first(),
      q(`SELECT COUNT(DISTINCT lower(o.buyer_email)||'|'||o.product_id||'|'||o.amount_kobo) AS started,
COUNT(DISTINCT CASE WHEN o.status='pending' AND COALESCE(pc.provider_status,'')<>'failed' AND NOT EXISTS(SELECT 1 FROM orders x LEFT JOIN payment_provider_checks px ON px.reference=x.reference WHERE lower(x.buyer_email)=lower(o.buyer_email) AND x.product_id=o.product_id AND x.amount_kobo=o.amount_kobo AND (x.status IN ('paid','failed') OR px.provider_status='failed')) THEN lower(o.buyer_email)||'|'||o.product_id||'|'||o.amount_kobo END) AS pending,
COUNT(DISTINCT CASE WHEN o.status='paid' THEN lower(o.buyer_email)||'|'||o.product_id||'|'||o.amount_kobo END) AS paid,
COUNT(DISTINCT CASE WHEN (o.status='failed' OR pc.provider_status='failed') AND NOT EXISTS(SELECT 1 FROM orders x WHERE lower(x.buyer_email)=lower(o.buyer_email) AND x.product_id=o.product_id AND x.amount_kobo=o.amount_kobo AND x.status='paid') THEN lower(o.buyer_email)||'|'||o.product_id||'|'||o.amount_kobo END) AS failed,
COALESCE(SUM(CASE WHEN o.status='paid' THEN o.amount_kobo ELSE 0 END),0) AS revenue_kobo,COALESCE(AVG(CASE WHEN o.status='paid' THEN o.amount_kobo END),0) AS aov_kobo
FROM orders o LEFT JOIN payment_provider_checks pc ON pc.reference=o.reference WHERE ${NOT_TEST('o')} AND o.created_at>=? AND o.created_at<?`).bind(s,e).first(),
      q("SELECT COUNT(*) AS paid,COALESCE(SUM(amount_kobo),0) AS revenue_kobo,COALESCE(AVG(amount_kobo),0) AS aov_kobo FROM orders WHERE lower(buyer_email) NOT LIKE '%@example.com' AND status='paid' AND COALESCE(paid_at,created_at)>=? AND COALESCE(paid_at,created_at)<?").bind(s,e).first(),
      q("SELECT COUNT(DISTINCT o.buyer_email) AS n FROM orders o WHERE lower(o.buyer_email) NOT LIKE '%@example.com' AND o.status='paid' AND COALESCE(o.paid_at,o.created_at)>=? AND COALESCE(o.paid_at,o.created_at)<? AND NOT EXISTS (SELECT 1 FROM orders x WHERE x.buyer_email=o.buyer_email AND x.status='paid' AND COALESCE(x.paid_at,x.created_at)<?)").bind(s,e,s).first(),
      q("SELECT p.name,p.slug,COUNT(DISTINCT CASE WHEN o.created_at>=? AND o.created_at<? THEN o.buyer_email END) AS people_started,COUNT(DISTINCT CASE WHEN o.created_at>=? AND o.created_at<? THEN lower(o.buyer_email)||'|'||o.amount_kobo END) AS started,SUM(CASE WHEN o.status='paid' AND COALESCE(o.paid_at,o.created_at)>=? AND COALESCE(o.paid_at,o.created_at)<? THEN 1 ELSE 0 END) AS paid,COALESCE(SUM(CASE WHEN o.status='paid' AND COALESCE(o.paid_at,o.created_at)>=? AND COALESCE(o.paid_at,o.created_at)<? THEN o.amount_kobo ELSE 0 END),0) AS revenue_kobo FROM products p LEFT JOIN orders o ON o.product_id=p.id AND lower(o.buyer_email) NOT LIKE '%@example.com' GROUP BY p.id ORDER BY revenue_kobo DESC,started DESC,p.name LIMIT 60").bind(s,e,s,e,s,e,s,e).all(),
      q("SELECT substr(datetime(created_at,'+1 hour'),1,10) AS d,COUNT(DISTINCT lower(buyer_email)||'|'||product_id||'|'||amount_kobo) AS started FROM orders WHERE lower(buyer_email) NOT LIKE '%@example.com' AND created_at>=? AND created_at<? GROUP BY d ORDER BY d DESC LIMIT 120").bind(s,e).all(),
      q("SELECT substr(datetime(COALESCE(paid_at,created_at),'+1 hour'),1,10) AS d,COUNT(*) AS paid,COALESCE(SUM(amount_kobo),0) AS revenue_kobo FROM orders WHERE lower(buyer_email) NOT LIKE '%@example.com' AND status='paid' AND COALESCE(paid_at,created_at)>=? AND COALESCE(paid_at,created_at)<? GROUP BY d ORDER BY d DESC LIMIT 120").bind(s,e).all(),
      q("SELECT substr(datetime(ts,'+1 hour'),1,10) AS d,COUNT(DISTINCT ip_hash) AS visitors,COUNT(*) AS views FROM events WHERE kind='view' AND bot=0 AND ts>=? AND ts<? GROUP BY d ORDER BY d DESC LIMIT 120").bind(s,e).all(),
      q("SELECT slug,COUNT(*) AS views,COUNT(DISTINCT ip_hash) AS visitors FROM events WHERE kind='view' AND bot=0 AND ts>=? AND ts<? GROUP BY slug ORDER BY views DESC LIMIT 6").bind(s,e).all(),
      q("SELECT COUNT(DISTINCT lower(o.buyer_email)||'|'||o.product_id||'|'||o.amount_kobo) AS n FROM orders o LEFT JOIN payment_provider_checks pc ON pc.reference=o.reference WHERE lower(o.buyer_email) NOT LIKE '%@example.com' AND o.status='pending' AND COALESCE(pc.provider_status,'')<>'failed' AND o.created_at>=? AND o.created_at<? AND o.created_at <= datetime('now','-30 minutes') AND NOT EXISTS (SELECT 1 FROM orders x WHERE x.buyer_email=o.buyer_email AND x.product_id=o.product_id AND x.status='paid')").bind(s,e).first(),
      q("SELECT COUNT(*) AS n FROM mentorship_applications WHERE created_at>=? AND created_at<?").bind(s,e).first(),
      (range==='today'||range==='yesterday'||custom?.single)
        ? q("SELECT substr(datetime(ts,'+1 hour'),12,2) AS h,COUNT(DISTINCT ip_hash) AS visitors,COUNT(*) AS views FROM events WHERE kind='view' AND bot=0 AND ts>=? AND ts<? GROUP BY h ORDER BY h LIMIT 24").bind(s,e).all()
        : Promise.resolve({results:[]}),
      ps?q("SELECT COUNT(*) AS views,COUNT(DISTINCT ip_hash) AS visitors FROM events WHERE kind='view' AND bot=0 AND ts>=? AND ts<?").bind(ps,pe).first():Promise.resolve(null),
      ps?q("SELECT COUNT(DISTINCT lower(buyer_email)||'|'||product_id||'|'||amount_kobo) AS started,COUNT(DISTINCT CASE WHEN status='paid' THEN lower(buyer_email)||'|'||product_id||'|'||amount_kobo END) AS cohort_paid FROM orders WHERE lower(buyer_email) NOT LIKE '%@example.com' AND created_at>=? AND created_at<?").bind(ps,pe).first():Promise.resolve(null),
      ps?q("SELECT COUNT(*) AS paid,COALESCE(SUM(amount_kobo),0) AS revenue_kobo FROM orders WHERE lower(buyer_email) NOT LIKE '%@example.com' AND status='paid' AND COALESCE(paid_at,created_at)>=? AND COALESCE(paid_at,created_at)<?").bind(ps,pe).first():Promise.resolve(null)
    ]);
    const buyerEmails=await q("SELECT COUNT(DISTINCT buyer_email) AS b FROM orders WHERE lower(buyer_email) NOT LIKE '%@example.com' AND status='paid' AND COALESCE(paid_at,created_at)>=? AND COALESCE(paid_at,created_at)<?").bind(s,e).first();
    const countries = await q("SELECT country_bucket AS country,COUNT(DISTINCT CASE WHEN kind='view' THEN ip_hash END) AS visitors,SUM(CASE WHEN kind='selar_click' THEN 1 ELSE 0 END) AS selar_clicks FROM events WHERE slug='/' AND bot=0 AND kind IN ('view','selar_click') AND country_bucket IS NOT NULL AND ts>=? AND ts<? GROUP BY country_bucket").bind(s,e).all().then(r=>r.results||[]).catch(()=>null);
    const steps=await q("SELECT kind,COUNT(DISTINCT COALESCE(ip_hash,'row:'||rowid)) AS n FROM events WHERE bot=0 AND kind IN ('course_click','selar_click','checkout_open','checkout_submit','checkout_redirect','checkout_error','preview_view','checkout_feedback_payment','checkout_feedback_price','checkout_feedback_course','checkout_feedback_browsing') AND ts>=? AND ts<? GROUP BY kind").bind(s,e).all();
    const clefCheckout=await (async()=>{try{
      const [flow,orders]=await Promise.all([
        q("SELECT slug,kind,COUNT(DISTINCT COALESCE(ip_hash,'row:'||rowid)) AS n FROM events WHERE bot=0 AND slug IN ('/payment','/telegram-funnel') AND ts>=? AND ts<? GROUP BY slug,kind").bind(s,e).all(),
        q("SELECT COUNT(DISTINCT CASE WHEN o.created_at>=? AND o.created_at<? THEN lower(o.buyer_email)||'|'||o.amount_kobo END) AS orders,COUNT(DISTINCT CASE WHEN o.created_at>=? AND o.created_at<? AND o.status='pending' AND NOT EXISTS(SELECT 1 FROM orders x WHERE lower(x.buyer_email)=lower(o.buyer_email) AND x.product_id=o.product_id AND x.status='paid') THEN lower(o.buyer_email)||'|'||o.amount_kobo END) AS pending,SUM(CASE WHEN o.status='paid' AND COALESCE(o.paid_at,o.created_at)>=? AND COALESCE(o.paid_at,o.created_at)<? THEN 1 ELSE 0 END) AS paid,COALESCE(SUM(CASE WHEN o.status='paid' AND COALESCE(o.paid_at,o.created_at)>=? AND COALESCE(o.paid_at,o.created_at)<? THEN o.amount_kobo ELSE 0 END),0) AS revenue_kobo FROM orders o JOIN products p ON p.id=o.product_id WHERE lower(o.buyer_email) NOT LIKE '%@example.com' AND p.slug='ai-digital-marketing-guide' AND ((o.amount_kobo IN (150000,250000) AND o.reference LIKE 'dtg-c1ef%') OR (o.amount_kobo=200000 AND o.reference LIKE 'dtg-c1e2%'))").bind(s,e,s,e,s,e,s,e).first()
      ]);
      const counts=Object.fromEntries((flow.results||[]).map(v=>[v.slug+':'+v.kind,Number(v.n)||0]));
      return {landing_views:counts['/telegram-funnel:view']||0,telegram_clicks:counts['/telegram-funnel:course_click']||0,payment_views:counts['/payment:view']||0,form_starts:counts['/payment:checkout_open']||0,submits:counts['/payment:checkout_submit']||0,paystack_opened:counts['/payment:checkout_redirect']||0,orders:orders?.orders||0,pending:orders?.pending||0,paid:orders?.paid||0,revenue_kobo:orders?.revenue_kobo||0};
    }catch{return null}})();
    const promoTraffic=await (async()=>{try{
      const [traffic,orders]=await Promise.all([
        q("SELECT slug,COUNT(CASE WHEN kind='promo_view' THEN 1 END) AS views,COUNT(DISTINCT CASE WHEN kind='promo_view' THEN ip_hash END) AS visitors,COUNT(DISTINCT CASE WHEN kind='promo_checkout_click' THEN COALESCE(ip_hash,'row:'||rowid) END) AS checkout_clicks,COUNT(CASE WHEN kind='promo_video_play' THEN 1 END) AS video_plays FROM events WHERE slug IN ('/december-promo/digital-training','/december-promo/screen') AND kind IN ('promo_view','promo_checkout_click','promo_video_play') AND bot=0 AND ts>=? AND ts<? GROUP BY slug").bind(s,e).all(),
        q("SELECT p.source,COUNT(DISTINCT CASE WHEN o.created_at>=? AND o.created_at<? THEN lower(o.buyer_email)||'|'||o.product_id||'|'||o.amount_kobo END) AS started,COUNT(CASE WHEN o.status='paid' AND COALESCE(o.paid_at,o.created_at)>=? AND COALESCE(o.paid_at,o.created_at)<? THEN 1 END) AS paid FROM promo_order_sources p JOIN orders o ON o.reference=p.reference WHERE lower(o.buyer_email) NOT LIKE '%@example.com' GROUP BY p.source").bind(s,e,s,e).all()
      ]);
      return [['digital-training','promo-skillspark'],['screen','promo-screen']].map(([path,source])=>{
        const v=traffic.results?.find(x=>x.slug==='/december-promo/'+path)||{},o=orders.results?.find(x=>x.source===source)||{};
        return {source,views:v.views||0,visitors:v.visitors||0,checkout_clicks:v.checkout_clicks||0,video_plays:v.video_plays||0,started:o.started||0,paid:o.paid||0};
      });
    }catch{return null}})();
    const adsTraffic=async source=>{try{
      const [traffic,orders,presence]=await Promise.all([
        q("SELECT COUNT(CASE WHEN kind='view' THEN 1 END) AS views,COUNT(DISTINCT CASE WHEN kind='view' THEN ip_hash END) AS visitors,COUNT(DISTINCT CASE WHEN kind='checkout_click' THEN COALESCE(ip_hash,'row:'||rowid) END) AS checkout_clicks FROM traffic_events WHERE source=? AND bot=0 AND ts>=? AND ts<?").bind(source,s,e).first(),
        q("SELECT COUNT(DISTINCT CASE WHEN o.created_at>=? AND o.created_at<? THEN lower(o.buyer_email)||'|'||o.product_id||'|'||o.amount_kobo END) AS started,COUNT(CASE WHEN o.status='paid' AND COALESCE(o.paid_at,o.created_at)>=? AND COALESCE(o.paid_at,o.created_at)<? THEN 1 END) AS paid,COALESCE(SUM(CASE WHEN o.status='paid' AND COALESCE(o.paid_at,o.created_at)>=? AND COALESCE(o.paid_at,o.created_at)<? THEN o.amount_kobo ELSE 0 END),0) AS revenue_kobo FROM order_sources p JOIN orders o ON o.reference=p.reference WHERE lower(o.buyer_email) NOT LIKE '%@example.com' AND p.source=?").bind(s,e,s,e,s,e,source).first(),
        // Real active devices: one row per hashed visitor_id, heartbeat every
        // 20s from the landing page; distinct count in the last 60 seconds
        // removes duplicate tabs/heartbeats. Independent of date range.
        q("SELECT COUNT(DISTINCT visitor_hash) AS active_now FROM traffic_presence WHERE source=? AND last_seen>datetime('now','-60 seconds')").bind(source).first().catch(()=>null)
      ]);
      const visitors=traffic?.visitors||0,paid=orders?.paid||0;
      return {source,active_now:presence?.active_now||0,views:traffic?.views||0,visitors,checkout_clicks:traffic?.checkout_clicks||0,started:orders?.started||0,paid,revenue_kobo:orders?.revenue_kobo||0,conversion_rate:visitors?Math.round(paid/visitors*10000)/100:0};
    }catch{return null}};
    // December Promo workspace aggregates the two existing promo offers
    // (14+ courses + Screen) from their existing tables, so historical
    // views/orders are preserved and nothing is double-counted with the
    // order_sources workspaces. Active now comes from the heartbeat
    // snippet on the promo pages (traffic_presence, source december-promo).
    const decemberPromoWorkspace=async()=>{try{
      const [traffic,orders,presence]=await Promise.all([
        q("SELECT COUNT(CASE WHEN kind='promo_view' THEN 1 END) AS views,COUNT(DISTINCT CASE WHEN kind='promo_view' THEN ip_hash END) AS visitors,COUNT(DISTINCT CASE WHEN kind='promo_checkout_click' THEN COALESCE(ip_hash,'row:'||rowid) END) AS checkout_clicks FROM events WHERE slug IN ('/december-promo/digital-training','/december-promo/screen') AND kind IN ('promo_view','promo_checkout_click') AND bot=0 AND ts>=? AND ts<?").bind(s,e).first(),
        q("SELECT COUNT(DISTINCT CASE WHEN o.created_at>=? AND o.created_at<? THEN lower(o.buyer_email)||'|'||o.product_id||'|'||o.amount_kobo END) AS started,COUNT(CASE WHEN o.status='paid' AND COALESCE(o.paid_at,o.created_at)>=? AND COALESCE(o.paid_at,o.created_at)<? THEN 1 END) AS paid,COALESCE(SUM(CASE WHEN o.status='paid' AND COALESCE(o.paid_at,o.created_at)>=? AND COALESCE(o.paid_at,o.created_at)<? THEN o.amount_kobo ELSE 0 END),0) AS revenue_kobo FROM promo_order_sources p JOIN orders o ON o.reference=p.reference WHERE lower(o.buyer_email) NOT LIKE '%@example.com' AND p.source IN ('promo-skillspark','promo-screen')").bind(s,e,s,e,s,e).first(),
        q("SELECT COUNT(DISTINCT visitor_hash) AS active_now FROM traffic_presence WHERE source='december-promo' AND last_seen>datetime('now','-60 seconds')").bind().first().catch(()=>null)
      ]);
      const visitors=traffic?.visitors||0,paid=orders?.paid||0;
      return {source:'december-promo',active_now:presence?.active_now||0,views:traffic?.views||0,visitors,checkout_clicks:traffic?.checkout_clicks||0,started:orders?.started||0,paid,revenue_kobo:orders?.revenue_kobo||0,conversion_rate:visitors?Math.round(paid/visitors*10000)/100:0};
    }catch{return null}};
    const [googleAdsTraffic,xAdsTraffic,digitalClefTraffic,openaiAdsTraffic,voiceTraffic,normalTraffic,decemberPromoWs]=await Promise.all([adsTraffic('google-ads'),adsTraffic('x-ads'),adsTraffic('digital-clef'),adsTraffic('openai-ads'),adsTraffic('voice-for-nigeria'),adsTraffic('digital-training'),decemberPromoWorkspace()]);
    const paymentStatuses=await q(`SELECT status,COUNT(*) AS n FROM (
      SELECT lower(o.buyer_email)||'|'||o.product_id||'|'||o.amount_kobo AS k,
        CASE WHEN pc.provider_status='failed' THEN 'failed' ELSE COALESCE(pc.provider_status,'unchecked') END AS status,
        ROW_NUMBER() OVER (PARTITION BY lower(o.buyer_email),o.product_id,o.amount_kobo ORDER BY o.created_at DESC,o.reference DESC) AS rn
      FROM orders o LEFT JOIN payment_provider_checks pc ON pc.reference=o.reference
      WHERE lower(o.buyer_email) NOT LIKE '%@example.com' AND o.status IN ('pending','failed') AND o.created_at>=? AND o.created_at<?
        AND NOT EXISTS(SELECT 1 FROM orders x WHERE lower(x.buyer_email)=lower(o.buyer_email) AND x.product_id=o.product_id AND x.amount_kobo=o.amount_kobo AND x.status='paid')
    ) WHERE rn=1 GROUP BY status ORDER BY n DESC`).bind(s,e).all().then(r=>r.results||[]).catch(()=>null);
    const recovery=await (async()=>{try{
      const [first,final,mail,recovered,sentInRange]=await Promise.all([
        q(`SELECT COUNT(*) AS n ${recoveryFrom} WHERE ${initialFilter}`).first(),
        Date.now()<COURSE_OFFER_END?q(`SELECT COUNT(*) AS n ${recoveryFrom} WHERE ${finalFilter}`).first():{n:0},
        q("SELECT SUM(status='sent') AS sent,SUM(status='failed') AS failed,SUM(status='queued') AS queued FROM email_outbox WHERE kind IN ('checkout_reminder','checkout_final','clef_course_checkout_once') AND created_at>=? AND created_at<?").bind(s,e).first(),
        q("SELECT COUNT(*) AS n,COALESCE(SUM(o.amount_kobo),0) AS revenue_kobo FROM orders o WHERE lower(o.buyer_email) NOT LIKE '%@example.com' AND o.status='paid' AND o.paid_at>=? AND o.paid_at<? AND EXISTS(SELECT 1 FROM email_outbox e JOIN orders x ON x.reference=e.related_reference WHERE e.kind IN ('checkout_reminder','checkout_final','clef_course_checkout_once') AND e.status='sent' AND e.delivered_at<=o.paid_at AND e.delivered_at>=datetime(o.paid_at,'-3 days') AND lower(x.buyer_email)=lower(o.buyer_email) AND x.product_id=o.product_id)").bind(s,e).first(),
        q("SELECT COUNT(*) AS n FROM email_outbox WHERE status='sent' AND kind IN ('checkout_reminder','checkout_final','clef_course_checkout_once') AND delivered_at>=? AND delivered_at<?").bind(s,e).first()
      ]);return {first:first.n,final:final.n,sent:mail.sent||0,failed:mail.failed||0,queued:mail.queued||0,sent_in_range:sentInRange.n,recovered:recovered.n,revenue_kobo:recovered.revenue_kobo,final_at:new Date(FINAL_START).toISOString(),enabled:env.RECOVERY_REMINDERS_ENABLED==='true'||env.CLEF_SINGLE_REMINDER_ENABLED==='true',single_enabled:env.CLEF_SINGLE_REMINDER_ENABLED==='true',single_delay_minutes:10};
    }catch{return null}})();
    const paidBuyers=buyerEmails?.b||0,newBuyers=nb?.n||0;
    const dailyVis={};for(const r of (dVis.results||[]))dailyVis[r.d]={visitors:r.visitors,views:r.views};
    const dailyOrd={};for(const r of (dOrders.results||[]))dailyOrd[r.d]={started:r.started};
    const dailyPaid={};for(const r of (dPaid.results||[]))dailyPaid[r.d]={paid:r.paid,revenue_kobo:r.revenue_kobo};
    const days=[...new Set([...Object.keys(dailyVis),...Object.keys(dailyOrd),...Object.keys(dailyPaid)])].sort().slice(-31)
      .map(d=>({d,visitors:dailyVis[d]?.visitors||0,views:dailyVis[d]?.views||0,
        started:dailyOrd[d]?.started||0,paid:dailyPaid[d]?.paid||0,revenue_kobo:dailyPaid[d]?.revenue_kobo||0}));
    return response({
      guide_country_traffic:countries,clef_direct_checkout:clefCheckout,december_promo_traffic:promoTraffic,google_ads_traffic:googleAdsTraffic,x_ads_traffic:xAdsTraffic,digital_clef_traffic:digitalClefTraffic,openai_ads_traffic:openaiAdsTraffic,voice_for_nigeria_traffic:voiceTraffic,digital_training_traffic:normalTraffic,december_promo_workspace_traffic:decemberPromoWs,
      range,...(custom?{from:custom.from,to:custom.to}:{}),recovery,pending_payment_statuses:paymentStatuses,
      totals:{
        visitors:ev?.visitors||0,views:ev?.views||0,online:online?.a||0,
        started:ord?.started||0,pending:ord?.pending||0,paid:receipts?.paid||0,cohort_paid:ord?.paid||0,failed:ord?.failed||0,
        revenue_kobo:receipts?.revenue_kobo||0,aov_kobo:Math.round(receipts?.aov_kobo||0),
        new_buyers:newBuyers,repeat_buyers:Math.max(paidBuyers-newBuyers,0),
        pending_unpaid:ab?.n||0,abandoned:ab?.n||0,applications:apps?.n||0
      },
      products:prods.results||[],pages:pages.results||[],daily:days,checkout_steps:Object.fromEntries((steps.results||[]).map(x=>[x.kind,x.n])),
      hourly:(hourly&&hourly.results)||[],
      prev:prevEv||prevOrd?{
        visitors:prevEv?.visitors||0,started:prevOrd?.started||0,
        paid:prevPaid?.paid||0,cohort_paid:prevOrd?.cohort_paid||0,revenue_kobo:prevPaid?.revenue_kobo||0
      }:null
    });
  }catch{return response({error:'admin_unavailable'},503)}
};
