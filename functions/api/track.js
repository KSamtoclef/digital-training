// Privacy-light visit counter. Stores only a daily-rotating hash of the IP; rows auto-purge after 60 days.
import { response, sameOrigin, sha256 } from '../../lib/academy.js';
const feedbackKinds=new Set(['checkout_feedback_payment','checkout_feedback_price','checkout_feedback_course','checkout_feedback_browsing']);
const BOT = /bot|crawl|spider|slurp|curl|wget|python|httpie|headless|lighthouse|phantomjs|facebookexternalhit|whatsapp|telegrambot|chatgpt|gptb|claude|perplexity|anthropic|coingecko/i;

export const onRequestPost = async ({ request, env }) => {
  if (!sameOrigin(request, env)) return response({ error: 'invalid_origin' }, 403);
  let body; try { body = await request.json(); } catch { return response({ error: 'invalid_json' }, 400); }
  const path = String(body?.p || '').slice(0, 80);
  if (!path.startsWith('/')) return response({ error: 'invalid_path' }, 400);
  const kind = body?.kind || 'view';
  if (feedbackKinds.has(kind)) {
    if (path!=='/payment') return response({error:'invalid_path'},400);
    const bot=BOT.test(request.headers.get('user-agent')||'');
    if (bot) return response({ok:true});
    try {
      const day=new Date().toISOString().slice(0,10);
      const result=await env.DB.prepare('INSERT INTO events(day,kind,slug,ip_hash,bot) VALUES(?,?,?,NULL,0)').bind(day,kind,path).run();
      if (result?.success===false) return response({error:'feedback_unavailable'},503);
      return response({ok:true});
    } catch { return response({error:'feedback_unavailable'},503); }
  }
  if (!['view','course_click','selar_click','checkout_open','checkout_submit','checkout_redirect','checkout_error','preview_view'].includes(kind)) return response({error:'invalid_event'},400);
  const diagnostic=['checkout_redirect','checkout_error'].includes(kind);
  const allowedReasons=['price_changed','checkout_not_ready','invalid_details','product_unavailable','delivery_not_ready','checkout_unavailable','test_checkout_restricted','invalid_origin','invalid_request','invalid_json','promo_ended','offer_ended','network_error','timeout','invalid_response','invalid_checkout_url','unknown'];
  const reason=kind==='checkout_error'?(allowedReasons.includes(body.reason)?body.reason:'unknown'):null;
  const elapsed=diagnostic&&Number.isFinite(body.elapsed_ms)?Math.min(120000,Math.max(0,Math.round(body.elapsed_ms))):null;
  const ua = String(request.headers.get('user-agent') || '');
  const ip = String(request.headers.get('cf-connecting-ip') || '0');
  const day = new Date().toISOString().slice(0, 10);
  const ip_hash = await sha256(ip + '|' + day + '|dt-funnel');
  const bot = BOT.test(ua) ? 1 : 0;
  try {
    const record = () => env.DB.prepare('INSERT INTO events(day,kind,slug,ip_hash,bot) VALUES(?,?,?,?,?)')
      .bind(day, kind, path, ip_hash, bot).run();
    if (!bot && path === '/' && (kind === 'view' || kind === 'selar_click')) {
      const c = request.cf?.country;
      const country = ['NG','GH','KE','ZA'].includes(c) ? c : (typeof c === 'string' && /^[A-Z]{2}$/.test(c) && c !== 'XX' ? 'OTHER' : 'UNKNOWN');
      try {
        await env.DB.prepare('INSERT INTO events(day,kind,slug,ip_hash,bot,country_bucket) VALUES(?,?,?,?,?,?)')
          .bind(day, kind, path, ip_hash, bot, country).run();
      } catch (error) {
        if (!/no (?:such )?column[^\n]*country_bucket|no column named country_bucket/i.test(String(error?.message || error))) throw error;
        await record();
      }
    } else { await record(); }
    if(diagnostic&&(elapsed!==null||reason!==null)){
      await env.DB.prepare('INSERT INTO checkout_diagnostics(kind,reason,elapsed_ms,bot) VALUES(?,?,?,?)').bind(kind,reason,elapsed,bot).run().catch(()=>{});
    }
    if (Math.random() < 0.005) await env.DB.prepare("DELETE FROM checkout_diagnostics WHERE ts < datetime('now','-60 days')").run().catch(()=>{});
    if (Math.random() < 0.005)
      await env.DB.prepare("DELETE FROM events WHERE day < date('now','-60 days')").run();
  } catch {}
  return response({ ok: true });
};
