import {DEBBIE_LIBRARY_URL,isDebbieLibrary} from './debbie.js';
import {isSkillSparkOrder} from './skillspark.js';
// Server-only payment/auth helpers. No Paystack or email secrets belong in the browser.
export const SITE = 'https://voicefornigeria.com';
// The December course offer runs through Tuesday 15 December, Lagos time.
export const COURSE_OFFER_END = Date.parse('2026-12-16T00:00:00+01:00');
export const MENTOR_REGULAR_PRICE_KOBO = 10000000;
// The AI guide offer ends at 11 am Sunday 13 December, Lagos time. Never reset it per visitor.
export const GUIDE_OFFER_END = Date.parse('2027-01-01T00:00:00+01:00');
export const GUIDE_OFFER_PRICE_KOBO = 200000;
export const GUIDE_REGULAR_PRICE_KOBO = 1000000;
export const CLEF_DIRECT_PAYMENT_KOBO = 200000;export const SKILLSPARK_PAYMENT_KOBO = 250000;
export const isClefDirectPayment = (order, reference) => order?.slug==='ai-digital-marketing-guide' && ((Number(order.amount_kobo)===200000 && /^dtg-c1e2[a-f0-9]{26}$/.test(reference)) || ([200000,250000].includes(Number(order.amount_kobo)) && /^dtg-c1e3[a-f0-9]{26}$/.test(reference)) || ([150000,250000].includes(Number(order.amount_kobo)) && /^dtg-c1ef[a-f0-9]{26}$/.test(reference)));
export const clefBonusUrlFor = (order, reference) => order?.slug==='ai-digital-marketing-guide' && Number(order?.amount_kobo)===200000 && /^dtg-c1e2[a-f0-9]{26}$/.test(reference)
  ? 'https://drive.google.com/drive/folders/1fRyOBKai5g_z-KKyCMHUUBFIJ3fVWeH7' : null;
export function guideOfferDetails(now=Date.now()) {
  return {
    regular_price_kobo: GUIDE_REGULAR_PRICE_KOBO,
    offer_price_kobo: GUIDE_OFFER_PRICE_KOBO,
    offer_ends_at: new Date(GUIDE_OFFER_END).toISOString(),
    offer_active: now < GUIDE_OFFER_END
  };
}
export const DECEMBER_VIDEO_SLUG='december-ai-video';
export const DECEMBER_VIDEO_END=Date.parse('2027-01-01T00:00:00+01:00');
export const DECEMBER_VIDEO_RESOURCE='https://voicefornigeria.com/api/december-download';
export function decemberVideoOfferDetails(now=Date.now()){
 return {regular_price_kobo:2000000,offer_price_kobo:300000,offer_ends_at:new Date(DECEMBER_VIDEO_END).toISOString(),offer_active:now<DECEMBER_VIDEO_END};
}
export const isDecemberVideoResource=item=>item?.slug===DECEMBER_VIDEO_SLUG&&item.type==='ebook'&&item.resource_url===DECEMBER_VIDEO_RESOURCE;
export function effectiveCoursePrice(item, now=Date.now()) {
 if(item.slug===DECEMBER_VIDEO_SLUG)return now<DECEMBER_VIDEO_END?300000:2000000;
  const stored=Number(item.price_kobo);
  if(item.slug==='ai-digital-marketing-guide')return now<GUIDE_OFFER_END?GUIDE_OFFER_PRICE_KOBO:GUIDE_REGULAR_PRICE_KOBO;
  if(item.slug==='youtube-automation')return now>=COURSE_OFFER_END?stored:150000;
  if(item.slug==='youtube-automation-mentorship')return 1500000;
  return stored;
}

export const response = (value, status = 200) => new Response(JSON.stringify(value), {
  status,
  headers: {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer'
  }
});

export const emailAddress = value => {
  if (typeof value !== 'string') return null;
  const clean = value.trim().toLowerCase();
  return clean.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean) ? clean : null;
};

