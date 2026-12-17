(() => {
  const source = new URL(location.href);
  if (location.hostname !== 'digital-training.pages.dev' && location.hostname !== 'voicefornigeria.com') {
    document.querySelectorAll('[data-buy]').forEach(a => { a.removeAttribute('href'); a.setAttribute('aria-disabled','true'); });
    document.querySelector('.meta').textContent += ' · Review copy, checkout disabled';
    return;
  }
  function track(kind) {
    fetch('/api/track', {method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({p:'/',kind}),keepalive:true}).catch(()=>{});
  }
  track('view');
  if (Date.now() >= Date.parse('2027-01-01T00:00:00+01:00')) {
    document.querySelectorAll('[data-buy]').forEach(a=>{a.removeAttribute('href');a.setAttribute('aria-disabled','true');a.textContent='December offer ended';});
    return;
  }
  for (const a of document.querySelectorAll('[data-buy]')) {
    const dest = new URL(a.href);
    if (location.hostname !== 'digital-training.pages.dev') dest.hostname = 'digital-training.pages.dev';
    for (const key of ['utm_source','utm_medium','utm_campaign','utm_content','utm_term','oai_click_id','oaiclickid']) {
      const value=source.searchParams.get(key); if (value && value.length<=250) dest.searchParams.set(key,value);
    }
    a.href=dest.href;
    a.addEventListener("click",()=>track("course_click"));
  }
})();
