import {response,sha256} from '../../lib/academy.js';

const PROMO_ORIGIN='https://december-promo.pages.dev';
const PATHS=new Map([['main','/december-promo/digital-training'],['screen','/december-promo/screen']]);
const EVENTS=new Map([['view','promo_view'],['checkout','promo_checkout_click'],['video','promo_video_play']]);
const BOT=/bot|crawl|spider|slurp|curl|wget|python|httpie|headless|lighthouse|phantomjs/i;
export const onRequestPost=async({request,env})=>{
  if(request.headers.get('origin')!==PROMO_ORIGIN)return response({error:'invalid_origin'},403);
  if(!/^text\/plain(?:;|$)/i.test(request.headers.get('content-type')||''))return response({error:'invalid_type'},415);
  const reader=request.body?.getReader();
  if(!reader)return response({error:'invalid_event'},400);
  let value='';
  try{
    const decoder=new TextDecoder();
    let received=0;
    for(;;){
      const part=await reader.read();
      if(part.done)break;
      received+=part.value.byteLength;
      if(received>64){await reader.cancel();return response({error:'oversize'},413);}
      value+=decoder.decode(part.value,{stream:true});
    }
    value+=decoder.decode();
  }catch{return response({error:'invalid_event'},400);}
  const [offer,event,...extra]=value.split(':');
  const path=PATHS.get(offer),kind=EVENTS.get(event);
  if(!path||!kind||extra.length)return response({error:'invalid_event'},400);
  if(BOT.test(request.headers.get('user-agent')||''))return new Response(null,{status:204});
  const day=new Date().toISOString().slice(0,10);
  const ip=request.headers.get('cf-connecting-ip');
  try{
    const bucket=ip?await sha256(ip+'|'+day+'|december-promo'):null;
    const result=await env.DB.prepare('INSERT INTO events(day,kind,slug,ip_hash,bot) VALUES(?,?,?,?,0)').bind(day,kind,path,bucket).run();
    if(result?.success===false)return response({error:'tracking_unavailable'},503);
    return new Response(null,{status:204});
  }catch{return response({error:'tracking_unavailable'},503);}
};
