const CHANNEL='@clefdigital1';
const SITE='https://digital-training.pages.dev/';
const ALLOWED_HOURS=new Set([8,13,19]); // UTC: 9am, 2pm, 8pm WAT.

export async function publishScheduled(env, scheduledTime, send=fetch){
  if(!env.TELEGRAM_BOT_TOKEN || !env.POSTS)return {status:'not_configured'};
  const timestamp=new Date(scheduledTime);
  if(!ALLOWED_HOURS.has(timestamp.getUTCHours())||timestamp.getUTCMinutes()!==0)return {status:'outside_schedule'};
  const slot=timestamp.toISOString().slice(0,13);
  // Atomically reserve one post per scheduled slot. Never retry an ambiguous external delivery automatically.
  const post=await env.POSTS.prepare("UPDATE post_queue SET status='sending',slot=?,attempted_at=datetime('now') WHERE id=(SELECT id FROM post_queue WHERE status='queued' ORDER BY id LIMIT 1) AND NOT EXISTS(SELECT 1 FROM post_queue WHERE slot=?) RETURNING id,kind,media_url,caption").bind(slot,slot).first();
  if(!post)return {status:'empty_or_already_processed'};
  let album=null;
  if(post.media_url?.startsWith('[')){
    try{const members=JSON.parse(post.media_url);if(Array.isArray(members)&&members.length>=2&&members.length<=3&&members.every(x=>['photo','video'].includes(x.type)&&typeof x.media==='string'&&x.media.startsWith(SITE)))album=members}catch{}
    if(!album){await env.POSTS.prepare("UPDATE post_queue SET status='failed' WHERE id=? AND status='sending'").bind(post.id).run();return {status:'invalid_album',post_id:post.id}}
  }
  const method=album?'sendMediaGroup':post.kind==='photo'?'sendPhoto':post.kind==='video'?'sendVideo':'sendMessage';
  const button={inline_keyboard:[[{text:'Get the YouTube course →',url:SITE}]]};
  const text=post.caption+'\n\n👉 '+SITE;
  // Telegram albums do not support inline keyboards: the clickable CTA is in the first caption.
  const payload={chat_id:CHANNEL,...(album?{}:{reply_markup:button})};
  if(album)payload.media=album.map((x,i)=>({type:x.type,media:x.media,...(i===0?{caption:text}:{})}));
  else if(post.kind==='text')payload.text=text;
  else {payload[post.kind]=post.media_url;payload.caption=text;}
  let messageId;
  try{
    const r=await send('https://api.telegram.org/bot'+env.TELEGRAM_BOT_TOKEN+'/'+method,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(15000)});
    const data=await r.json();
    const first=album?data.result?.[0]:data.result;
    if(!r.ok||!data.ok||!Number.isInteger(first?.message_id))throw Error('telegram_rejected');
    messageId=first.message_id;
  }catch{
    await env.POSTS.prepare("UPDATE post_queue SET status='failed' WHERE id=? AND status='sending'").bind(post.id).run();
    console.error(JSON.stringify({event:'telegram_send_failed',post_id:post.id}));
    return {status:'failed',post_id:post.id};
  }
  await env.POSTS.prepare("UPDATE post_queue SET status='sent',message_id=?,sent_at=datetime('now') WHERE id=? AND status='sending'").bind(messageId,post.id).run();
  console.log(JSON.stringify({event:'telegram_sent',post_id:post.id,message_id:messageId}));
  return {status:'sent',post_id:post.id,message_id:messageId};
}
export default {async scheduled(event,env,ctx){ctx.waitUntil(publishScheduled(env,event.scheduledTime));},async fetch(){return new Response('Not found',{status:404});}};