export const randomToken = (size = 32) => Array.from(crypto.getRandomValues(new Uint8Array(size)),
  x => x.toString(16).padStart(2,'0')).join('');

export async function sha256(value) {
  const raw = new TextEncoder().encode(value);
  const data = await crypto.subtle.digest('SHA-256', raw);
  return Array.from(new Uint8Array(data), x => x.toString(16).padStart(2,'0')).join('');
}

export const siteOrigin = env => {
  const origin = String(env.SITE_ORIGIN || SITE).replace(/\/$/,'');
  if (!origin.startsWith('https://')) throw Error('invalid_site_origin');
  return origin;
};

export const sameOrigin = (request, env) => {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try {
    const o = new URL(origin).origin;
    // Accept the canonical site origin AND whatever host actually served this
    // request (digital-training.pages.dev must work like voicefornigeria.com).
    return o === new URL(siteOrigin(env)).origin || o === new URL(request.url).origin;
  }
  catch { return false; }
};

export function ready(env) {
  const test = env.PAYSTACK_MODE === 'test' && String(env.PAYSTACK_SECRET_KEY||'').startsWith('sk_test_');
  const live = env.PAYSTACK_MODE === 'live'
    && env.LIVE_PAYMENTS_APPROVED === 'true'
    && String(env.PAYSTACK_SECRET_KEY||'').startsWith('sk_live_');
  // Purchase-confirmation email is optional (Paystack already receipts buyers);
  // buyers are handed their resource instantly via /api/access after verification.
  return Boolean(
    env.DB && env.CHECKOUT_ENABLED === 'true' &&
    env.COURSE_DELIVERY_READY === 'true' &&
    (test || live)
  );
}

export const isDriveUrl = u => typeof u === 'string' && /^https:\/\/drive\.google\.com\//.test(u);
export const isTelegramUrl = u => typeof u === 'string' && /^https:\/\/t\.me\//.test(u);

// Course/ebook deliveries must be Google Drive; mentorship delivers via Telegram.
export const SCREEN_LIBRARY_URL='https://digital-training.pages.dev/screen/library/';
export const isScreenLibrary=item=>item?.slug==='screen-youtube-18'&&item.type==='course'&&item.resource_url===SCREEN_LIBRARY_URL;
export function deliveryUrlFor(item, reference='') {
  if(isScreenLibrary(item))return SCREEN_LIBRARY_URL;
  if(isDebbieLibrary(item))return DEBBIE_LIBRARY_URL;
  if (!item || !item.resource_url) return null;
  if(isDecemberVideoResource(item))return DECEMBER_VIDEO_RESOURCE+(/^(?:dtg|cda)-[a-f0-9]{30}$/.test(reference)?'?reference='+encodeURIComponent(reference):'');
  if (item.type === 'mentorship') return isTelegramUrl(item.resource_url) ? item.resource_url : null;
  return isDriveUrl(item.resource_url) ? item.resource_url : null;
}

// Mentorship needs no per-product delivery link: after payment the buyer is
// sent to Telegram to message us. Fallback order: product link -> personal -> channel.
export async function mentorshipTarget(env, item) {
  if (item && isTelegramUrl(item.resource_url)) return item.resource_url;
  try {
    const rows = await env.DB.prepare(
      "SELECT key,value FROM site_settings WHERE key IN ('telegram_personal_url','telegram_channel_url')"
    ).all();
    for (const k of ['telegram_personal_url','telegram_channel_url']) {
      const hit = (rows.results||[]).find(r => r.key === k);
      const v = String(hit?.value || '').trim();
      if (isTelegramUrl(v)) return v;
    }
  } catch {}
  return null;
}

