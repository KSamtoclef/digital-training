import {response,sameOrigin,effectiveCoursePrice,DECEMBER_VIDEO_RESOURCE,DECEMBER_VIDEO_SLUG} from '../../../lib/academy.js';
import {getAdmin} from '../../../lib/admin-auth.js';
const allowedTypes=['course','ebook','mentorship'];
const allowedStatuses=['draft','published','paused'];
const slugOk=s=>typeof s==='string'&&/^[a-z0-9-]{3,80}$/.test(s);
const allowedUrl=u=>!u || (typeof u === 'string' && u.length<2000 &&
  (/^https:\/\/drive\.google\.com\//.test(u)||/^https:\/\/t\.me\//.test(u)));
async function permitted(request,env){
  return Boolean(await getAdmin(request,env));
}
export const onRequestGet=async({request,env})=>{
  if(!(await permitted(request,env)))return response({error:'forbidden'},403);
  const rows=await env.DB.prepare(
    "SELECT p.id,p.slug,p.name,p.description,p.type,p.price_kobo,p.currency,p.status,p.resource_url,p.created_at,"+
    "(SELECT COUNT(*) FROM orders o WHERE o.product_id=p.id AND o.status='paid' AND lower(o.buyer_email) NOT LIKE '%@example.com') AS sold_count,"+
    "(SELECT COALESCE(SUM(o.amount_kobo),0) FROM orders o WHERE o.product_id=p.id AND o.status='paid' AND lower(o.buyer_email) NOT LIKE '%@example.com') AS revenue_kobo,"+
    "(SELECT MAX(o.paid_at) FROM orders o WHERE o.product_id=p.id AND o.status='paid' AND lower(o.buyer_email) NOT LIKE '%@example.com') AS last_sold "+
    "FROM products p ORDER BY p.created_at DESC LIMIT 60"
  ).all();
  return response({products:(rows.results||[]).map(p=>({...p,effective_price_kobo:effectiveCoursePrice(p)}))});
};
export const onRequestPost=async({request,env})=>{
  if(!sameOrigin(request,env))return response({error:'invalid_origin'},403);
  if(!(await permitted(request,env)))return response({error:'forbidden'},403);
  let body;
  try{body=await request.json()}catch{return response({error:'invalid_request'},400)}
  if(!body||!['create','update'].includes(body.action))return response({error:'invalid_action'},400);
  const id=String(body.id||'');
  const slug=String(body.slug||'').trim();
  const name=String(body.name||'').trim();
  const description=String(body.description||'').trim();
  const type=String(body.type||'');
  const status=String(body.status||'draft');
  const price=Number(body.price_kobo);
  const link=String(body.resource_url||'').trim();
  if(!slugOk(slug)||name.length<5||name.length>160||description.length>1500||
     !allowedTypes.includes(type)||!allowedStatuses.includes(status)||
     !Number.isSafeInteger(price)||price<0||price>1000000000||!(allowedUrl(link)||(slug===DECEMBER_VIDEO_SLUG&&type==='ebook'&&link===DECEMBER_VIDEO_RESOURCE)))
    return response({error:'invalid_product'},400);
  try{
    if(body.action==='create'){
      await env.DB.prepare(
        "INSERT INTO products(id,slug,name,description,type,price_kobo,currency,status,resource_url) VALUES(?,?,?,?,?,?,'NGN',?,?)"
      ).bind(crypto.randomUUID(),slug,name,description,type,price,status,link||null).run();
    }else{
      if(!id||id.length>100)return response({error:'invalid_id'},400);
      const existing=await env.DB.prepare('SELECT id,type FROM products WHERE id=?').bind(id).first();
      if(!existing)return response({error:'not_found'},404);
      await env.DB.prepare(
        "UPDATE products SET slug=?,name=?,description=?,type=?,price_kobo=?,status=?,resource_url=?,updated_at=datetime('now') WHERE id=?"
      ).bind(slug,name,description,type,price,status,link||null,id).run();
    }
    return response({ok:true});
  }catch{return response({error:'save_failed',message:'Unable to save. Check slug uniqueness and try again.'},409)}
};
