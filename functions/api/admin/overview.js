import {response} from '../../../lib/academy.js';
import {getAdmin} from '../../../lib/admin-auth.js';
export const onRequestGet=async({request,env})=>{
  const user=await getAdmin(request,env);
  if(!user)
    return response({error:'forbidden'},403);
  try{
    const [orders,students,products,mentorship,recent,abandoned]=await Promise.all([
      env.DB.prepare("SELECT COUNT(*) AS count,COALESCE(SUM(amount_kobo),0) AS gross_kobo FROM orders WHERE lower(buyer_email) NOT LIKE '%@example.com' AND status='paid'").first(),
      env.DB.prepare('SELECT COUNT(*) AS count FROM students').first(),
      env.DB.prepare('SELECT COUNT(*) AS count FROM products').first(),
      env.DB.prepare('SELECT COUNT(*) AS count FROM mentorship_applications').first(),
      env.DB.prepare("SELECT o.reference,o.buyer_email,o.amount_kobo,o.status,o.created_at,o.paid_at,o.provider_transaction_id,p.name,p.slug FROM orders o JOIN products p ON p.id=o.product_id WHERE lower(o.buyer_email) NOT LIKE '%@example.com' ORDER BY COALESCE(o.paid_at,o.created_at) DESC LIMIT 20").all(),
      env.DB.prepare("SELECT o.reference,o.buyer_email,o.amount_kobo,o.created_at,p.name,p.slug FROM orders o JOIN products p ON p.id=o.product_id WHERE lower(o.buyer_email) NOT LIKE '%@example.com' AND o.status='pending' AND o.created_at <= datetime('now','-30 minutes') AND NOT EXISTS (SELECT 1 FROM orders x WHERE x.buyer_email=o.buyer_email AND x.product_id=o.product_id AND x.status='paid') ORDER BY o.created_at ASC LIMIT 50").all()
    ]);
    const day=new Date(Date.now()+3600000).toISOString().slice(0,10);
    const start=new Date(Date.parse(day+'T00:00:00+01:00')).toISOString().slice(0,19).replace('T',' ');
    let funnel={visitors:0,views:0,online:0,mentorship_views:0,started:0,pending:0,paid:0,failed:0,revenue_kobo:0};
    try{
      const [ev,act,ment,ord,receipts]=await Promise.all([
        env.DB.prepare("SELECT COUNT(*) AS views,COUNT(DISTINCT ip_hash) AS visitors FROM events WHERE ts>=? AND kind='view' AND bot=0").bind(start).first(),
        env.DB.prepare("SELECT COUNT(DISTINCT ip_hash) AS a FROM events WHERE kind='view' AND bot=0 AND ts>datetime('now','-15 minutes')").first(),
        env.DB.prepare("SELECT COUNT(*) AS c FROM events WHERE ts>=? AND kind='view' AND slug='/mentorship' AND bot=0").bind(start).first(),
        env.DB.prepare("SELECT COUNT(DISTINCT lower(buyer_email)||'|'||product_id||'|'||amount_kobo) AS started,COUNT(DISTINCT CASE WHEN status='pending' THEN lower(buyer_email)||'|'||product_id||'|'||amount_kobo END) AS pending,COUNT(DISTINCT CASE WHEN status='paid' THEN lower(buyer_email)||'|'||product_id||'|'||amount_kobo END) AS paid,COUNT(DISTINCT CASE WHEN status='failed' THEN lower(buyer_email)||'|'||product_id||'|'||amount_kobo END) AS failed FROM orders WHERE lower(buyer_email) NOT LIKE '%@example.com' AND created_at>=?").bind(start).first(),
        env.DB.prepare("SELECT COUNT(*) AS paid,COALESCE(SUM(amount_kobo),0) AS revenue_kobo FROM orders WHERE lower(buyer_email) NOT LIKE '%@example.com' AND status='paid' AND COALESCE(paid_at,created_at)>=?").bind(start).first()
      ]);
      funnel={visitors:ev?.visitors||0,views:ev?.views||0,online:act?.a||0,mentorship_views:ment?.c||0,
        started:ord?.started||0,pending:ord?.pending||0,paid:receipts?.paid||0,cohort_paid:ord?.paid||0,failed:ord?.failed||0,revenue_kobo:receipts?.revenue_kobo||0};
    }catch{}
    return response({orders:orders||{},students:students?.count||0,products:products?.count||0,mentorship:mentorship?.count||0,recent_orders:recent?.results||[],abandoned:abandoned?.results||[],funnel,admin_email:user.email});
  }catch{return response({error:'admin_unavailable'},503)}
};
