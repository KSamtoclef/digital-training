import {response,sha256} from '../../lib/academy.js';
// One source per site/entry point: a visit is counted in exactly one
// workspace. Origin is checked per source so a snippet cannot write
// into another site's workspace.
const SOURCE_ORIGINS={
  'digital-clef':['https://digital-clef-git.pages.dev','https://digital-clef.pages.dev'],
  'openai-ads':['https://digital-clef-git.pages.dev','https://digital-clef.pages.dev'],
  'voice-for-nigeria':['https://voicefornigeria.com'],
  'digital-training':['https://digital-training.pages.dev'],
  'december-promo':['https://december-promo.pages.dev']
};
const SOURCE_SLUGS={'digital-clef':'/digital-clef','openai-ads':'/digital-clef','voice-for-nigeria':'/voice-for-nigeria','digital-training':'/digital-training','december-promo':'/december-promo'};
const EVENTS=new Map([['view','view'],['checkout','checkout_click'],['heartbeat','heartbeat']]);
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const BOT=/bot|crawl|spider|slurp|curl|wget|python|httpie|headless|lighthouse|phantomjs/i;
export const onRequestPost=async({request,env})=>{
  const origin=request.headers.get('origin');
  if(!Object.values(SOURCE_ORIGINS).flat().includes(origin))return response({error:'invalid_origin'},403);
  if(!/^text\/plain(?:;|$)/i.test(request.headers.get('content-type')||''))return response({error:'invalid_type'},415);
  const reader=request.body?.getReader();if(!reader)return response({error:'invalid_event'},400);
  let value='',received=0;const decoder=new TextDecoder();
  try{for(;;){const part=await reader.read();if(part.done)break;received+=part.value.byteLength;if(received>128){await reader.cancel();return response({error:'oversize'},413);}value+=decoder.decode(part.value,{stream:true});}value+=decoder.decode();}catch{return response({error:'invalid_event'},400);}
  const [source,event,visitorId,...extra]=value.split(':');const kind=EVENTS.get(event);
  if(!SOURCE_ORIGINS[source]||!SOURCE_ORIGINS[source].includes(origin)||!kind||extra.length||(visitorId!==undefined&&!UUID.test(visitorId)))return response({error:'invalid_event'},400);
  if(kind==='heartbeat'&&!visitorId)return response({error:'invalid_event'},400);
  if(BOT.test(request.headers.get('user-agent')||''))return new Response(null,{status:204});
  const day=new Date().toISOString().slice(0,10),ip=request.headers.get('cf-connecting-ip');
  try{
    // visitor_id is a random device UUID from localStorage. Only its hash is
    // stored, so repeat tabs/heartbeats from one device count once.
    const visitorHash=visitorId?await sha256(visitorId+'|'+source):null;
    if(kind==='heartbeat'){
      const result=await env.DB.prepare("INSERT INTO traffic_presence(source,visitor_hash,last_seen) VALUES(?,?,datetime('now')) ON CONFLICT(source,visitor_hash) DO UPDATE SET last_seen=excluded.last_seen").bind(source,visitorHash).run();
      if(result?.success===false)return response({error:'tracking_unavailable'},503);
      return new Response(null,{status:204});
    }
    const bucket=visitorHash||(ip?await sha256(ip+'|'+day+'|'+source):null);
    const statements=[env.DB.prepare("INSERT INTO traffic_events(day,source,kind,slug,ip_hash,bot) VALUES(?,?,?,?,?,0)").bind(day,source,kind,SOURCE_SLUGS[source],bucket)];
    if(visitorHash)statements.push(env.DB.prepare("INSERT INTO traffic_presence(source,visitor_hash,last_seen) VALUES(?,?,datetime('now')) ON CONFLICT(source,visitor_hash) DO UPDATE SET last_seen=excluded.last_seen").bind(source,visitorHash));
    const results=await env.DB.batch(statements);
    if(results.some(result=>result?.success===false))return response({error:'tracking_unavailable'},503);
    return new Response(null,{status:204});
  }catch{return response({error:'tracking_unavailable'},503);}
};
