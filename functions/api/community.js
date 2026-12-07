import {response} from '../../lib/academy.js';
// Public contact settings only. The channel invite is shared through verified paid-access endpoints.
export const onRequestGet=async({env})=>{
  const out={telegram_personal_url:'',contact_email:'',whatsapp_url:'',course_deadline:'',mentor_deadline:'',bf_start:'',bf_end:'',bf_price_kobo:''};
  out.checkout_reminders_enabled=Boolean(env.RESEND_API_KEY&&env.EMAIL_FROM&&env.RECOVERY_JOB_SECRET&&env.RECOVERY_REMINDERS_ENABLED==='true');
  if(env.DB){
    try{
      const rows=await env.DB.prepare(
        "SELECT key,value FROM site_settings WHERE key IN ('telegram_personal_url','contact_email','whatsapp_url','course_deadline','mentor_deadline','bf_start','bf_end','bf_price_kobo')"
      ).all();
      for(const r of rows.results||[])if(Object.prototype.hasOwnProperty.call(out,r.key))out[r.key]=r.value;
    }catch{}
  }
  return response(out);
};
