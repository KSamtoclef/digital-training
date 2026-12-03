import {response} from '../../lib/academy.js';
// Public, non-secret community/contact links maintained in the admin panel.
export const onRequestGet=async({env})=>{
  const out={telegram_channel_url:'',telegram_personal_url:'',contact_email:'',whatsapp_url:'',course_deadline:'',mentor_deadline:'',bf_start:'',bf_end:'',bf_price_kobo:''};
  out.checkout_reminders_enabled=Boolean(env.RESEND_API_KEY&&env.EMAIL_FROM&&env.RECOVERY_JOB_SECRET&&env.RECOVERY_REMINDERS_ENABLED==='true');
  if(env.DB){
    try{
      const rows=await env.DB.prepare(
        "SELECT key,value FROM site_settings WHERE key IN ('telegram_channel_url','telegram_personal_url','contact_email','whatsapp_url','course_deadline','mentor_deadline','bf_start','bf_end','bf_price_kobo')"
      ).all();
      for(const r of rows.results||[])out[r.key]=r.value;
    }catch{}
  }
  return response(out);
};
