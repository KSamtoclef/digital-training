/* Digital Training Admin console: minimal surface, full control */
const $=id=>document.getElementById(id);
const naira=k=>'₦'+(Number(k||0)/100).toLocaleString('en-NG',{maximumFractionDigits:0});
const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const data={overview:null,products:[],view:'overview'};
let authenticated=false,loading=false;
let statsInFlight=false,ordersInFlight=false,lastAutoRefresh=0;
const refreshClock=new Intl.DateTimeFormat('en-NG',{timeZone:'Africa/Lagos',hour:'2-digit',minute:'2-digit',second:'2-digit'});
const refreshTime=()=> 'Updated '+refreshClock.format(new Date())+' WAT';
async function refreshApi(path){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
  try{return await api(path,{signal:controller.signal})}finally{clearTimeout(timer)}
}

const MAIN_OFFER='ai-digital-marketing-guide', SCREEN_OFFER='screen-youtube-18', DEBBIE_OFFER='debbie-digital-15-courses', GOOGLE_WORKSPACE='google-ads-digital-clef', X_WORKSPACE='x-ads-digital-clef', DIGITAL_CLEF_WORKSPACE='digital-clef', OPENAI_WORKSPACE='openai-ads-digital-clef', VOICE_WORKSPACE='voice-for-nigeria', PROMO_WORKSPACE='december-promo', NORMAL_WORKSPACE='digital-training-normal';
const ADS_WORKSPACES={[GOOGLE_WORKSPACE]:{label:'Google Ads · Digital Clef',src:'google-ads',key:'google_ads_traffic',node:'googleAdsTraffic'},[X_WORKSPACE]:{label:'X Ads · Digital Clef',src:'x-ads',key:'x_ads_traffic',node:'xAdsTraffic'},[DIGITAL_CLEF_WORKSPACE]:{label:'Digital Clef direct',src:'digital-clef',key:'digital_clef_traffic',node:'digitalClefTraffic'},[OPENAI_WORKSPACE]:{label:'OpenAI Ads · Digital Clef',src:'openai-ads',key:'openai_ads_traffic',node:'openaiAdsTraffic'},[VOICE_WORKSPACE]:{label:'Voice for Nigeria',src:'voice-for-nigeria',key:'voice_for_nigeria_traffic',node:'voiceTraffic',note:'Traffic on voicefornigeria.com only. Checkout clicks are Selar button clicks; Selar payments are not in these Paystack totals. Counting starts when the tracking snippet goes live.'},[PROMO_WORKSPACE]:{label:'December Promo',src:'december-promo',key:'december_promo_workspace_traffic',node:'decemberPromoWsTraffic',note:'December Promo pages (14+ courses + Screen) combined. Views/orders include history already tracked; Active now starts when the heartbeat snippet goes live on the promo pages.'},[NORMAL_WORKSPACE]:{label:'Normal Digital Training',src:'digital-training',key:'digital_training_traffic',node:'normalTraffic',note:'Direct visits to digital-training.pages.dev homepage with no ad/promo source. Ad, promo, Digital Clef and Voice visits are counted in their own workspaces, not here. Counting starts when the tracking snippet goes live.'}};
let workspace='';
function workspaceName(slug){
  if(slug===MAIN_OFFER)return 'AI Guide & SkillSpark';
  if(slug===SCREEN_OFFER)return 'Screen';
  if(slug===DEBBIE_OFFER)return 'Debbie Digital';
  if(ADS_WORKSPACES[slug])return ADS_WORKSPACES[slug].label;
  return data.products.find(p=>p.slug===slug)?.name||'Product';
}
function syncWorkspace(){
  const pick=$('workspaceFilter');
  const slugs=[MAIN_OFFER,SCREEN_OFFER,DEBBIE_OFFER,GOOGLE_WORKSPACE,X_WORKSPACE,DIGITAL_CLEF_WORKSPACE,OPENAI_WORKSPACE,VOICE_WORKSPACE,PROMO_WORKSPACE,NORMAL_WORKSPACE,...data.products.map(p=>p.slug).filter(x=>![MAIN_OFFER,SCREEN_OFFER,DEBBIE_OFFER,GOOGLE_WORKSPACE,X_WORKSPACE,DIGITAL_CLEF_WORKSPACE,OPENAI_WORKSPACE,VOICE_WORKSPACE,PROMO_WORKSPACE,NORMAL_WORKSPACE].includes(x))];
  if(workspace&&!slugs.includes(workspace))workspace='';
  const options=[['','All products'],...slugs.map(slug=>[slug,workspaceName(slug)])].map(([value,label])=>{const option=make('option',label);option.value=value;return option});
  pick.replaceChildren(...options);pick.value=workspace;
  const scoped=!!workspace,label=scoped?workspaceName(workspace):'';
  $('workspaceTitle').textContent=scoped?label+' overview':'Overview';
  const refunds=data.view==='refunds';
  pick.disabled=refunds;
  if(refunds)pick.value='';
  $('workspaceHint').textContent=refunds?'Refunds and disputes are account-wide.':ADS_WORKSPACES[workspace]?(ADS_WORKSPACES[workspace].note||ADS_WORKSPACES[workspace].label+' traffic to Digital Clef (?src='+ADS_WORKSPACES[workspace].src+').'):scoped?'Orders and product details for '+label+'.':'';
  $('workspaceAll').classList.toggle('hide',scoped);
  $('workspaceOnline').classList.toggle('hide',scoped&&!ADS_WORKSPACES[workspace]);
  $('workspaceOnline').title=ADS_WORKSPACES[workspace]?ADS_WORKSPACES[workspace].label+' visitors active now (real devices seen in the last 60 seconds, duplicates removed)':'Visitors active in the last 15 minutes';
  $('workspaceOwn').classList.toggle('hide',!scoped);
  $('workspaceSelar').classList.toggle('hide',workspace!==MAIN_OFFER);
}
$('workspaceFilter').addEventListener('change',()=>{
  workspace=$('workspaceFilter').value;
  if(ADS_WORKSPACES[workspace])$('onlineCount').textContent='—';
  $('productFilter').value='';
  $('orderSearch').value='';
  activityPage=1;activityStatus='all';$('reminderFilter').value='all';
  document.querySelectorAll('[data-order-status]').forEach(b=>b.classList.toggle('on',b.dataset.orderStatus==='all'));
  $('metrics').replaceChildren();$('orderRows').replaceChildren();++activityRequest;
  renderProducts();loadStats(statsRange,true);
  if(data.view==='activity')refreshOrders();
});


async function api(path,opts={}){
  const resp=await fetch(path,{credentials:'same-origin',cache:'no-store',...opts});
  let body={};try{body=await resp.json()}catch{}
  if(!resp.ok){const err=new Error(body.message||body.error||'Please try again.');err.status=resp.status;throw err}
  return body;
}
const slugify=s=>String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,80);
function msg(target,text,bad){const n=$(target);n.textContent=text||'';n.classList.toggle('bad',!!bad&&!!text)}

