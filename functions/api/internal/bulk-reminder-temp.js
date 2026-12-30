// Temporary protected bulk sender 2026-12-30 evening. Delete after use.
const TOKEN_HASH='ce942475422e66333caf1c1df1f67a200438e9dbdfc87ec19204d1fc0f8e5850';
async function sha256(s){const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');}
export const onRequestPost=async({request,env})=>{
  if(await sha256(request.headers.get('x-bulk-key')||'')!==TOKEN_HASH)return Response.json({error:'forbidden'},{status:403});
  const {messages}=await request.json();
  if(!Array.isArray(messages)||!messages.length||messages.length>100)return Response.json({error:'bad_batch'},{status:400});
  const kind='dec30_evening_followup'; const send=[]; let skipped=0;
  for(const m of messages){
    const email=String(m.to[0]).toLowerCase(), amt=m._amt;
    const bad=await env.DB.prepare("SELECT 1 x FROM orders WHERE lower(buyer_email)=? AND amount_kobo=? AND status IN ('paid','refunded') UNION SELECT 1 FROM email_recovery_optouts WHERE lower(email)=? LIMIT 1").bind(email,amt,email).first();
    if(bad){skipped++;continue;}
    const id=kind+':'+email+':'+amt;
    const claim=await env.DB.prepare("INSERT OR IGNORE INTO email_outbox(id,kind,recipient,status) VALUES(?,?,?,'queued')").bind(id,kind,email).run();
    if(!claim.meta?.changes){skipped++;continue;}
    const {_amt,...msg}=m; send.push({id,msg});
  }
  if(!send.length)return Response.json({sent:0,skipped,failed:0});
  const r=await fetch('https://api.resend.com/emails/batch',{method:'POST',headers:{authorization:'Bearer '+env.RESEND_API_KEY,'content-type':'application/json'},body:JSON.stringify(send.map(s=>s.msg))});
  const body=await r.text();
  if(!r.ok){for(const s of send)await env.DB.prepare("UPDATE email_outbox SET status='failed' WHERE id=?").bind(s.id).run();return Response.json({sent:0,skipped,failed:send.length,error:body.slice(0,300)},{status:502});}
  for(const s of send)await env.DB.prepare("UPDATE email_outbox SET status='sent',delivered_at=datetime('now') WHERE id=?").bind(s.id).run();
  return Response.json({sent:send.length,skipped,failed:0});
};