export async function paystack(env, path, init = {}) {
  const key = String(env.PAYSTACK_SECRET_KEY || '').trim();
  const rsp = await fetch('https://api.paystack.co' + path, {
    ...init,
    headers: {
      authorization: 'Bearer ' + key,
      'content-type': 'application/json',
      ...(init.headers||{})
    },
    redirect: 'manual'
  });
  if (rsp.status >= 300 && rsp.status < 400) throw Error('payment_provider_redirect');
  const json0 = await rsp.json().catch(()=>null);
  if (!rsp.ok) {
    const detail = String(json0?.message || JSON.stringify(json0||{})||'').slice(0,160);
    throw Error('payment_provider_unavailable:' + rsp.status + ' ' + detail);
  }
  const json = json0 || {};
  if (!json.status) throw Error('payment_provider_rejected:' + String(json.message || '').slice(0, 140));
  return json.data;
}

export async function sendMail(env, email, subject, html, idempotencyKey) {
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) throw Error('mail_not_configured');
  const result = await fetch('https://api.resend.com/emails',{
    method:'POST',
    signal:AbortSignal.timeout(10000),
    headers:{
      authorization:'Bearer ' + env.RESEND_API_KEY,
      'content-type':'application/json',
      ...(idempotencyKey?{'Idempotency-Key':idempotencyKey}:{})
    },
    body:JSON.stringify({
      from:env.EMAIL_FROM,
      to:[email],
      subject,
      html
    })
  });
  if (!result.ok) throw Error('mail_delivery_failed');
}

export const escapeHtml = v => String(v).replace(/[&<>"']/g, c => ({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
})[c]);

export function readSessionToken(request) {
  const cookie = request.headers.get('cookie')||'';
  const prefix='dt_session=';
  return cookie.split(';').map(s=>s.trim()).find(s=>s.startsWith(prefix))?.slice(prefix.length)||null;
}

export async function getSession(request,env){
  const token=readSessionToken(request);
  if(!token || !/^[a-f0-9]{64}$/.test(token) || !env.DB) return null;
  const hash=await sha256(token);
  const student=await env.DB.prepare(
    "SELECT s.id,s.email,s.display_name FROM student_sessions t JOIN students s ON s.id=t.student_id WHERE t.token_hash=? AND t.expires_at > datetime('now')"
  ).bind(hash).first();
  return student||null;
}

export const cookie = (token, seconds) =>
  'dt_session='+(token||'')+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+seconds;

