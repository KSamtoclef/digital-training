import { response } from '../../../lib/academy.js';
import { getAdmin } from '../../../lib/admin-auth.js';

// Separate reporting views over the existing order ledger. Do not accept
// arbitrary product slugs or add purchase, refund, or email actions here.
const STORES = Object.freeze({
  masterclass: Object.freeze({ slug:'december-ai-video', label:'December AI Video Masterclass', path:'/december-ai-video' }),
  youtube: Object.freeze({ slug:'youtube-automation', label:'YouTube Automation', path:null })
});
const RANGES = ['today','yesterday','7d','all'];
const STATUSES = ['all','paid','pending','failed','refunded'];
const PAGE_SIZE = 25;
const AT = "CASE WHEN o.status='paid' THEN COALESCE(o.paid_at,o.created_at) ELSE o.created_at END";
const JOIN = " FROM orders o JOIN products p ON p.id=o.product_id LEFT JOIN payment_provider_checks c ON c.reference=o.reference";
const WAT_DAY = 86400000, WAT_OFFSET = 3600000;
function midnightAgo(days,now){
  const ymd=new Date(now+WAT_OFFSET-days*WAT_DAY).toISOString().slice(0,10);
  return new Date(Date.parse(ymd+'T00:00:00+01:00')).toISOString().slice(0,19).replace('T',' ');
}
function dateFilter(range,now){
  if(range==='all')return ['1970-01-01 00:00:00','9999-12-31 00:00:00'];
  return [midnightAgo(range==='yesterday'?1:range==='7d'?6:0,now),midnightAgo(range==='yesterday'?0:-1,now)];
}
function json(body,status=200){
  const res=response(body,status);
  res.headers.set('Cache-Control','private, no-store');
  res.headers.set('X-Robots-Tag','noindex, nofollow');
  return res;
}
export const onRequestGet=async({request,env})=>{
  try{
    if(!await getAdmin(request,env))return json({error:'forbidden'},403);
  }catch{return json({error:'sign_in_unavailable'},503)}
  const q=new URL(request.url).searchParams;
  const key=q.get('store')||'masterclass',range=q.get('range')||'today',status=q.get('status')||'all';
  if(!Object.hasOwn(STORES,key)||!RANGES.includes(range)||!STATUSES.includes(status))return json({error:'invalid_filter'},400);
  const store=STORES[key],now=Date.now(),[from,to]=dateFilter(range,now);
  const page=Math.max(1,Math.min(1000,Math.trunc(Number(q.get('page'))||1)));
  const select=sql=>env.DB.prepare(sql);
  const base=' WHERE p.slug=? AND ('+AT+')>=? AND ('+AT+')<?';
  const fargs=[store.slug,from,to];
  const filter=status==='all'?base:base+' AND o.status=?';
  if(status!=='all')fargs.push(status);
  try{
    const [orders,tableSummary,checkouts,receipts,events,delivery,provider]=await Promise.all([
      select("SELECT o.reference,o.buyer_email,o.amount_kobo,o.currency,o.status,o.created_at,o.paid_at,c.provider_status,(SELECT e.status FROM email_outbox e WHERE e.related_reference=o.reference AND e.kind='purchase_access' AND e.recipient=o.buyer_email ORDER BY e.created_at DESC LIMIT 1) AS access_status"+JOIN+filter+" ORDER BY ("+AT+") DESC,o.reference DESC LIMIT ? OFFSET ?").bind(...fargs,PAGE_SIZE,(page-1)*PAGE_SIZE).all(),
      select("SELECT COUNT(*) AS n"+JOIN+filter).bind(...fargs).first(),
      select("SELECT COUNT(*) AS started,COUNT(DISTINCT lower(o.buyer_email)) AS checkout_buyers,COALESCE(SUM(o.status='pending'),0) AS pending,COALESCE(SUM(o.status='failed'),0) AS failed FROM orders o JOIN products p ON p.id=o.product_id WHERE p.slug=? AND o.created_at>=? AND o.created_at<?").bind(store.slug,from,to).first(),
      select("SELECT COUNT(*) AS paid,COALESCE(SUM(o.amount_kobo),0) AS gross_kobo,COUNT(DISTINCT lower(o.buyer_email)) AS paid_buyers FROM orders o JOIN products p ON p.id=o.product_id WHERE p.slug=? AND o.status='paid' AND COALESCE(o.paid_at,o.created_at)>=? AND COALESCE(o.paid_at,o.created_at)<?").bind(store.slug,from,to).first(),
      store.path?select("SELECT kind,COUNT(*) AS n,COUNT(DISTINCT ip_hash) AS approx_visitors FROM events WHERE slug=? AND bot=0 AND ts>=? AND ts<? GROUP BY kind").bind(store.path,from,to).all():Promise.resolve(null),
      select("SELECT status,COUNT(*) AS n FROM (SELECT COALESCE((SELECT e.status FROM email_outbox e WHERE e.related_reference=o.reference AND e.kind='purchase_access' AND e.recipient=o.buyer_email ORDER BY e.created_at DESC LIMIT 1),'not_recorded') AS status FROM orders o JOIN products p ON p.id=o.product_id WHERE p.slug=? AND o.status='paid' AND COALESCE(o.paid_at,o.created_at)>=? AND COALESCE(o.paid_at,o.created_at)<?) GROUP BY status ORDER BY n DESC").bind(store.slug,from,to).all(),
      select("SELECT COALESCE(c.provider_status,'unchecked') AS status,COUNT(*) AS n"+JOIN+" WHERE p.slug=? AND o.status='pending' AND o.created_at>=? AND o.created_at<? GROUP BY 1 ORDER BY n DESC").bind(store.slug,from,to).all()
    ]);
    return json({store:key,label:store.label,range,timezone:'Africa/Lagos',from,to,updated_at:new Date().toISOString(),
      metrics:{...checkouts,...receipts},events:events?.results??null,
      delivery:delivery.results??[],provider:provider.results??[],orders:orders.results??[],
      total:Number(tableSummary?.n??0),page,page_size:PAGE_SIZE});
  }catch{return json({error:'store_report_unavailable'},503)}
};