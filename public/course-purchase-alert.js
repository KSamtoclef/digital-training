(() => {
  const script=document.currentScript;
  const offer=script?.dataset.course;
  const styleUrl=new URL('course-purchase-alert.css',script.src).href;
  if(offer!=='main'&&offer!=='screen')return;
  const data=offer==='main'?['Digital Training','₦2,000']:['Faceless YouTube & 18 Courses','₦3,500'];
  if(window.top!==window.self)return;
  const url=new URL('/api/recent-course-purchases','https://digital-training.pages.dev');
  url.searchParams.set('offer',offer);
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
    clearTimeout(timer);timer=setTimeout(show,8000);
  }
  function show(){
    if(document.hidden||!left)return;
    left--;
    played=false;
    card.hidden=false;
    tone();
    clearTimeout(hide);
    hide=setTimeout(()=>{ if(!card.matches(':focus-within, :hover'))card.hidden=true; },6500);
    next();
  }
  function setup(count){
    left=Math.min(20,Math.floor(count));
    if(!left)return;
    const style=document.createElement('link');
    style.rel='stylesheet';style.href=styleUrl;
    document.head.append(style);
    card=document.createElement('aside');card.className='clef-purchase-alert';card.hidden=true;
    card.innerHTML='<div class="clef-purchase-icon" aria-hidden="true">✓</div><div><strong>Confirmed purchase</strong><div class="clef-purchase-copy"></div></div><div class="clef-purchase-controls"><button type="button" class="clef-purchase-sound" aria-label="Purchase alert sound" title="Sound off">♬</button><button type="button" class="clef-purchase-close" aria-label="Dismiss purchase alerts" title="Dismiss">×</button></div>';
    card.querySelector('.clef-purchase-copy').textContent='A learner bought '+data[0]+' for '+data[1]+'.';
    sound=card.querySelector('.clef-purchase-sound');
    soundState();
    sound.addEventListener('click',()=>{
      if(enabled){enabled=false;soundState();}
      else void enableSound();
    });
    card.querySelector('.clef-purchase-close').addEventListener('click',()=>{
      dismissed=true;left=0;clearTimeout(timer);clearTimeout(hide);stopListening();card.remove();
    });
    document.addEventListener('visibilitychange',()=>{
      clearTimeout(timer);
      if(document.hidden){clearTimeout(hide);card.hidden=true;}
      else next();
    });
    document.body.append(card);
    next();
  }
  fetch(url,{credentials:'omit',referrerPolicy:'no-referrer'})
    .then(r=>r.ok?r.json():null)
    .then(result=>{if(Number.isInteger(result?.count)&&result.count>0)setup(result.count);else stopListening();})
    .catch(stopListening);
})();
