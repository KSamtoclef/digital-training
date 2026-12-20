/* Clef course ads: opt-in only, no PageView and no buyer fields. */
(()=>{
  'use strict';
  const site='https://digital-training.pages.dev',prefix='clef-meta-course-v1:',maxAge=86400000;
  const offers={skillspark:{prefix:'dtg-c1e3',slug:'ai-digital-marketing-guide',value:2000},screen:{prefix:'dtg-c1e4',slug:'screen-youtube-18',value:3500}};
  const blocked=()=>navigator.globalPrivacyControl===true||navigator.doNotTrack==='1'||window.doNotTrack==='1';
  const validRef=(offer,ref)=>typeof ref==='string'&&/^dtg-[a-f0-9]{30}$/.test(ref)&&ref.startsWith(offers[offer].prefix);
  function eligible(offer){
    if(location.origin!==site||blocked()||!Object.hasOwn(offers,offer))return false;
    const u=new URL(location.href);
    if(u.searchParams.has('src')||u.searchParams.has('reference')||u.searchParams.has('trxref')||u.searchParams.has('resume'))return false;
    let prior;
    try{prior=new URL(document.referrer);}catch{return false;}
    if(prior.origin!==site||prior.searchParams.has('src'))return false;
    return offer==='skillspark'?prior.pathname==='/'&&u.pathname==='/payment'&&u.searchParams.get('offer')==='skillspark':
      prior.pathname==='/screen/'&&(u.pathname==='/screen/checkout/'||u.pathname==='/screen/checkout');
  }
  function checkoutSignal(offer){
    return eligible(offer)&&document.getElementById('clef-meta-opt-in')?.checked?offer:undefined;
  }
  function clickId(){
    const seen=[new URL(location.href)];
    try{const r=new URL(document.referrer);if(r.origin===site&&!r.searchParams.has('src'))seen.push(r);}catch{}
    const id=seen.map(u=>u.searchParams.get('fbclid')).find(x=>x&&/^[a-zA-Z0-9_-]{16,512}$/.test(x));
    return id||null;
  }
  function show(offer){
    const el=document.getElementById('clef-ad-measurement');
    if(el&&eligible(offer))el.hidden=false;
  }
  function remember(offer,ref){
    if(!checkoutSignal(offer)||!validRef(offer,ref))return;
    try{localStorage.setItem(prefix+ref,JSON.stringify({offer,at:Date.now(),click:clickId()}));}catch{}
  }
  function verified(ref,data){
    if(location.origin!==site||blocked()||data?.status!=='paid'||!data.meta_course_purchase)return;
    const x=data.meta_course_purchase;
    if(!Object.hasOwn(offers,x.offer)||!validRef(x.offer,ref)||!/^clef_[a-f0-9]{64}$/.test(x.id))return;
    if(x.value!==offers[x.offer].value||x.currency!=='NGN'||x.content_id!==offers[x.offer].slug)return;
    const key=prefix+ref,done=prefix+x.id;
    const go=()=>new Promise(resolve=>{
      let opt;
      try{opt=JSON.parse(localStorage.getItem(key)||'null');if(localStorage.getItem(done))return resolve();}catch{return resolve();}
      if(!opt||opt.offer!==x.offer||!Number.isSafeInteger(opt.at)||Date.now()-opt.at>maxAge||opt.at>Date.now()||blocked())return resolve();
      const click=typeof opt.click==='string'&&/^[A-Za-z0-9_-]{16,512}$/.test(opt.click)?opt.click:null;
      const frame=document.createElement('iframe');
      frame.hidden=true;frame.title='Optional purchase measurement';frame.referrerPolicy='no-referrer';frame.src='/clef-meta-receipt.html';
      if(click)document.cookie='_fbc=fb.1.'+opt.at+'.'+click+'; Max-Age=120; Path=/clef-meta-receipt.html; Secure; SameSite=Lax';
      const cleanup=()=>{clearTimeout(timer);window.removeEventListener('message',listener);frame.remove();resolve();};
      const listener=e=>{
        if(e.origin!==site||e.source!==frame.contentWindow)return;
        if(e.data==='clef-meta-ready'){
          if(blocked())return cleanup();
          frame.contentWindow.postMessage({mode:'clef-meta-purchase',event:x},site);
        }
        if(e.data?.queued===x.id){
          try{localStorage.setItem(done,String(Date.now()));localStorage.removeItem(key);}catch{}
          // Leave the frame alive briefly so a queued request can complete.
          setTimeout(cleanup,1500);
        }
      };
      const timer=setTimeout(cleanup,12000);
      addEventListener('message',listener);
      document.body.append(frame);
    });
    if(navigator.locks?.request)navigator.locks.request(done,go).catch(()=>{});
    else go().catch(()=>{});
  }
  window.ClefMetaPurchase={show,remember,verified,checkoutSignal};
})();