function showLogin(){
  authenticated=false;
  $('loginPage').classList.remove('hide');$('console').classList.add('hide');$('logoutBtn').classList.add('hide');$('adminNav').classList.add('hide');
}
function showConsole(){
  authenticated=true;
  $('loginPage').classList.add('hide');$('console').classList.remove('hide');$('logoutBtn').classList.remove('hide');$('adminNav').classList.remove('hide');
}

async function bootstrap(){
  if(loading)return;loading=true;
  try{
    const [overview,prod]=await Promise.all([api('/api/admin/overview'),api('/api/admin/products')]);
    data.overview=overview;data.products=prod.products||[];
    showConsole();
    renderOverview();renderProducts();
    setTab(data.view);
    if(data.view!=='refunds')refreshRefunds();
  }catch(err){
    if(err.status===401||err.status===403){showLogin()}
    else if(authenticated){$('mainNotice').textContent='Could not refresh: '+err.message;$('mainNotice').classList.remove('hide')}
    else{showLogin();msg('loginMessage',err.message,true)}
  }finally{loading=false}
}

$('loginForm').addEventListener('submit',async event=>{
  event.preventDefault();
  const button=$('loginButton'),email=$('email').value.trim(),password=$('password').value;
  if(password.length<6){msg('loginMessage','Enter at least 6 characters.',true);return}
  msg('loginMessage','');button.disabled=true;button.textContent='Checking…';
  try{
    await api('/api/admin/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,password})});
    $('password').value='';
    await bootstrap();
  }catch(err){msg('loginMessage',err.message||'Unable to sign in.',true)}
  finally{button.disabled=false;button.textContent='Sign in'}
});
$('passwordToggle').addEventListener('click',()=>{
  const field=$('password'),visible=field.type==='password';
  field.type=visible?'text':'password';$('passwordToggle').textContent=visible?'Hide':'Show';field.focus();
});
$('logoutBtn').addEventListener('click',async()=>{
  const btn=$('logoutBtn');btn.disabled=true;
  try{await api('/api/admin/logout',{method:'POST'})}catch{}
  location.replace('/admin/');
});

document.querySelectorAll('[data-nav]').forEach(button=>button.addEventListener('click',()=>setTab(button.dataset.nav)));
function setTab(name){
  if(!['overview','activity','products','refunds'].includes(name))name='overview';
  data.view=name;
  syncWorkspace();
  for(const button of document.querySelectorAll('[data-nav]'))
    button.classList.toggle('active',button.dataset.nav===name);
  for(const view of document.querySelectorAll('[data-section]')){
    const on=view.dataset.section===name;
    view.classList.toggle('hide',!on);
  }
  if(authenticated&&name==='overview')loadStats(statsRange,true,true);
  if(authenticated&&name==='activity')refreshOrders();
  if(authenticated&&name==='refunds')refreshRefunds();
  window.scrollTo({top:0,behavior:'auto'});
}

function chip(value){
  const name=String(value||'draft').toLowerCase();
  return make('span',name[0].toUpperCase()+name.slice(1).replace('/unpaid','/unpaid'),'chip '+([ 'paid','published','approved'].includes(name)?'':['pending','pending/unpaid','draft','new','paused'].includes(name)?'amber':['failed','refunded','declined'].includes(name)?'red':'grey'));
}
function td(value,cls,sub){
  const n=make('td',undefined,cls);
  n.append(make('span',String(value??''),'cell-main'));
  if(sub)n.append(make('span',sub,'cell-sub'));
  return n;
}

function paintTiles(items){
  const box=$('metrics');if(!box)return;
  box.replaceChildren(...items.map(t=>{
    const c=make('div',undefined,'tile'+(t.hl?' hl':''));
    const l=make('div',t.l,'l');if(t.l==='Clicked on Selar')l.title='Clicks on Guide buttons that open Selar. Repeat clicks count separately.';if(t.l==='Conversion')l.title='Paid orders divided by visitors';if(t.l==='Checkout conversion')l.title='Unique buyers who paid (from checkouts started in this range) divided by unique checkouts started in this range';
    const v=make('div',undefined,'v');
    v.innerHTML=String(t.v)+(t.d||'');
    c.append(l,v);return c;
  }));
}
function overviewTrafficTiles(t,rows){
  const count=v=>Number.isSafeInteger(v)&&v>=0?v:null;
  const original=count(t?.views);
  const read=source=>count(Array.isArray(rows)?rows.find(row=>row?.source===source)?.views:null);
  const main=read('promo-skillspark'),screen=read('promo-screen');
  const src=k=>count(data&&data[k]?data[k].views:null);const clef=src('digital_clef_traffic'),google=src('google_ads_traffic'),xads=src('x_ads_traffic'),openai=src('openai_ads_traffic'),voice=src('voice_for_nigeria_traffic');const parts=[original,main,screen,clef,google,xads,openai,voice];const total=parts.every(v=>v!==null)?parts.reduce((a,b)=>a+b,0):null;
  const fmt=v=>v===null?'—':v.toLocaleString('en-NG');
  return [
    {l:'Total page views',v:fmt(total)},
    {l:'Original site views',v:fmt(original)},
    {l:'December Promo · 14+ views',v:fmt(main)},
    {l:'December Promo · Screen views',v:fmt(screen)},{l:'Digital Clef direct views',v:fmt(clef)},{l:'Google Ads · Digital Clef views',v:fmt(google)},{l:'X Ads · Digital Clef views',v:fmt(xads)},{l:'OpenAI Ads · Digital Clef views',v:fmt(openai)},{l:'Voice for Nigeria views',v:fmt(voice)}
  ];
}
function renderOverview(){
  paintTiles([
    {l:'Revenue',v:'—',hl:true},{l:'Paid orders',v:'—'},...overviewTrafficTiles(null,null),{l:'Original site visitors',v:'—'},{l:'Clicked on Selar',v:'—'},{l:'Unique checkouts',v:'—'},{l:'Conversion',v:'—'},{l:'Checkout conversion',v:'—'},{l:'Pending/unpaid (30m+)',v:'—'}
  ]);
  loadStats(statsRange);
}
function drawFunnelFallback(){
  const info=data.overview||{},f=info.funnel||{};
  paintTiles([
    {l:'Revenue today',v:naira(f.revenue_kobo||0),hl:true},
    {l:'Paid today',v:String(f.paid||0)},
    ...overviewTrafficTiles(null,null),
    {l:'Original site visitors today',v:String(f.visitors||0)},
    {l:'Clicked on Selar',v:'—'},
    {l:'Unique checkouts',v:String(f.started||0)},
    {l:'Conversion',v:f.visitors?pct(f.paid,f.visitors)+'%':'—'},
    {l:'Checkout conversion',v:checkoutConv(f.cohort_paid??f.paid,f.started)},
    {l:'Ongoing (not paid)',v:String(f.pending||0)}
  ]);
  $('onlineCount').textContent=String(f.online||0);
  $('statsUpdated').textContent='Today only · limited data';
  renderGuideCountries(null);
  const sc=$('statsCard');if(sc)sc.classList.add('hide');
}
const WAT_DAY=86400000;
const watToday=()=>new Date(Date.now()+3600000).toISOString().slice(0,10);
function setDateIndicator(id,value){
  const node=$(id+'Dates');
  node.classList.toggle('is-custom',!!value);
  node.querySelector('summary').textContent=value?'Dates · '+value.from+' to '+value.to:'Dates';
  node.open=!!value;
}
function syncDateFields(id,range){
  const form=$(id+'DateForm');if(!form)return;
  const from=form.elements.namedItem('from'),to=form.elements.namedItem('to'),today=watToday();
  const shift=n=>new Date(Date.parse(today+'T00:00:00Z')-n*WAT_DAY).toISOString().slice(0,10);
  if(range==='today'){from.value=to.value=today}
  else if(range==='yesterday'){from.value=to.value=shift(1)}
  else if(range==='7d'){from.value=shift(6);to.value=today}
  else if(range==='all'){from.value='1970-01-01';to.value=today}
  from.max=to.max=today;
}
function initDates(id,apply){
  const section=$(id+'Dates'),form=$(id+'DateForm'),from=form.elements.namedItem('from'),to=form.elements.namedItem('to'),err=form.querySelector('.date-error');
  const max=()=>{from.max=to.max=watToday()};
  max();from.value=to.value=watToday();
  section.addEventListener('toggle',max);
  form.addEventListener('submit',event=>{
    event.preventDefault();max();err.classList.add('hide');
    if(!form.reportValidity())return;
    if(from.value>to.value||Date.parse(to.value)-Date.parse(from.value)>365*WAT_DAY||to.value>watToday()){
      err.textContent='Choose up to 366 days, ending no later than today.';err.classList.remove('hide');return;
    }
    apply({from:from.value,to:to.value});
  });
}
function renderAdsTraffic(ga,nodeId){
  const gaNode=$(nodeId);if(!gaNode)return;
  if(!ga){gaNode.replaceChildren(make('span','Tracking unavailable.'));return}
  gaNode.replaceChildren(...[['Active now','active_now'],['Page views','views'],['Visitors','visitors'],['Unique checkout clicks','checkout_clicks'],['Orders started','started'],['Paid orders','paid']].map(([label,key])=>{const node=make('div',undefined,'activity-metric');node.append(make('strong',String(ga[key]||0)),make('span',label));return node;}),(()=>{const node=make('div',undefined,'activity-metric');node.append(make('strong','₦'+((ga.revenue_kobo||0)/100).toLocaleString('en-NG')),make('span','Revenue'));return node;})(),(()=>{const node=make('div',undefined,'activity-metric');node.append(make('strong',String(ga.conversion_rate||0)+'%'),make('span','Conversion'));return node;})());
}
function renderGoogleAds(ga){renderAdsTraffic(ga,'googleAdsTraffic')}
function renderXAds(ga){renderAdsTraffic(ga,'xAdsTraffic')}
let statsRange='today',statsCache={},statsDates=null;
let statsRequest=0;
function loadStats(range,refresh,quiet=false){
  if(quiet&&statsInFlight)return;
  statsInFlight=true;
  statsRange=range;
  const request=++statsRequest;
  syncWorkspace();
  document.querySelectorAll('#rangeChips .chip-btn').forEach(b=>b.classList.toggle('on',b.dataset.range===range));
  const query=new URLSearchParams({range,...(range==='custom'?statsDates:{})}).toString();
  if(workspace){
    if(!quiet){
      $('statsUpdated').textContent='Refreshing…';
      $('workspaceSummaryNote').textContent='';
      $('workspaceTrafficNote').textContent='';
      $('metrics').replaceChildren();
    }
    if(ADS_WORKSPACES[workspace]){
      const ads=ADS_WORKSPACES[workspace];
      refreshApi('/api/admin/stats?'+query).then(d=>{
        if(request!==statsRequest)return;
        $('statsUpdated').textContent=refreshTime();
        const ga=d[ads.key];renderAdsTraffic(ga,ads.node);
        $('onlineCount').textContent=ga?String(ga.active_now||0):'—';
        if(!ga){$('workspaceSummaryNote').textContent=ads.label+' tracking is unavailable.';return}
        paintTiles([
          {l:'Active now',v:String(ga.active_now||0)},
          {l:'Revenue',v:naira(ga.revenue_kobo||0),hl:true},
          {l:'Paid orders',v:String(ga.paid||0)},
          {l:'Page views',v:String(ga.views||0)},
          {l:'Visitors',v:String(ga.visitors||0)},
          {l:'Unique checkout clicks',v:String(ga.checkout_clicks||0)},
          {l:'Unique orders started',v:String(ga.started||0)},
          {l:'Conversion',v:String(ga.conversion_rate||0)+'%'}
        ]);
        $('workspaceTrafficNote').textContent=(ads.note||'Traffic from digital-clef-git.pages.dev/?src='+ads.src+' only.')+' Active now = real devices seen in the last 60 seconds, duplicates removed. Visitors are approximate. Checkout clicks/orders count each person once.';
        $('workspaceSummaryNote').textContent='Paid orders are verified payments. Revenue uses payment date.';
      }).catch(err=>{
        if(request!==statsRequest)return;
        if(err.status===401||err.status===403){showLogin();return}
        if(quiet){$('statsUpdated').textContent='Refresh delayed · showing last data';return}
        $('statsUpdated').textContent='Unable to load selected dates';
        $('workspaceSummaryNote').textContent='Refresh to try again.';
      }).finally(()=>{if(request===statsRequest)statsInFlight=false});
      return;
    }
    const params=new URLSearchParams(query);params.set('product',workspace);params.set('summary','1');
    refreshApi('/api/admin/orders?'+params).then(d=>{
      if(request!==statsRequest)return;
      $('statsUpdated').textContent=refreshTime();
      if(!d.available){$('workspaceSummaryNote').textContent='This product has not been set up yet.';return}
      for(const w of Object.values(ADS_WORKSPACES))renderAdsTraffic(d[w.key],w.node);
  const t=d.totals||{};
      paintTiles([{l:workspace===DEBBIE_OFFER?'Paystack · bundle revenue':'Paystack revenue',v:d.totals?naira(t.revenue_kobo):'—',hl:true},...[
        ['Order records','orders'],['Paid','paid'],['Pending','pending'],['Failed','failed'],['Refunded','refunded']
      ].map(([l,k])=>({l,v:d.totals?String(Number(t[k])||0):'—'})),...(([MAIN_OFFER,SCREEN_OFFER,DEBBIE_OFFER].includes(workspace))?[
        {l:'Page views',v:d.traffic?String(Number(d.traffic.views)||0):'—'},
        {l:'Visitors',v:d.traffic?String(Number(d.traffic.visitors)||0):'—'},...((workspace===DEBBIE_OFFER&&d.traffic)?[{l:'Course clicks',v:String(d.traffic.course_clicks||0)},{l:'Checkout clicks',v:String(d.traffic.checkout_clicks||0)},{l:'Active last 15 min',v:String(d.traffic.active_15m||0)}]:[])
      ]:[])]);
      if([MAIN_OFFER,SCREEN_OFFER,DEBBIE_OFFER].includes(workspace)){
        const page=workspace===MAIN_OFFER?'Main landing page only.':workspace===DEBBIE_OFFER?'Debbie Digital landing page only.':'Screen landing page only.';
        $('workspaceTrafficNote').textContent=d.traffic?page+' Visitors are approximate. Checkout clicks/orders count each person once.'+(workspace===SCREEN_OFFER?' Tracking starts with this update.':''):page+' Traffic is currently unavailable.';
      }
      $('workspaceSummaryNote').textContent=(d.status==='not_configured'?'Paystack orders not configured. ':d.status==='draft'?'Draft · checkout closed. ':d.status==='paused'?'Paused · checkout closed. ':'')+(workspace===DEBBIE_OFFER?'Paystack · 15-course bundle only. ':'Checkouts count each buyer once; paid buyers leave Ongoing. Paid orders use payment date; other orders use checkout date. Selar sales are not included.');
      if(workspace===DEBBIE_OFFER){const legacy=make('a','Flutterwave · previous orders ↗');legacy.href='https://admin.salesadsacademy.online/orders';$('workspaceSummaryNote').append(legacy);}
    }).catch(err=>{
      if(request!==statsRequest)return;
      if(err.status===401||err.status===403){showLogin();return}
      if(quiet){$('statsUpdated').textContent='Refresh delayed · showing last data';return}
      $('statsUpdated').textContent='Unable to load selected dates';
      $('workspaceSummaryNote').textContent='Refresh to try again.';
    }).finally(()=>{if(request===statsRequest)statsInFlight=false});
    return;
  }
  if(refresh)delete statsCache[query];
  if(statsCache[query]){renderStats(statsCache[query]);statsInFlight=false;return}
  if(!quiet)$('statsUpdated').textContent='Refreshing…';
  refreshApi('/api/admin/stats?'+query).then(d=>{if(request===statsRequest){statsCache[query]=d;renderStats(d)}}).catch(err=>{
    if(request!==statsRequest)return;
    if(err.status===401||err.status===403){showLogin();return}
    if(quiet){$('statsUpdated').textContent='Refresh delayed · showing last data';return}
    if(range==='today'){drawFunnelFallback();return}
    $('statsUpdated').textContent='Unable to load selected dates';
    for(const id of ['metrics','checkoutSteps','checkoutFeedback','pendingPaymentStatuses','recoveryMetrics','prodStats','bars','barsHour'])$(id).replaceChildren();
    renderGuideCountries(null);
    $('onlineCount').textContent='—';$('recoveryStatus').textContent='';$('statsCard').classList.add('hide');
  }).finally(()=>{if(request===statsRequest)statsInFlight=false});
}
function pct(a,b){return b?Math.round(a/b*1000)/10:0}
const checkoutConv=(paid,started)=>started?pct(Math.min(paid,started),started)+'% ('+Math.min(paid,started)+'/'+started+')':'—';
function delta(cur,prev,fmt){
  if(prev===null||prev===undefined)return '';
  const v=cur-prev;
  if(v===0)return '';
  const t=(v>0?'+':'-')+fmt(Math.abs(v));
  return ' <b class="dlt '+(v>0?'up':'down')+'">'+t+'</b>';
}
function renderGuideCountries(rows){
  const host=$('guideCountryRows');
  if(!host)return;
  const labels=[['NG','Nigeria'],['GH','Ghana'],['KE','Kenya'],['ZA','South Africa'],['OTHER','Other'],['UNKNOWN','Unknown']];
  if(!Array.isArray(rows)||!rows.length){
    const cell=make('td',Array.isArray(rows)?'No country data for these dates.':'Country data is unavailable.');
    cell.colSpan=3;
    const tr=make('tr');tr.append(cell);host.replaceChildren(tr);
    return;
  }
  const byCode=new Map(rows.map(row=>[row.country,row]));
  host.replaceChildren(...labels.map(([code,label])=>{
    const row=byCode.get(code)||{}, tr=make('tr'), head=make('th',label);
    head.scope='row';
    tr.append(head,make('td',Number(row.visitors||0).toLocaleString('en-NG')),make('td',Number(row.selar_clicks||0).toLocaleString('en-NG')));
    return tr;
  }));
}
function renderStats(d){
  for(const w of Object.values(ADS_WORKSPACES))renderAdsTraffic(d[w.key],w.node);
  renderGuideCountries(d.guide_country_traffic);
  const promo=$('decemberPromoRows');
  if(promo){
    const labels={'promo-skillspark':'14+ Courses','promo-screen':'Screen'};
    if(Array.isArray(d.december_promo_traffic))promo.replaceChildren(...d.december_promo_traffic.map(row=>{
      const tr=make('tr'),label=make('th',labels[row.source]||'December Promo');
      label.scope='row';
      tr.append(label,...['views','visitors','video_plays','checkout_clicks','started','paid'].map(k=>make('td',(Number(row[k])||0).toLocaleString('en-NG'))));
      return tr;
    }));
    else {const tr=make('tr'),cell=make('td','Promo tracking is unavailable.');cell.colSpan=7;tr.append(cell);promo.replaceChildren(tr);}
  }
  const t=d.totals||{};
  const clef=d.clef_direct_checkout;
  const clefNode=$('clefCheckout');
  if(clefNode){
    if(!clef){clefNode.replaceChildren(make('span','Tracking unavailable.'))}
    else clefNode.replaceChildren(...[['Landing views','landing_views'],['Telegram clicks','telegram_clicks'],['Checkout views','payment_views'],['Started form','form_starts'],['Submitted','submits'],['Paystack opened','paystack_opened'],['Orders started','orders'],['Pending','pending'],['Paid','paid']].map(([label,key])=>{const node=make('div',undefined,'activity-metric');node.append(make('strong',String(clef[key]||0)),make('span',label));return node;}));
  }
  const steps=d.checkout_steps||{};
  $('checkoutSteps').replaceChildren(...[['Course clicks','course_click'],['Opened','checkout_open'],['Submitted','checkout_submit'],['Payment opened','checkout_redirect'],['Errors','checkout_error'],['Previews','preview_view']].map(([label,key])=>{const node=make('div',undefined,'activity-metric');node.append(make('span',label),make('b',String(steps[key]||0)));return node}));
  $('checkoutFeedback').replaceChildren(...[['Payment trouble','checkout_feedback_payment'],['Price','checkout_feedback_price'],['Course question','checkout_feedback_course'],['Just browsing','checkout_feedback_browsing']].map(([label,key])=>{const node=make('div',undefined,'activity-metric');node.append(make('span',label),make('b',String(steps[key]||0)));return node;}));
  const statuses = d.pending_payment_statuses;
  const statusCards = (statuses || []).map(({ status, n }) => {
    const card = make('div', undefined, 'activity-metric');
    card.append(make('span', status === 'unchecked' ? 'Unchecked' : status==='failed' ? 'Failed at Paystack' : 'Pending · '+String(status||'').replaceAll('_',' ')), make('b', String(n)));
    return card;
  });
  $('pendingPaymentStatuses')?.replaceChildren(...(statusCards.length ? statusCards :
    [make('span', statuses ? 'No pending/unpaid payments' : 'Unavailable', 'muted')]));
  const recovery=d.recovery;$('recoveryStatus').textContent=recovery?(recovery.enabled?(recovery.single_enabled?'Promo · one email after opt-in':'Active'):'Disabled'):'Unavailable';$('recoveryMetrics').replaceChildren(...(recovery?[['Older first reminder',recovery.first],['Older final reminder',recovery.final],['Queued',recovery.queued],['Emails sent',recovery.sent_in_range??'—'],['Failed',recovery.failed],['Orders paid after reminder',recovery.recovered],['Revenue after reminder','₦'+(recovery.revenue_kobo/100).toLocaleString('en-NG')]]:[]).map(([label,value])=>{const node=make('div',undefined,'activity-metric');node.append(make('span',label),make('b',String(value)));return node}));
  const pr=d.prev;
  const short={today:'today',yesterday:'yesterday','7d':'7 days',all:'all time'}[d.range]||'today';
  $('statsUpdated').textContent=refreshTime();
  const dl=(cur,prev,fmt)=>(prev===null||prev===undefined)?'':delta(cur,prev,fmt);
  paintTiles([
    {l:'Revenue',v:naira(t.revenue_kobo||0),hl:true},
    {l:'Paid orders',v:String(t.paid||0)},
    ...overviewTrafficTiles(t,d.december_promo_traffic),
    {l:'Original site visitors',v:String(t.visitors||0)},
    {l:'Clicked on Selar',v:String(steps.selar_click||0)},
    {l:'Unique checkouts',v:String(t.started||0)},
    {l:'Conversion',v:t.visitors?pct(t.paid,t.visitors)+'%':'—'},
    {l:'Checkout conversion',v:checkoutConv(t.cohort_paid??t.paid,t.started)},
    {l:'Pending/unpaid (30m+)',v:String(t.pending_unpaid??t.abandoned??0)}
  ]);
  $('onlineCount').textContent=String(t.online||0);
  const sc=$('statsCard');
  const days=(d.daily||[]).filter(x=>x.visitors||x.started||x.paid);
  const hrs=d.hourly||[];
  sc.classList.toggle('hide',!days.length&&!hrs.length&&!((d.products||[]).length));
  const hs=$('hourSection'),hw=$('hourWrap'),he=$('hourEmpty');
  const hourly=d.range==='today'||d.range==='yesterday'||(d.range==='custom'&&d.from===d.to);
  $('dailySection').classList.toggle('hide',hourly);
  if(hs)hs.classList.toggle('hide',!hourly);
  if(hw){
    hw.classList.toggle('hide',!hrs.length);
    if(he)he.style.display=hrs.length?'none':'';
    if(hrs.length){
      const hv=Math.max(...hrs.map(x=>Math.max(x.visitors||0,x.views||0)),1),hp=hv;
      const cells=[];
      for(let i=0;i<24;i++){
        const x=hrs.find(y=>Number(y.h)===i)||{visitors:0,views:0};
        const bar=make('div',undefined,'bar');
        const bt=make('div',undefined,'bt');
        const iv=make('i');iv.className='v';iv.style.height=Math.max(x.visitors?2:0,Math.round(x.visitors/hv*100))+'%';iv.title=i+':00 Lagos · '+x.visitors+' visitors';
        const ip=make('i');ip.className='p';ip.style.height=Math.max(x.views?2:0,Math.round(x.views/hp*100))+'%';ip.title=i+':00 Lagos · '+x.views+' views';
        bt.append(iv,ip);bar.append(bt,make('small',i%2?'':String(i)));cells.push(bar);
      }
      $('barsHour').replaceChildren(...cells);
    }
  }
  if(days.length){
    const max=Math.max(...days.map(x=>Math.max(x.visitors||0,x.paid||0)),1);
    const maxP=max;
    const step=Math.max(1,Math.ceil(days.length/8));
    $('bars').replaceChildren(...days.map((x,idx)=>{
      const bar=make('div',undefined,'bar');
      const bt=make('div',undefined,'bt');
      const iv=make('i');iv.className='v';iv.style.height=Math.round((x.visitors||0)/max*100)+'%';iv.title=x.d+': '+x.visitors+' visitors';
      const ip=make('i');ip.className='p';ip.style.height=Math.round((x.paid||0)/maxP*100)+'%';ip.title=x.d+': '+x.paid+' paid';
      bt.append(iv,ip);
      const sm=make('small',idx%step?'':x.d.slice(5));
      bar.append(bt,sm);
      return bar;
    }));
  }else $('bars').replaceChildren();
  const ps=$('prodStats');
  ps.replaceChildren();
  for(const x of (d.products||[])){
    const r=make('div',undefined,'product-activity');
    r.append(make('b',x.name,'activity-product-name'));
    const values=make('div',undefined,'activity-metrics');
    for(const [label,value] of [['Buyers started',x.people_started??x.started??0],['Paid orders',x.paid||0],['Revenue',naira(x.revenue_kobo||0)]]){
      const cell=make('div',undefined,'activity-metric');cell.append(make('span',label),make('b',String(value)));values.append(cell);
    }
    r.append(values);
    ps.append(r);
  }
  if(!(d.products||[]).length)ps.append(make('div','No product activity','empty'));
}
initDates('stats',value=>{statsDates=value;setDateIndicator('stats',value);loadStats('custom',true)});
document.addEventListener('click',e=>{const b=e.target.closest('#rangeChips .chip-btn');if(b){setDateIndicator('stats',null);syncDateFields('stats',b.dataset.range);loadStats(b.dataset.range,true)}});
$('refreshStats').addEventListener('click',()=>loadStats(statsRange,true));

function renderProducts(){
  syncWorkspace();
  const filter=$('productFilter'),selected=filter.value;filter.replaceChildren();const all=make('option','All products');all.value='';filter.append(all);
  for(const p of data.products){const option=make('option',p.name);option.value=p.slug;filter.append(option)}
  const scoped=!!workspace;
  if(scoped&&!data.products.some(p=>p.slug===workspace)){const option=make('option',workspaceName(workspace));option.value=workspace;filter.append(option)}
  filter.value=scoped?workspace:data.products.some(p=>p.slug===selected)?selected:'';
  filter.disabled=scoped;
  const root=$('productCards');root.replaceChildren();
  const visibleProducts=scoped?data.products.filter(p=>p.slug===workspace):data.products;
  if(!visibleProducts.length){root.append(make('div',ADS_WORKSPACES[workspace]?ADS_WORKSPACES[workspace].label+' is a traffic workspace — see Overview for its statistics.':scoped?'This product has not been set up yet.':'No products','empty'));return}
  for(const p of visibleProducts){
    const row=make('div',undefined,'prow');
    const main=make('div',undefined,'pmain');
    main.append(make('div',p.name,'pname'));
    const meta=make('div',undefined,'pmeta');
    meta.append(chip(p.status),make('span',naira(p.price_kobo)));
    meta.append(make('span',p.type==='mentorship'?(p.resource_url?'✓ Link added':'→ Telegram'):(p.resource_url?'✓ Link added':'✗ No link'),p.resource_url||p.type==='mentorship'?'ok-l':'no-l'));
    if(p.sold_count!==undefined)meta.append(make('span',(p.sold_count||0)+' sold · '+naira(p.revenue_kobo||0)+(p.last_sold?' · '+String(p.last_sold).slice(5,10):''),p.sold_count?'ok-l':'no-l'));
    main.append(meta);
    if(p.slug===SCREEN_OFFER)main.append(make('p',p.status==='draft'?'Draft · checkout closed. Screen checkout is managed separately.':'Screen checkout is managed separately from this product status.','muted'));
    row.append(main);
    const acts=make('div',undefined,'pacts');
    if(p.slug!==SCREEN_OFFER&&(p.status==='published'||p.status==='paused')){
      const tog=make('button',p.status==='published'?'Pause':'Resume','ghost small');tog.type='button';
      tog.addEventListener('click',async()=>{tog.disabled=true;
        try{
          await api('/api/admin/products',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'update',id:p.id,slug:p.slug,name:p.name,description:p.description||'',type:p.type,price_kobo:p.price_kobo,status:p.status==='published'?'paused':'published',resource_url:p.resource_url||''})});
          const refreshed=await api('/api/admin/products');data.products=refreshed.products||[];renderProducts();
        }catch(err){msg('mainNotice','Could not change status: '+err.message,true);$('mainNotice').classList.remove('hide');tog.disabled=false}
      });
      acts.append(tog);
    }
    const btn=make('button','Edit','go small');btn.type='button';btn.addEventListener('click',()=>openEditor(p));
    acts.append(btn);row.append(acts);root.append(row);
  }
}

