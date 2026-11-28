import {response,sameOrigin,emailAddress} from '../../../lib/academy.js';
import {getAdmin} from '../../../lib/admin-auth.js';
const KEYS=['telegram_channel_url','telegram_personal_url','contact_email','whatsapp_url','course_deadline','mentor_deadline','bf_start','bf_end','bf_price_kobo'];
const urlKeys=['telegram_channel_url','telegram_personal_url','whatsapp_url'];
function valid(key,value){
  const v=String(value??'').trim();
  if(v.length>500)return null;
  if(v===''||v===null)return '';
  if(key==='bf_price_kobo')return /^\d{1,10}$/.test(v)?v:'';
  if(key==='course_deadline'||key==='mentor_deadline'||key==='bf_start'||key==='bf_end'){
    if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v))return null;
    return v+':00+01:00';
  }
  if(urlKeys.includes(key)){
    if(key==='whatsapp_url'){
      if(!/^https:\/\/wa\.me\/[0-9]{7,15}$/.test(v))return null;
      return v;
    }
    if(!/^https:\/\/t\.me\/[A-Za-z0-9_\-\/+]{1,480}$/.test(v))return null;
    return v;
  }
  if(key==='contact_email')return emailAddress(v);
  return null;
}
export const onRequestGet=async({request,env})=>{
  if(!await getAdmin(request,env))return response({error:'forbidden'},403);
  const out={};for(const k of KEYS)out[k]='';
  try{
    const rows=await env.DB.prepare('SELECT key,value FROM site_settings WHERE key IN ('+KEYS.map(()=>'?').join(',')+')').bind(...KEYS).all();
    for(const r of rows.results||[])out[r.key]=r.value;
  }catch{}
  return response({settings:out});
};
export const onRequestPost=async({request,env})=>{
  if(!sameOrigin(request,env))return response({error:'invalid_origin'},403);
  if(!await getAdmin(request,env))return response({error:'forbidden'},403);
  let body;try{body=await request.json()}catch{return response({error:'invalid_json'},400)}
  const input=body?.settings;
  if(!input||typeof input!=='object')return response({error:'invalid_request'},400);
  const clean={};
  for(const key of KEYS){
    if(!(key in input))continue;
    const v=valid(key,input[key]);
    if(v===null)return response({error:'invalid_value',key},400);
    clean[key]=v;
  }
  if(!Object.keys(clean).length)return response({error:'nothing_to_save'},400);
  try{
    for(const [key,value] of Object.entries(clean)){
      await env.DB.prepare(
        "INSERT INTO site_settings(key,value,updated_at) VALUES(?,?,datetime('now')) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at"
      ).bind(key,value).run();
    }
    return response({ok:true});
  }catch{return response({error:'save_failed'},500)}
};
