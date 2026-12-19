export const DEBBIE_SLUG='debbie-digital-15-courses';
export const DEBBIE_KOBO=300000;
export const DEBBIE_LIBRARY_URL='https://digital-training.pages.dev/debbie/library/';
export const isDebbieLibrary=p=>p?.slug===DEBBIE_SLUG&&p.type==='course'&&p.resource_url===DEBBIE_LIBRARY_URL;
export async function debbieMaterials(env){
 try{
  const config=await env.DB.prepare('SELECT manifest FROM debbie_offer_config WHERE id=1').first();
  const rows=JSON.parse(config?.manifest||'null');
  if(!Array.isArray(rows)||rows.length!==15)return null;
  const unique=new Set();
  for(const row of rows){
    if(!row||typeof row.name!=='string'||!row.name.trim()||row.name.length>100||typeof row.url!=='string')return null;
    const u=new URL(row.url);
    if(u.origin!=='https://drive.google.com'||u.username||u.password||u.search||u.hash||!/^\/drive\/folders\/[a-zA-Z0-9_-]+$/.test(u.pathname)||unique.has(u.href))return null;
    unique.add(u.href);
  }
  return rows;
 }catch{return null}
}
export async function debbieReady(env){
 try{
  if(!env.RESEND_API_KEY||!env.EMAIL_FROM)return false;
  const gate=await env.DB.prepare('SELECT enabled FROM debbie_offer_config WHERE id=1').first();
  return Number(gate?.enabled)===1&&!!(await debbieMaterials(env));
 }catch{return false}
}
