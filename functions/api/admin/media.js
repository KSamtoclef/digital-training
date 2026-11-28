import {response,sameOrigin} from '../../../lib/academy.js';
import {getAdmin} from '../../../lib/admin-auth.js';

const cleanItem=x=>{
  let image=String(x?.image||'').trim();
  if(!/^(https?:\/\/\S{1,500}|\/?[A-Za-z0-9._\-\/]{1,300})$/.test(image))return null;
  if(!/^https?:/i.test(image)&&!image.startsWith('/'))image='/'+image;
  const caption=String(x?.caption||'').trim().slice(0,160);
  const label=String(x?.label||'').trim().slice(0,160);
  return {image,caption,label};
};

export const onRequestGet=async({request,env})=>{
  if(!await getAdmin(request,env))return response({error:'forbidden'},403);
  let items=[];
  try{
    const rows=await env.DB.prepare('SELECT image,caption,label FROM site_media ORDER BY sort').all();
    items=(rows.results||[]).map(r=>({image:r.image,caption:r.caption||'',label:r.label||''}));
  }catch{}
  return response({items});
};

export const onRequestPost=async({request,env})=>{
  if(!sameOrigin(request,env))return response({error:'invalid_origin'},403);
  if(!await getAdmin(request,env))return response({error:'forbidden'},403);
  let body;try{body=await request.json()}catch{return response({error:'invalid_json'},400)}
  if(!Array.isArray(body?.items)||body.items.length>24)return response({error:'invalid_request'},400);
  const items=[];
  for(const x of body.items){
    const item=cleanItem(x);
    if(!item)return response({error:'invalid_image',index:items.length},400);
    items.push(item);
  }
  try{
    await env.DB.batch([
      env.DB.prepare('DELETE FROM site_media'),
      ...items.map((x,i)=>env.DB.prepare(
        'INSERT INTO site_media(sort,image,caption,label) VALUES(?,?,?,?)'
      ).bind(i+1,x.image,x.caption,x.label))
    ]);
    return response({ok:true,count:items.length});
  }catch{return response({error:'save_failed'},500)}
};
