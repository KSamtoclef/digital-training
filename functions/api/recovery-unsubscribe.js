const page=(message,form='')=>new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Digital Training email preferences</title><main><h1>Digital Training</h1><p>${message}</p>${form}</main></html>`,{headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store','referrer-policy':'no-referrer','content-security-policy':"default-src 'none'; form-action 'self'; frame-ancestors 'none'"}});
export const onRequestGet=({request})=>{
  const token=new URL(request.url).searchParams.get('token')||'';
  if(!/^[a-f0-9]{48}$/.test(token))return page('This unsubscribe link is invalid.');
  return page('Stop checkout and offer reminders from Digital Training?',`<form method="post"><input type="hidden" name="token" value="${token}"><button>Unsubscribe</button></form>`);
};
export const onRequestPost=async({request,env})=>{
  let token;try{token=(await request.formData()).get('token')}catch{return page('Invalid request.')}
  if(typeof token!=='string'||!/^[a-f0-9]{48}$/.test(token))return page('This unsubscribe link is invalid.');
  await env.DB.prepare('INSERT OR IGNORE INTO email_recovery_optouts(email) SELECT lower(o.buyer_email) FROM orders o JOIN checkout_recovery r ON r.reference=o.reference WHERE r.unsubscribe_token=?').bind(token).run();
  await env.DB.prepare('INSERT OR IGNORE INTO email_recovery_optouts(email) SELECT email FROM lead_followups WHERE token=?').bind(token).run();
  return page('You are unsubscribed from checkout and offer reminders.');
};
