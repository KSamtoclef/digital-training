// Deploy separately from Pages once the verified email sender is configured.
export default {async scheduled(_event,env,ctx){ctx.waitUntil((async()=>{
  const r=await fetch('https://voicefornigeria.com/api/internal/checkout-reminders',{method:'POST',headers:{authorization:'Bearer '+env.RECOVERY_JOB_SECRET}});
  if(!r.ok)throw Error('Recovery job unavailable: '+r.status);
})())}};
