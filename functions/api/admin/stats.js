import {response} from '../../../lib/academy.js';
import {getAdmin} from '../../../lib/admin-auth.js';
// Range aware business stats in Lagos time (WAT, UTC+1).
// Cohort rule: an order counts in the range where it started.
export const onRequestGet=async({request,env})=>{
  const user=await getAdmin(request,env);
  if(!user)return response({error:'forbidden'},403);
  const range=new URL(request.url).searchParams.get('range')||'today';
  if(!['today','yesterday','7d','all'].includes(range))return response({error:'bad_range'},400);
  if(!env.DB)return response({error:'admin_unavailable'},503);
  const localDay=n=>new Date(Date.now()+3600e3-n*86400e3).toISOString().slice(0,10);
  const startOf=n=>{const t=Date.parse(localDay(n)+'T00:00:00Z')-3600e3;return new Date(t).toISOString().slice(0,10)+' 23:00:00'};
  const FAR='9999-12-31 00:00:00';
  let s,e,ps,pe;
  if(range==='today'){s=startOf(0);e=startOf(-1);ps=startOf(1);pe=s}
  else if(range==='yesterday'){s=startOf(1);e=startOf(0);ps=startOf(2);pe=s}
  else if(range==='7d'){s=startOf(6);e=startOf(-1);ps=startOf(13);pe=s}
  else{s='1970-01-01 00:00:00';e=FAR;ps=null;pe=null}
  const q=sql=>env.DB.prepare(sql);
  try{
    const [ev,online,ord,nb,prods,dOrders,dVis,pages,ab,apps,hourly,prevEv,prevOrd]=await Promise.all([
      q("SELECT COUNT(*) AS views,COUNT(DISTINCT ip_hash) AS visitors FROM events WHERE kind='view' AND bot=0 AND ts>=? AND ts<?").bind(s,e).first(),
      q("SELECT COUNT(DISTINCT ip_hash) AS a FROM events WHERE kind='view' AND bot=0 AND ts>datetime('now','-15 minutes')").first(),
      q("SELECT COUNT(*) AS started,SUM(status='pending') AS pending,SUM(status='paid') AS paid,SUM(status='failed') AS failed,COALESCE(SUM(CASE WHEN status='paid' THEN amount_kobo ELSE 0 END),0) AS revenue_kobo,COALESCE(AVG(CASE WHEN status='paid' THEN amount_kobo END),0) AS aov_kobo FROM orders WHERE created_at>=? AND created_at<?").bind(s,e).first(),
      q("SELECT COUNT(DISTINCT o.buyer_email) AS n FROM orders o WHERE o.status='paid' AND o.created_at>=? AND o.created_at<? AND NOT EXISTS (SELECT 1 FROM orders x WHERE x.buyer_email=o.buyer_email AND x.status='paid' AND x.created_at<?)").bind(s,e,s).first(),
      q("SELECT p.name,COUNT(*) AS paid,COALESCE(SUM(o.amount_kobo),0) AS revenue_kobo FROM orders o JOIN products p ON p.id=o.product_id WHERE o.status='paid' AND o.created_at>=? AND o.created_at<? GROUP BY p.id ORDER BY revenue_kobo DESC LIMIT 8").bind(s,e).all(),
      q("SELECT substr(datetime(created_at,'+1 hour'),1,10) AS d,COUNT(*) AS started,SUM(status='paid') AS paid,COALESCE(SUM(CASE WHEN status='paid' THEN amount_kobo ELSE 0 END),0) AS revenue_kobo FROM orders WHERE created_at>=? AND created_at<? GROUP BY d ORDER BY d DESC LIMIT 120").bind(s,e).all(),
      q("SELECT substr(datetime(ts,'+1 hour'),1,10) AS d,COUNT(DISTINCT ip_hash) AS visitors,COUNT(*) AS views FROM events WHERE kind='view' AND bot=0 AND ts>=? AND ts<? GROUP BY d ORDER BY d DESC LIMIT 120").bind(s,e).all(),
      q("SELECT slug,COUNT(*) AS views,COUNT(DISTINCT ip_hash) AS visitors FROM events WHERE kind='view' AND bot=0 AND ts>=? AND ts<? GROUP BY slug ORDER BY views DESC LIMIT 6").bind(s,e).all(),
      q("SELECT COUNT(*) AS n FROM orders o WHERE o.status='pending' AND o.created_at>=? AND o.created_at<? AND o.created_at <= datetime('now','-30 minutes') AND NOT EXISTS (SELECT 1 FROM orders x WHERE x.buyer_email=o.buyer_email AND x.product_id=o.product_id AND x.status='paid')").bind(s,e).first(),
      q("SELECT COUNT(*) AS n FROM mentorship_applications WHERE created_at>=? AND created_at<?").bind(s,e).first(),
      (range==='today'||range==='yesterday')
        ? q("SELECT substr(datetime(ts,'+1 hour'),12,2) AS h,COUNT(DISTINCT ip_hash) AS visitors,COUNT(*) AS views FROM events WHERE kind='view' AND bot=0 AND ts>=? AND ts<? GROUP BY h ORDER BY h LIMIT 24").bind(s,e).all()
        : Promise.resolve({results:[]}),
      ps?q("SELECT COUNT(*) AS views,COUNT(DISTINCT ip_hash) AS visitors FROM events WHERE kind='view' AND bot=0 AND ts>=? AND ts<?").bind(ps,pe).first():Promise.resolve(null),
      ps?q("SELECT COUNT(*) AS started,SUM(status='paid') AS paid,COALESCE(SUM(CASE WHEN status='paid' THEN amount_kobo ELSE 0 END),0) AS revenue_kobo FROM orders WHERE created_at>=? AND created_at<?").bind(ps,pe).first():Promise.resolve(null)
    ]);
    const buyerEmails=await q("SELECT COUNT(DISTINCT buyer_email) AS b FROM orders WHERE status='paid' AND created_at>=? AND created_at<?").bind(s,e).first();
    const paidBuyers=buyerEmails?.b||0,newBuyers=nb?.n||0;
    const dailyVis={};for(const r of (dVis.results||[]))dailyVis[r.d]={visitors:r.visitors,views:r.views};
    const dailyOrd={};for(const r of (dOrders.results||[]))dailyOrd[r.d]={started:r.started,paid:r.paid,revenue_kobo:r.revenue_kobo};
    const days=[...new Set([...Object.keys(dailyVis),...Object.keys(dailyOrd)])].sort().slice(-31)
      .map(d=>({d,visitors:dailyVis[d]?.visitors||0,views:dailyVis[d]?.views||0,
        started:dailyOrd[d]?.started||0,paid:dailyOrd[d]?.paid||0,revenue_kobo:dailyOrd[d]?.revenue_kobo||0}));
    return response({
      range,
      totals:{
        visitors:ev?.visitors||0,views:ev?.views||0,online:online?.a||0,
        started:ord?.started||0,pending:ord?.pending||0,paid:ord?.paid||0,failed:ord?.failed||0,
        revenue_kobo:ord?.revenue_kobo||0,aov_kobo:Math.round(ord?.aov_kobo||0),
        new_buyers:newBuyers,repeat_buyers:Math.max(paidBuyers-newBuyers,0),
        abandoned:ab?.n||0,applications:apps?.n||0
      },
      products:prods.results||[],pages:pages.results||[],daily:days,
      hourly:(hourly&&hourly.results)||[],
      prev:prevEv||prevOrd?{
        visitors:prevEv?.visitors||0,started:prevOrd?.started||0,
        paid:prevOrd?.paid||0,revenue_kobo:prevOrd?.revenue_kobo||0
      }:null
    });
  }catch{return response({error:'admin_unavailable'},503)}
};
