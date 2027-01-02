const HASH="03cbfedbf48418f3dcf59a3378bfe7e434cd26581a78c42e7b07f8fcfc8acc3e";
const KIND="checkout-30m-v1";
async function sha(s){const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("")}
function esc(s){return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;")}
const OFFERS={
 academy:{label:"Clef Digital Academy, 23 courses",product:"23 courses",price:"3,500",amount:350000,url:"https://clefdigitaltraining.com/payment/"},
 digitalclef:{label:"Digital Clef, 23 courses",product:"23 courses",price:"3,500",amount:350000,url:"https://digital-clef-git.pages.dev/payment/"},
 skillnaija:{label:"Clef Skill Naija, 15 courses",product:"15 courses",price:"3,000",amount:300000,url:"https://skillnaija.clefdigitaltraining.com/payments"},
 dummy:{label:"14 courses",product:"14 courses",price:"2,500",amount:250000,url:"https://digital-training.pages.dev/payment/?offer=skillspark&src=dummylightsales"},
 fourteen:{label:"14 courses",product:"14 courses",price:"2,500",amount:250000,url:"https://digital-training.pages.dev/payment?offer=skillspark"}
};
function message(email,name,offerKey){
 const o=OFFERS[offerKey];
 const subject=name?`${name}, your ${o.product} are waiting`:`Your ${o.product} are waiting`;
 const greet=name?`Hello ${name},`:"Hello there,";
 const text=`${greet}\n\nThis is Clef Digital Training.\n\nYou started getting the ${o.product}, but your payment is not completed yet.\n\nDo you have any question before you pay? Just reply to this email. I will answer you.\n\n${o.label} - ₦${o.price}\nOne payment. Learn on your phone. Lifetime access.\n\nComplete your payment here:\n${o.url}\n\nAfter payment, your courses will open with your payment email.\n\nJanuary promo closes Jan 4, 11:59pm WAT. Price goes up after. Start today.\n\nClef Digital Training`;
 const html=`<!doctype html><html><body style="margin:0;padding:24px;background:#ffffff;color:#111111;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.55"><div style="max-width:560px;margin:0 auto"><p>${esc(greet)}</p><p>This is Clef Digital Training.</p><p>You started getting the ${o.product}, but your payment is not completed yet.</p><p>Do you have any question before you pay? Just reply to this email. I will answer you.</p><p><strong>${esc(o.label)} - ₦${o.price}</strong><br>One payment. Learn on your phone. Lifetime access.</p><p><strong>Complete your payment here:</strong><br><a href="${o.url}">${o.url}</a></p><p>After payment, your courses will open with your payment email.</p><p>January promo closes Jan 4, 11:59pm WAT. Price goes up after. Start today.</p><p>Clef Digital Training</p></div></body></html>`;
 return {from:"Clef Digital Training <admin@clefdigitaltraining.com>",to:[email],reply_to:"admin@clefdigitaltraining.com",subject,html,text,headers:{"List-Unsubscribe":"<mailto:admin@clefdigitaltraining.com?subject=STOP>"}};
}
export async function onRequestPost({request,env}){
 const auth=request.headers.get("authorization")||"";
 if(await sha(auth.replace("Bearer ",""))!==HASH)return Response.json({error:"unauthorized"},{status:401});
 if(!env.DB||!env.RESEND_API_KEY)return Response.json({error:"not_configured"},{status:503});
 const body=await request.json().catch(()=>({}));
 const action=body.action||"status";
 if(action==="status"){
   const r=await env.DB.prepare("SELECT status,COUNT(*) c FROM email_outbox WHERE kind=? GROUP BY status").bind(KIND).all();
   return Response.json({ok:true,kind:KIND,counts:r.results||[]});
 }
 if(action!=="broadcast"||!Array.isArray(body.items))return Response.json({error:"bad_action"},{status:400});
 // Recheck inside send: paid/refunded same email+amount (shared DB), opt-outs, ledger duplicates
 const paidRes=await env.DB.prepare("SELECT lower(buyer_email) e, amount_kobo a FROM orders WHERE status IN ('paid','refunded') AND buyer_email IS NOT NULL").all();
 const paid=new Set((paidRes.results||[]).map(r=>r.e+"|"+r.a));
 const optRes=await env.DB.prepare("SELECT lower(email) e FROM email_recovery_optouts").all();
 const opt=new Set((optRes.results||[]).map(r=>r.e));
 const ledRes=await env.DB.prepare("SELECT kind,lower(recipient) e FROM email_outbox WHERE kind LIKE ? AND status IN ('queued','sent')").bind(KIND+"-%").all();
 const led=new Set((ledRes.results||[]).map(r=>r.e+"|"+r.kind));
 const seen=new Set(); const items=[]; const skipped={paid_refunded:0,optout:0,ledger:0,duplicate:0,invalid:0};
 for(const it of body.items){
   const email=String(it.email||"").toLowerCase().trim(); const offer=it.offer;
   if(!OFFERS[offer]||!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)){skipped.invalid++;continue;}
   if(seen.has(email)){skipped.duplicate++;continue;} seen.add(email);
   if(opt.has(email)){skipped.optout++;continue;}
   if(led.has(email+"|"+KIND+"-"+offer)){skipped.ledger++;continue;}
   if(paid.has(email+"|"+OFFERS[offer].amount)){skipped.paid_refunded++;continue;}
   items.push({id:crypto.randomUUID(),email,name:it.first_name||null,offer,date:it.checkout_date||null});
 }
 const byOffer={},byDate={},byDateOffer={};
 for(const x of items){byOffer[x.offer]=(byOffer[x.offer]||0)+1;byDate[x.date]=(byDate[x.date]||0)+1;const k=x.date+"|"+x.offer;byDateOffer[k]=(byDateOffer[k]||0)+1;}
 for(let i=0;i<items.length;i+=50){
   const chunk=items.slice(i,i+50);
   await env.DB.batch(chunk.map(x=>env.DB.prepare("INSERT INTO email_outbox(id,kind,recipient,status) VALUES(?,?,?,'queued')").bind(x.id,KIND+'-'+x.offer,x.email)));
 }
 let sent=0,failed=0; const errors=[]; const sentByOffer={},failedByOffer={},sentByDate={},failedByDate={};
 for(let i=0;i<items.length;i+=100){
   const batch=items.slice(i,i+100); let ok=false;
   try{
     const r=await fetch("https://api.resend.com/emails/batch",{method:"POST",headers:{Authorization:"Bearer "+env.RESEND_API_KEY,"Content-Type":"application/json"},body:JSON.stringify(batch.map(x=>message(x.email,x.name,x.offer)))});
     const detail=(await r.text()).slice(0,500); ok=r.ok;
     if(!ok)errors.push({batch_start:i,status:r.status,body:detail});
   }catch(e){errors.push({batch_start:i,error:String(e&&e.message||e)})}
   if(ok){sent+=batch.length;for(const x of batch){sentByOffer[x.offer]=(sentByOffer[x.offer]||0)+1;sentByDate[x.date]=(sentByDate[x.date]||0)+1;}
     await env.DB.batch(batch.map(x=>env.DB.prepare("UPDATE email_outbox SET status='sent',delivered_at=datetime('now') WHERE id=?").bind(x.id)));}
   else{failed+=batch.length;for(const x of batch){failedByOffer[x.offer]=(failedByOffer[x.offer]||0)+1;failedByDate[x.date]=(failedByDate[x.date]||0)+1;}
     await env.DB.batch(batch.map(x=>env.DB.prepare("UPDATE email_outbox SET status='failed' WHERE id=?").bind(x.id)));}
 }
 const verify=await env.DB.prepare("SELECT status,COUNT(*) c FROM email_outbox WHERE kind=? GROUP BY status").bind(KIND).all();
 return Response.json({ok:failed===0,kind:KIND,submitted:body.items.length,eligible:items.length,skipped,eligible_by_offer:byOffer,eligible_by_date:byDate,eligible_by_date_offer:byDateOffer,sent,sent_by_offer:sentByOffer,sent_by_date:sentByDate,failed,failed_by_offer:failedByOffer,failed_by_date:failedByDate,errors,verify:verify.results||[]});
}