export async function verifyAndFulfill(env, reference){
  if(!env.DB || !env.PAYSTACK_SECRET_KEY || !/^[a-zA-Z0-9.\-=]{8,90}$/.test(reference||'')){
    throw Error('payment_unavailable');
  }
  const order=await env.DB.prepare(
    "SELECT reference,product_id,buyer_email,amount_kobo,currency,status FROM orders WHERE reference=?"
  ).bind(reference).first();
  if(!order) return {status:'not_found'};
  if(order.status==='refunded')return {status:'revoked'};
  const data=await paystack(env, '/transaction/verify/'+encodeURIComponent(reference),{signal:AbortSignal.timeout(10000)});
  if(data.status !== 'success'){
    // Record only the provider's observed state; do not change fulfillment eligibility.
    const observed=['abandoned','failed','ongoing','pending','processing','queued','reversed'].includes(data.status)?data.status:'unknown';
    if(data.reference===order.reference && Number(data.amount)===Number(order.amount_kobo) && data.currency===order.currency){
      await env.DB.prepare("INSERT INTO payment_provider_checks(reference,provider_status,checked_at) VALUES(?,?,datetime('now')) ON CONFLICT(reference) DO UPDATE SET provider_status=excluded.provider_status,checked_at=excluded.checked_at").bind(reference,observed).run().catch(()=>{});
    }
    const verified=data.reference===order.reference && Number(data.amount)===Number(order.amount_kobo) && data.currency===order.currency;
    return {status:'pending',provider_status:verified?observed:'unknown'};
  }
  if(data.reference!==order.reference ||
    Number(data.amount)!==Number(order.amount_kobo) ||
    data.currency!==order.currency ||
    emailAddress(data.customer?.email)!==order.buyer_email ||
    (env.PAYSTACK_MODE==='test' && data.domain!=='test') ||
    (env.PAYSTACK_MODE==='live' && data.domain!=='live')
  ) throw Error('payment_mismatch');

  const studentId=crypto.randomUUID();
  const enrollmentId=crypto.randomUUID();
  const batchRes=await env.DB.batch([
    env.DB.prepare(
      "INSERT INTO students (id,email) VALUES(?,?) ON CONFLICT(email) DO NOTHING"
    ).bind(studentId,order.buyer_email),
    env.DB.prepare(
      "UPDATE orders SET status='paid',paid_at=COALESCE(paid_at,datetime('now')),provider_transaction_id=? WHERE reference=? AND status IN ('pending','paid','failed')"
    ).bind(String(data.id||''),reference),
    env.DB.prepare(
      "INSERT INTO enrollments(id,student_id,product_id,order_reference) SELECT ?,s.id,o.product_id,o.reference FROM students s JOIN orders o ON o.buyer_email=s.email WHERE o.reference=? AND o.status='paid' ON CONFLICT(order_reference) DO NOTHING"
    ).bind(enrollmentId,reference),
    env.DB.prepare(
      "INSERT INTO email_outbox(id,kind,recipient,related_reference,status) SELECT ?,'purchase_access',buyer_email,reference,'queued' FROM orders WHERE reference=? AND status='paid' ON CONFLICT DO NOTHING"
    ).bind('purchase:'+reference,reference)
  ]);
  // Initialization may have failed locally before Paystack confirmed payment.
  // A refund recorded during verification must still prevent fulfillment.
  const fulfilled=await env.DB.prepare("SELECT status FROM orders WHERE reference=?").bind(reference).first();
  if(!fulfilled)return {status:'not_found'};
  if(fulfilled.status!=='paid')return {status:fulfilled.status==='refunded'?'revoked':'pending'};
  await env.DB.prepare("INSERT INTO payment_provider_checks(reference,provider_status,checked_at) VALUES(?,'success',datetime('now')) ON CONFLICT(reference) DO UPDATE SET provider_status='success',checked_at=excluded.checked_at").bind(reference).run().catch(()=>{});
  const enrolledFirstTime=Boolean(batchRes?.[2]?.meta?.changes);
  if(enrolledFirstTime&&!reference.startsWith('dtg-db15')){try{await fireOpenAIConversion(env,order)}catch{}}
  return {status:'paid',reference,provider_mode:data.domain==='live'?'live':'other'};
}

// OpenAI Ads Conversions API (server-side). Dormant until OPENAI_CONVERSION_KEY is set.
export async function fireOpenAIConversion(env,order){
  const key=String(env.OPENAI_CONVERSION_KEY||'').trim();
  if(!key)return;
  const pid=String(env.OPENAI_PIXEL_ID||'3xTiLwN2hmsy2M7Ct2dHJv');
  let prod=null;
  try{prod=await env.DB.prepare('SELECT slug,name FROM products WHERE id=?').bind(order.product_id).first()}catch{}
  const amount=Number(order.amount_kobo);
  const payload={validate_only:false,events:[{
    id:order.reference,
    type:'order_created',
    timestamp_ms:Date.now(),
    source_url:siteOrigin(env)+'/payment',
    action_source:'web',
    data:{type:'contents',amount,currency:order.currency||'NGN',
      contents:[{id:prod?.slug||order.product_id,name:prod?.name||'Digital Training purchase',quantity:1,amount,currency:order.currency||'NGN'}]}
  }]};
  await Promise.race([
    fetch('https://bzr.openai.com/v1/events?pid='+encodeURIComponent(pid),{
      method:'POST',headers:{authorization:'Bearer '+key,'content-type':'application/json'},
      body:JSON.stringify(payload)}),
    new Promise(r=>setTimeout(r,3000))
  ]);
}