let activityRange='today',activityStatus='all',activityPage=1,activityRequest=0,activityTimer,activityDates=null;
function reminderLabel(o){
  const labels={sent:'Email sent',queued:'Email queued',failed:'Email failed',waiting:'No email sent yet',not_requested:'No opt-in',expired:'Expired'};
  if(o.reminder_status==='sent'&&o.reminder_on_retry)return 'Email sent on another attempt';
  return labels[o.reminder_status]||'—';
}
function orderSourceOffer(o){const amt=naira(o.amount_kobo),src=o.traffic_source||o.promo_source||'';if(src==='digital-clef'||(o.product_slug===MAIN_OFFER&&o.amount_kobo===350000))return 'Digital Clef direct · '+amt+' offer';if(src==='december-promo')return 'Digital Training / December Promo · '+amt+' offer';const labels={'google-ads':'Google Ads · Digital Clef','x-ads':'X Ads · Digital Clef','openai-ads':'OpenAI Ads · Digital Clef','digital-training':'Normal Digital Training','voice-for-nigeria':'Voice for Nigeria'};return (labels[src]||o.name)+' · '+amt+' offer'}
function renderOrders(result){
  const orders=result.orders||[];
  const pages=Math.max(1,Math.ceil(result.total/result.limit));
  $('orderResults').textContent=result.total+' order'+(result.total===1?'':'s')+(['all','paid'].includes(activityStatus)?' · '+naira(result.revenue_kobo)+' paid':'');
  $('orderPage').textContent='Page '+result.page+' of '+pages;
  $('previousOrders').disabled=result.page<=1;$('nextOrders').disabled=result.page>=pages;
  const tbody=$('orderRows');tbody.replaceChildren();
  if(!orders.length){
    tbody.append(make('div','No orders','empty'));return;
  }
  for(const o of orders){
    const row=make('button',undefined,'activity-row');row.type='button';
    const disp=o.display_status||o.status;const icon=make('span',disp==='paid'?'✓':disp==='pending'?'◷':'!', 'activity-icon '+disp);icon.setAttribute('aria-hidden','true');
    const main=make('span',undefined,'activity-main');main.append(make('b',orderSourceOffer(o)),make('span',o.buyer_email,'activity-customer'),make('small',(o.status==='paid'?'Paid ':'Started ')+lagosTime(o.status==='paid'?(o.paid_at||o.created_at):o.created_at)));
    if(o.reminder_status&&o.reminder_status!=='none'){
      const at=o.reminder_sent_at||o.reminder_attempt_at;
      main.append(make('small',reminderLabel(o)+(at?' · '+lagosTime(at):''),'reminder-tag '+o.reminder_status));
    }
    const side=make('span',undefined,'activity-side');side.append(make('b',naira(o.amount_kobo)),chip(disp==='pending'?'Pending/unpaid':disp));
    if(o.status==='pending'&&disp!=='failed')side.append(make('small',o.provider_status?'Paystack: '+o.provider_status.replaceAll('_',' '):'Paystack: unverified'));
    row.append(icon,main,side);row.addEventListener('click',()=>openOrder(o));tbody.append(row);
  }
}
function openOrder(o){
  const modal=$('orderModal'),body=$('orderModalBody');
  if(!modal||!body)return;
  $('orderTitle').textContent=o.reference||'Order';
  const rows=[
    ['Customer',o.buyer_email],
    ['Product',o.name],
    ['Amount',naira(o.amount_kobo)],
    ['Status',String(o.status||'').toUpperCase()],
    ['Stored status',o.status==='paid'?'Verified paid':(o.provider_status||'Unverified')],
    ['Last checked',o.provider_checked_at?lagosTime(o.provider_checked_at):'-'],
    ['Started',lagosTime(o.created_at)],
    ['Paid at',o.paid_at?lagosTime(o.paid_at):'—'],
    ['Reminder email',reminderLabel(o)],
    ['Email sent at',o.reminder_sent_at?lagosTime(o.reminder_sent_at):'—'],
    ['Email attempted',o.reminder_attempt_at?lagosTime(o.reminder_attempt_at):'—'],
    ['Paystack id',o.provider_transaction_id||'-'],
    ['Access link',o.status==='paid'?'https://voicefornigeria.com/payment?reference='+o.reference:'-']
  ];
  body.replaceChildren(...rows.map(([l,v])=>{
    const r=make('div',undefined,'pstat');r.append(make('span',l),make('b',String(v??'-')));return r;
  }));
  const gateway=make('div',undefined,'pstat');gateway.append(make('span','Live Paystack status'),make('b','Checking…'));body.append(gateway);
  api('/api/admin/payment-detail?reference='+encodeURIComponent(o.reference)).then(d=>{gateway.lastChild.textContent=[d.status,d.channel,d.reason].filter(Boolean).join(' · ')||'Unavailable'}).catch(()=>{gateway.lastChild.textContent='Unable to verify'});
  const foot=$('orderActions');foot.replaceChildren();
  const act=(t,fn)=>{const b=make('button',t,'ghost small');b.type='button';b.addEventListener('click',()=>fn(b));foot.append(b)};
  act('Copy reference',b=>copyText(o.reference,b,'Copy reference'));
  if(o.status==='paid')act('Copy access link',b=>copyText('https://voicefornigeria.com/payment?reference='+o.reference,b,'Copy access link'));
  if(o.status==='pending'){act('Copy reminder',b=>copyText(reminderMsg(o),b,'Copy reminder'));act('Copy payment link',b=>copyText('https://voicefornigeria.com/#resume='+encodeURIComponent(o.reference),b,'Copy payment link'))}
  if(o.status==='paid'||o.status==='refunded')act('Refunds',()=>{closeOrder();setTab('refunds');$('refundRef').value=o.reference});
  modal.classList.remove('hide');document.body.style.overflow='hidden';
}
function closeOrder(){const m=$('orderModal');if(m){m.classList.add('hide');document.body.style.overflow=''}}
$('orderClose').addEventListener('click',closeOrder);
$('orderModal').addEventListener('click',e=>{if(e.target===$('orderModal'))closeOrder()});
function timeAgo(s){
  const t=Date.parse(String(s||'').replace(' ','T')+'Z');
  if(isNaN(t))return '';
  const m=Math.floor((Date.now()-t)/60000);
  if(m<60)return m+' min ago';
  const h=Math.floor(m/60);
  if(h<24)return h+' hr ago';
  return Math.floor(h/24)+' d ago';
}
function lagosTime(s){const t=Date.parse(String(s||'').replace(' ','T')+'Z');return isNaN(t)?'—':new Intl.DateTimeFormat('en-NG',{timeZone:'Africa/Lagos',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}).format(new Date(t))+' WAT'}
function reminderMsg(a){
  return 'Hi, you started enrollment for '+a.name+' on Digital Training. If you still want to join, check and continue your payment here:\nhttps://voicefornigeria.com/#resume='+encodeURIComponent(a.reference)+'\nIf you have already paid, please do not pay again. Need help? https://t.me/clefdigital';
}
function copyText(text,btn,label){
  const done=()=>{if(btn){const old=btn.textContent;btn.textContent='Copied';setTimeout(()=>btn.textContent=label||old,1500)}};
  const legacy=()=>{const ta=document.createElement('textarea');ta.value=text;document.body.append(ta);ta.select();document.execCommand('copy');ta.remove();done()};
  if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(text).then(done).catch(legacy);else legacy();
}
function shortName(n){
  n=String(n||'');
  if(n.includes('Mentorship'))return 'Mentorship';
  if(n.includes('Bundle'))return 'Bundle';
  if(n.includes('Automation'))return 'Automation';
  return n.split(':')[0].split(' ')[0];
}
function refreshOrders(quiet=false){
  if(quiet&&ordersInFlight)return;
  ordersInFlight=true;
  const request=++activityRequest;
  if(false){
    $('orderRows').replaceChildren(make('div',ADS_WORKSPACES[workspace]?ADS_WORKSPACES[workspace].label+' orders are counted in Overview. Select All products to see individual orders.':'This product has not been set up yet.','empty'));
    $('orderResults').textContent='';$('orderPage').textContent='';$('ordersUpdated').textContent='';$('previousOrders').disabled=true;$('nextOrders').disabled=true;
    ordersInFlight=false;return;
  }
  const params=new URLSearchParams({range:activityRange,status:activityStatus,reminder:$('reminderFilter').value,page:String(activityPage),product:(ADS_WORKSPACES[workspace]?'':workspace)||$('productFilter').value,q:$('orderSearch').value.trim()});
  if(activityRange==='custom'&&activityDates){params.set('from',activityDates.from);params.set('to',activityDates.to)}if(ADS_WORKSPACES[workspace])params.set('source',ADS_WORKSPACES[workspace].src);params.set('product','');
  if(!quiet){$('orderResults').textContent='Loading…';$('ordersUpdated').textContent='';$('previousOrders').disabled=true;$('nextOrders').disabled=true;}
  refreshApi('/api/admin/orders?'+params.toString()).then(result=>{
    if(request!==activityRequest)return;
    const pages=Math.max(1,Math.ceil(result.total/result.limit));
    if(activityPage>pages){activityPage=pages;refreshOrders();return}
    renderOrders(result);
    $('ordersUpdated').textContent=refreshTime();
  }).catch(err=>{
    if(request!==activityRequest)return;
    if(err.status===401||err.status===403){showLogin();return}
    if(quiet){$('ordersUpdated').textContent='Refresh delayed · showing last data';return}
    $('orderResults').textContent='Unable to load orders';
    $('orderRows').replaceChildren(make('div','Refresh to try again.','empty'));
  }).finally(()=>{if(request===activityRequest)ordersInFlight=false});
}
function changeActivity(){activityPage=1;$('orderRows').replaceChildren();refreshOrders()}
initDates('activity',value=>{
  activityDates=value;activityRange='custom';setDateIndicator('activity',value);
  document.querySelectorAll('[data-activity-range]').forEach(x=>x.classList.remove('on'));changeActivity();
});
$('activityRanges').addEventListener('click',e=>{
  const b=e.target.closest('[data-activity-range]');if(!b)return;
  activityRange=b.dataset.activityRange;setDateIndicator('activity',null);syncDateFields('activity',activityRange);
  document.querySelectorAll('[data-activity-range]').forEach(x=>x.classList.toggle('on',x===b));changeActivity();
});
$('orderStatusChips').addEventListener('click',e=>{
  const b=e.target.closest('[data-order-status]');if(!b)return;
  activityStatus=b.dataset.orderStatus;
  document.querySelectorAll('[data-order-status]').forEach(x=>x.classList.toggle('on',x===b));changeActivity();
});
$('productFilter').addEventListener('change',changeActivity);
$('reminderFilter').addEventListener('change',changeActivity);
$('orderSearch').addEventListener('input',()=>{clearTimeout(activityTimer);activityTimer=setTimeout(changeActivity,250)});
$('refreshActivity').addEventListener('click',()=>refreshOrders());
$('previousOrders').addEventListener('click',()=>{if(activityPage>1){activityPage--;refreshOrders()}});
$('nextOrders').addEventListener('click',()=>{activityPage++;refreshOrders()});
function autoRefreshDashboard(){
  if(!authenticated||document.hidden||!['overview','activity'].includes(data.view))return;
  if(Date.now()-lastAutoRefresh<1500)return;
  lastAutoRefresh=Date.now();
  if(data.view==='overview')loadStats(statsRange,true,true);
  else refreshOrders(true);
}
setInterval(autoRefreshDashboard,30000);
document.addEventListener('visibilitychange',autoRefreshDashboard);
for(const event of ['focus','online','pageshow'])window.addEventListener(event,autoRefreshDashboard);
/* Product editor */
function openEditor(item){
  $('productModal').classList.remove('hide');
  document.body.style.overflow='hidden';
  $('editorTitle').textContent=item?'Edit product':'New product';
  $('productId').value=item?.id||'';
  $('name').value=item?.name||'';
  $('slug').value=item?.slug||'';
  $('description').value=item?.description||'';
  $('type').value=item?.type||'course';
  $('status').value=item?.status||'draft';
  const screen=item?.slug===SCREEN_OFFER;
  $('status').disabled=screen;$('slug').readOnly=screen;
  $('screenEditorNote').classList.toggle('hide',!screen);
  $('price').value=item?(Number(item.price_kobo)/100):5000;
  $('resource').value=item?.resource_url||'';
  msg('saveMessage','');$('name').focus();
}
function closeEditor(){$('productModal').classList.add('hide');document.body.style.overflow=''}
$('newProduct').addEventListener('click',()=>openEditor(null));
$('cancelEditor').addEventListener('click',closeEditor);
$('editorClose').addEventListener('click',closeEditor);
$('productModal').addEventListener('click',e=>{if(e.target===$('productModal'))closeEditor()});
document.addEventListener('keydown',e=>{if(e.key!=='Escape')return;if(!$('productModal').classList.contains('hide'))closeEditor();if(!$('orderModal').classList.contains('hide'))closeOrder()});
$('productForm').addEventListener('submit',async event=>{
  event.preventDefault();
  const save=$('saveProduct');save.disabled=true;save.textContent='Saving…';
  const name=$('name').value.trim();
  const payload={
    action:$('productId').value?'update':'create',id:$('productId').value,
    slug:$('slug').value.trim().toLowerCase()||slugify(name),
    name,type:$('type').value,status:$('status').value,
    description:$('description').value.trim(),
    price_kobo:Math.round(Number($('price').value)*100),
    resource_url:$('resource').value.trim()
  };
  try{
    const screen=data.products.find(p=>p.id===payload.id&&p.slug===SCREEN_OFFER);
    if(screen){payload.slug=SCREEN_OFFER;payload.status=screen.status;}
    else if(payload.slug===SCREEN_OFFER)throw new Error('Edit the existing Screen product. Screen checkout is managed separately.');
    await api('/api/admin/products',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});
    const refreshed=await api('/api/admin/products');
    data.products=refreshed.products||[];renderProducts();closeEditor();
    $('productToast').textContent='Saved.';$('productToast').classList.remove('hide');
    setTimeout(()=>$('productToast').classList.add('hide'),3000);
  }catch(err){msg('saveMessage','Could not save: '+err.message,true)}
  finally{save.disabled=false;save.textContent='Save'}
});


