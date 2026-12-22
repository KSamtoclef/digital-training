export function onRequestGet({env}){
  const enabled=env.CLEF_SINGLE_REMINDER_ENABLED==='true'&&!!env.RESEND_API_KEY&&!!env.EMAIL_FROM&&!!env.PAYSTACK_SECRET_KEY;
  return Response.json({enabled},{headers:{'cache-control':'no-store'}});
}