export async function dispatchPurchaseEmail(env,reference) {
  if(!env.DB || !env.EMAIL_FROM || !env.RESEND_API_KEY) return;
  const row=await env.DB.prepare(
    "SELECT e.id,e.recipient,e.status,p.slug,p.name,p.type,p.resource_url,o.amount_kobo,o.currency FROM email_outbox e JOIN orders o ON o.reference=e.related_reference JOIN products p ON p.id=o.product_id WHERE e.kind='purchase_access' AND e.related_reference=? AND o.status='paid' AND e.recipient=o.buyer_email"
  ).bind(reference).first();
  if(!row || row.status==='sent') return;
  const bonus=clefBonusUrlFor(row,reference);
  const skillSpark=isSkillSparkOrder(row,reference);
  try{
    if(row.slug===DECEMBER_VIDEO_SLUG){
      const link=deliveryUrlFor(row,reference);
      if(!isDecemberVideoResource(row)||!link||link===DECEMBER_VIDEO_RESOURCE)throw Error('masterclass_download_not_ready');
      await sendMail(env,row.recipient,'Your December AI Video Masterclass is ready',
        '<h2>Payment confirmed</h2><p>Thank you for joining the December AI Video Masterclass. You can now download your PDF and start the lessons at your own pace, right from your phone.</p>'+
        '<p><a href="'+escapeHtml(link)+'">Download your Masterclass PDF</a></p>'+
        '<p>This link is for your purchase. Please keep it private.</p>'+
        '<p>Need help? <a href="https://t.me/clefdigital">Contact Digital Training support</a>.</p>',row.id);
    }else if(isDebbieLibrary(row)){
      await sendMail(env,row.recipient,'Your Clef Digital Training purchase is confirmed','<h2>Payment confirmed</h2><p>Use the email you paid with to <a href="'+escapeHtml(DEBBIE_LIBRARY_URL)+'">open your 15 recorded courses</a>.</p><p>Need help? Reply to this email.</p>',row.id);
    }else await sendMail(env,row.recipient,'Your Digital Training purchase is confirmed',
      '<h2>Payment confirmed!</h2><p>Thank you for purchasing <b>'+escapeHtml(skillSpark?'Clef SkillSpark':row.name)+
      '</b>.</p>'+(isScreenLibrary(row)?'<p><a href="'+escapeHtml(SCREEN_LIBRARY_URL)+'">Open your 18 recorded courses</a> and sign in with the email you used to pay.</p>':'')+(skillSpark?'<p>Your Clef SkillSpark library is ready. <a href="https://digital-training.pages.dev/learning">Open My Learning</a> and sign in with this email to see all 14 courses.</p>':'')+(isDriveUrl(row.resource_url)
      ? row.type==='ebook'
        ? '<p>Your PDF guide is ready. <a href="'+escapeHtml(row.resource_url)+'">Open your AI Digital Marketing Guide</a>.</p>'
        : '<p>Your course is ready right now: <a href="'+escapeHtml(row.resource_url)+'">Open My Course</a>. Save this link, it works on any device.</p><p>You can also sign in any time with your Paystack receipt reference at <a href="'+escapeHtml(siteOrigin(env)+'/learning')+'">My Learning</a>.</p>'
      : '<p>Sign in with this email address to access your course securely:</p><p><a href="'+escapeHtml(siteOrigin(env)+'/learning')+'">Open My Learning</a></p><p>')+
      (bonus?'<p>Bonus video course: <a href="'+escapeHtml(bonus)+'">Open Smartphone Ebook Creation</a>.</p>':'')+
      '<p>If you cannot access your purchase, contact <a href="https://t.me/clefdigital">Digital Training support</a>.</p>',row.id);
    await env.DB.prepare(
      "UPDATE email_outbox SET status='sent',delivered_at=datetime('now') WHERE id=?"
    ).bind(row.id).run();
  }catch{
    await env.DB.prepare(
      "UPDATE email_outbox SET status='failed' WHERE id=? AND status!='sent'"
    ).bind(row.id).run();
  }
}
