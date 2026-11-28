import {response} from '../../../lib/academy.js';
import {getAdmin} from '../../../lib/admin-auth.js';
export const onRequestGet=async({request,env})=>{
  if(!await getAdmin(request,env))return response({error:'forbidden'},403);
  const product=await env.DB.prepare("SELECT resource_url FROM products WHERE slug='youtube-automation' LIMIT 1").first();
  const mentor=await env.DB.prepare("SELECT status,resource_url FROM products WHERE slug='youtube-automation-mentorship' LIMIT 1").first();
  let telegramChannel=false,telegramPersonal=false;
  try{
    const rows=await env.DB.prepare(
      "SELECT key,value FROM site_settings WHERE key IN ('telegram_channel_url','telegram_personal_url')"
    ).all();
    for(const r of rows.results||[]){
      if(r.key==='telegram_channel_url'&&r.value)telegramChannel=true;
      if(r.key==='telegram_personal_url'&&r.value)telegramPersonal=true;
    }
  }catch{}
  return response({
    payments_mode:env.PAYSTACK_MODE==='live'?'live':'not_live',
    paystack_key_added:Boolean(env.PAYSTACK_SECRET_KEY),
    webhook_signing_secret_added:Boolean(env.PAYSTACK_WEBHOOK_SECRET),
    payment_checkout_enabled:env.CHECKOUT_ENABLED==='true',
    live_payments_approved:env.LIVE_PAYMENTS_APPROVED==='true',
    course_delivery_ready:env.COURSE_DELIVERY_READY==='true',
    course_link_saved:Boolean(product?.resource_url),
    mentorship_status:mentor?.status||'missing',
    mentorship_link_saved:/^https:\/\/t\.me\//.test(mentor?.resource_url||''),
    telegram_channel_added:telegramChannel,
    telegram_personal_added:telegramPersonal,
    email_provider_connected:Boolean(env.RESEND_API_KEY&&env.EMAIL_FROM),
    administrator_enabled:env.ADMIN_ENABLED==='true'
  });
};