let refundLoading=false;
async function refreshRefunds(){
  if(!authenticated||refundLoading)return;
  refundLoading=true;
  try{
    const d=await api('/api/admin/refunds');
    if(!authenticated)return;
    const badge=$('refundCount');badge.textContent=String(d.open||0);badge.classList.toggle('hide',!d.open);
    const root=$('refundRows');root.replaceChildren();
    if(!d.requests?.length)root.append(make('p','No refund requests','empty'));
    for(const r of d.requests||[]){
      const card=make('article',undefined,'refund-card'),head=make('div',undefined,'rowhead');
      head.append(make('strong',r.buyer_email),make('strong',naira(r.amount_kobo)));card.append(head);
      card.append(make('p',r.name,'muted'));
      const status=make('div',undefined,'refund-info');
      const mainLabel=r.dispute_status?'Dispute · '+String(r.dispute_status).replaceAll('_',' '):r.status==='requested'?'Pending':String(r.status||'').replaceAll('_',' ');
      status.append(chip(mainLabel));card.append(status);
      const seenNotes=new Set();
      const note=(text,cls)=>{const v=String(text||'').trim();if(!v||seenNotes.has(v.toLowerCase()))return;seenNotes.add(v.toLowerCase());card.append(make('p',v,cls))};
      note('Received '+lagosTime(r.received_at)+(r.due_at?' · Due '+r.due_at:''),'muted');
      if(r.reason&&r.reason!=='Customer requested refund')note(r.reason);
      note(r.reference,'refund-reference');
      if(r.provider_refund_id)note('Paystack refund '+r.provider_refund_id,'muted');
      if(r.provider_checked_at)note('Last checked '+lagosTime(r.provider_checked_at),'muted');
      const buttons=make('div',undefined,'refund-buttons');
      const add=(label,cls,run)=>{const b=make('button',label,cls);b.type='button';b.addEventListener('click',async()=>{b.disabled=true;try{await run();await refreshRefunds()}catch(e){msg('refundNotice',e.message,true);await refreshRefunds()}finally{b.disabled=false}});buttons.append(b)};
      add('Check Paystack','ghost small',async()=>{await refundPost({action:'sync',reference:r.reference});msg('refundNotice','Paystack status checked.')});
      if(d.provider_ready&&r.order_status==='paid'&&r.status==='requested'&&!r.dispute_status)add('Refund '+naira(r.amount_kobo),'go small',async()=>{
        if(!window.confirm('Return '+naira(r.amount_kobo)+' to the original payment method for '+r.buyer_email+'? This submits a real refund to Paystack.'))return;
        await refundPost({action:'refund',reference:r.reference,amount_kobo:r.amount_kobo,confirm:true});msg('refundNotice','Refund submitted. Check Paystack status.');
      });
      const link=make('a','Paystack dashboard','ghost small');link.href='https://dashboard.paystack.com/';link.target='_blank';link.rel='noopener noreferrer';buttons.append(link);
      card.append(buttons);root.append(card);
    }
  }catch(e){msg('refundNotice','Refunds unavailable: '+e.message,true)}
  finally{refundLoading=false}
}
const refundPost=body=>api('/api/admin/refunds',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
$('refundRecordForm').addEventListener('submit',async e=>{
  e.preventDefault();const b=e.target.querySelector('button');b.disabled=true;
  try{await refundPost({action:'record',reference:$('refundRef').value.trim()});$('refundRef').value='';msg('refundNotice','Request recorded.');await refreshRefunds()}catch(err){msg('refundNotice',err.message,true)}finally{b.disabled=false}
});
$('refreshRefunds').addEventListener('click',refreshRefunds);
setInterval(()=>{if(authenticated&&!document.hidden)refreshRefunds()},60000);

bootstrap();
