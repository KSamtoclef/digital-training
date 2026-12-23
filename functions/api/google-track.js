import {response,sha256} from '../../lib/academy.js';
const ORIGINS=new Set(['https://digital-clef-git.pages.dev','https://digital-clef.pages.dev']);
const EVENTS=new Map([['view','view'],['checkout','checkout_click']]);
const BOT=/bot|crawl|spider|slurp|curl|wget|python|httpie|headless|lighthouse|phantomjs/i;
export const onRequestPost=async({request,env})=>{
  if(!ORIGINS.has(request.headers.get('origin')))return response({error:'invalid_origin'},403);
  if(!/^text\/plain(?:;|$)/i.test(request.headers.get('content-type')||''))return response({error:'invalid_type'},415);
  const reader=request.body?.getReader();if(!reader)return response({error:'invalid_event'},400);
  let value='',received=0;const decoder=new TextDecoder();
  try{for(;;){const part=await reader.read();if(part.done)break;received+=part.value.byteLength;if(received>64){await reader.cancel();return response({error:'oversize'},413);}value+=decoder.decode(part.value,{stream:true});}value+=decoder.decode();}catch{return response({error:'invalid_event'},400);}
  const [source,event,...extra]=value.split(':');const kind=EVENTS.get(event);
  if(source!=='google-ads'||!kind||extra.length)return response({error:'invalid_event'},400);
  if(BOT.test(request.headers.get('user-agent')||''))return new Response(null,{status:204});
  const day=new Date().toISOString().slice(0,10),ip=request.headers.get('cf-connecting-ip');
  try{const bucket=ip?await sha256(ip+'|'+day+'|google-ads'):null;
    const result=await env.DB.prepare("INSERT INTO traffic_events(day,source,kind,slug,ip_hash,bot) VALUES(?,'google-ads',?,'/digital-clef',?,0)").bind(day,kind,bucket).run();
    if(result?.success===false)return response({error:'tracking_unavailable'},503);
    return new Response(null,{status:204});}catch{return response({error:'tracking_unavailable'},503);}
};
