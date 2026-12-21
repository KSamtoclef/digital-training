(() => {
  const script=document.currentScript;
  const offer=script?.dataset.course;
  const styleUrl=new URL('course-purchase-alert.css',script.src).href;
  if(!['main','screen','creator'].includes(offer))return;
  const data=offer==='creator'?['Creator Commerce Studio','₦1,500']:offer==='main'?['Digital Training','₦2,000']:['Faceless YouTube & 18 Courses','₦3,500'];
  if(window.top!==window.self)return;
  const url=new URL('/api/recent-course-purchases','https://digital-training.pages.dev');
  url.searchParams.set('offer',offer);
  const activity=offer==='main';
  if(activity){
    url.searchParams.set('activity','1');
    if(location.hostname==='december-promo.pages.dev')url.searchParams.set('source','promo');
  }
  let events=[],index=0,dock,observer;
  let audio=null, enabled=false, unlocking=false, dismissed=false, played=false, timer, hide, left=0, card, sound;
  const gestures=['pointerup','click','keydown'];
  function soundState(){
    if(!sound)return;
    sound.setAttribute('aria-pressed',String(enabled));
    sound.title=enabled?'Sound on':'Sound off';
  }
  function stopListening(){
    for(const gesture of gestures)document.removeEventListener(gesture,firstGesture,true);
  }
  async function enableSound(){
    if(unlocking||dismissed)return;
    unlocking=true;
    try{
      const Audio=window.AudioContext||window.webkitAudioContext;
      if(!Audio)return;
      audio ||= new Audio();
      if(audio.state!=='running')await audio.resume();
      enabled=!dismissed&&audio.state==='running';
      if(enabled){
        stopListening();
        if(card&&!card.hidden&&!document.hidden)tone();
      }
    }catch{enabled=false;}
    finally{unlocking=false;soundState();}
  }
  function firstGesture(event){
    if(!event.isTrusted||event.target?.closest?.('.clef-purchase-controls'))return;
    if(event.type==='keydown'&&(event.repeat||!['Enter',' '].includes(event.key)))return;
    if(event.type==='pointerup'&&(!event.isPrimary||event.button!==0))return;
    void enableSound();
  }
  for(const gesture of gestures)document.addEventListener(gesture,firstGesture,true);
  function tone(){
    if(!enabled||played||audio?.state!=='running')return;
    played=true;
    const t=audio.currentTime;
    [523.25,659.25].forEach((freq,i)=>{
      const start=t+i*.08, osc=audio.createOscillator(), volume=audio.createGain();
      osc.frequency.value=freq;volume.gain.setValueAtTime(0,start);
      volume.gain.linearRampToValueAtTime(.10,start+.015);
      volume.gain.exponentialRampToValueAtTime(.001,start+.13);
      osc.connect(volume);volume.connect(audio.destination);osc.start(start);osc.stop(start+.14);
    });
  }
  function next(){
    if(!left||document.hidden)return;
    clearTimeout(timer);timer=setTimeout(show,activity?5000:8000);
  }
  function show(){
    if(document.hidden||!left)return;
    if(activity&&!card.hidden&&card.matches(':focus-within, :hover')){next();return;}
    left--;
    if(activity){
      const {kind,age}=events[index++];
      const action=kind==='purchase'?'paid for Digital Training':'started checkout';
      card.querySelector('.clef-purchase-copy').textContent='A learner '+(age===-1?'just ':'')+action+
        (age===-1?'':age===0?' today':' '+age+(age===1?' day ago':' days ago'))+'.';
      card.querySelector('strong').textContent=kind==='purchase'?'Confirmed payment':'Checkout started';
      card.querySelector('.clef-purchase-icon').textContent=kind==='purchase'?'✓':'→';
      card.dataset.kind=kind;
      if(dock)setOffset();
    }
    if(dock)setOffset();
    played=false;
    card.hidden=false;
    tone();
    clearTimeout(hide);
    hide=setTimeout(()=>{ if(!card.matches(':focus-within, :hover'))card.hidden=true; },activity?3300:6500);
    next();
  }
  function setOffset(){
    if(!dock||!card)return;
    const rect=dock.getBoundingClientRect();
    const shown=!dock.hidden&&rect.height>0&&rect.bottom>0&&rect.top<window.innerHeight;
    card.style.setProperty('--clef-alert-dock',shown?Math.max(0,Math.ceil(window.innerHeight-rect.top))+'px':'0px');
  }
  function setup(count){
    left=Math.min(20,Math.floor(count));
    if(!left)return;
    const style=document.createElement('link');
    style.rel='stylesheet';style.href=styleUrl;
    document.head.append(style);
    card=document.createElement('aside');card.className='clef-purchase-alert';card.hidden=true;
    if(activity)card.classList.add('clef-purchase-activity');
    card.innerHTML='<div class="clef-purchase-icon" aria-hidden="true">✓</div><div><strong>Confirmed purchase</strong><div class="clef-purchase-copy"></div></div><div class="clef-purchase-controls"><button type="button" class="clef-purchase-sound" aria-label="Purchase alert sound" title="Sound off">♬</button><button type="button" class="clef-purchase-close" aria-label="Dismiss purchase alerts" title="Dismiss">×</button></div>';
    card.querySelector('.clef-purchase-copy').textContent='A learner bought '+data[0]+' for '+data[1]+'.';
    sound=card.querySelector('.clef-purchase-sound');
    soundState();
    sound.addEventListener('click',()=>{
      if(enabled){enabled=false;soundState();}
      else void enableSound();
    });
    card.querySelector('.clef-purchase-close').addEventListener('click',()=>{
      dismissed=true;left=0;clearTimeout(timer);clearTimeout(hide);stopListening();observer?.disconnect();window.removeEventListener('resize',setOffset);card.remove();
    });
    document.addEventListener('visibilitychange',()=>{
      clearTimeout(timer);
      if(document.hidden){clearTimeout(hide);card.hidden=true;}
      else next();
    });
    document.body.append(card);
    if(activity||offer==='creator'){
      dock=document.querySelector('#mobile-buy,.mobile-buy,.dock');
      if(dock&&typeof ResizeObserver==='function'){observer=new ResizeObserver(setOffset);observer.observe(dock);}
      window.addEventListener('resize',setOffset);
    }
    next();
  }
  fetch(url,{credentials:'omit',referrerPolicy:'no-referrer'})
    .then(r=>r.ok?r.json():null)
    .then(result=>{
      if(activity){
        events=(Array.isArray(result?.events)?result.events:[])
          .filter(row=>['purchase','checkout'].includes(row?.kind)&&Number.isInteger(row.age)&&row.age>=-1&&row.age<=7).slice(0,12);
        if(events.length){setup(events.length);return;}
      }else if(Number.isInteger(result?.count)&&result.count>0){setup(result.count);return;}
      stopListening();
    })
    .catch(stopListening);
})();
