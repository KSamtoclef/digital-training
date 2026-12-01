// Read-only site stats feed for the Clef Digital Academy admin hub. Key-gated, no personal data.
import {response} from '../../lib/academy.js';
const safeEq=(a,b)=>{
  if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;
  let out=0;for(let i=0;i<a.length;i++)out|=a.charCodeAt(i)^b.charCodeAt(i);
  return out===0;
};
export const onRequestGet=async({request,env})=>{
  const key=new URL(request.url).searchParams.get('key')||'';
  if(!env.NETWORK_KEY||!safeEq(key,env.NETWORK_KEY))return response({error:'not_found'},404);
  const day=new Date().toISOString().slice(0,10);
  try{
    const [all,today,ev,act,lastPaid,pending,mentorship,students]=await Promise.all([
      env.DB.prepare("SELECT COUNT(*) AS paid,COALESCE(SUM(amount_kobo),0) AS gross_kobo FROM orders WHERE status='paid'").first(),
      env.DB.prepare("SELECT COUNT(*) AS started,SUM(status='pending') AS pending,SUM(status='paid') AS paid,COALESCE(SUM(CASE WHEN status='paid' THEN amount_kobo ELSE 0 END),0) AS revenue_kobo FROM orders WHERE created_at>=?").bind(day+' 00:00:00').first(),
      env.DB.prepare("SELECT COUNT(DISTINCT ip_hash) AS visitors FROM events WHERE day=? AND kind='view' AND bot=0").bind(day).first(),
      env.DB.prepare("SELECT COUNT(DISTINCT ip_hash) AS online FROM events WHERE kind='view' AND bot=0 AND ts>datetime('now','-15 minutes')").first(),
      env.DB.prepare("SELECT o.reference,p.slug,o.amount_kobo,o.paid_at FROM orders o JOIN products p ON p.id=o.product_id WHERE o.status='paid' ORDER BY o.paid_at DESC LIMIT 5").all(),
      env.DB.prepare("SELECT COUNT(*) AS c FROM orders WHERE status='pending'").first(),
      env.DB.prepare("SELECT COUNT(*) AS c FROM mentorship_applications").first(),
      env.DB.prepare("SELECT COUNT(*) AS c FROM students").first()
    ]);
    return response({
      brand:'Digital Training',
      domain:'voicefornigeria.com',
      updated_at:new Date().toISOString(),
      alltime:{paid:(all&&all.paid)||0,gross_kobo:(all&&all.gross_kobo)||0},
      today:{started:(today&&today.started)||0,pending:(today&&today.pending)||0,paid:(today&&today.paid)||0,revenue_kobo:(today&&today.revenue_kobo)||0,visitors:(ev&&ev.visitors)||0,online:(act&&act.online)||0},
      students:(students&&students.c)||0,
      mentorship_apps:(mentorship&&mentorship.c)||0,
      pending_now:(pending&&pending.c)||0,
      last_paid:(lastPaid&&lastPaid.results||[]).map(r=>({reference:r.reference,product:r.slug,amount_kobo:r.amount_kobo,paid_at:r.paid_at}))
    });
  }catch{return response({error:'unavailable'},503)}
};
