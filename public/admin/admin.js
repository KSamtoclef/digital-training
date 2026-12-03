/* Digital Training Admin console: minimal surface, full control */
const $=id=>document.getElementById(id);
const naira=k=>'₦'+(Number(k||0)/100).toLocaleString('en-NG',{maximumFractionDigits:0});
const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const data={overview:null,products:[],media:[],view:'overview'};
let authenticated=false,loading=false,settingsLoaded=false;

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
  $('loginPage').classList.remove('hide');$('console').classList.add('hide');$('logoutBtn').classList.add('hide');
}
function showConsole(){
  authenticated=true;
  $('loginPage').classList.add('hide');$('console').classList.remove('hide');$('logoutBtn').classList.remove('hide');
}

async function bootstrap(){
  if(loading)return;loading=true;
  try{
    const [overview,prod]=await Promise.all([api('/api/admin/overview'),api('/api/admin/products')]);
    data.overview=overview;data.products=prod.products||[];
    showConsole();
    renderOverview();renderProducts();renderOrders();
    $('adminEmail').textContent=overview.admin_email||'Administrator';
    setTab(data.view);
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
  if(!['overview','products','orders','settings'].includes(name))name='overview';
  data.view=name;
  for(const button of document.querySelectorAll('[data-nav]'))
    button.classList.toggle('active',button.dataset.nav===name);
  for(const view of document.querySelectorAll('[data-section]')){
    const on=view.dataset.section===name;
    view.classList.toggle('hide',!on);
  }
  if(authenticated&&name==='orders')api('/api/admin/overview').then(o=>{data.overview=o;renderOrders()}).catch(()=>{});
  if(authenticated&&name==='settings'&&!settingsLoaded){settingsLoaded=true;Promise.all([loadCommunity(),loadMedia()])}
  window.scrollTo({top:0,behavior:'auto'});
}

function chip(value){
  const name=String(value||'draft').toLowerCase();
  return make('span',name[0].toUpperCase()+name.slice(1),'chip '+([ 'paid','published','approved'].includes(name)?'':['pending','draft','new','paused'].includes(name)?'amber':['failed','refunded','declined'].includes(name)?'red':'grey'));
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
    const l=make('div',t.l,'l');
    const v=make('div',undefined,'v');
    v.innerHTML=String(t.v)+(t.d||'');
    c.append(l,v);return c;
  }));
}
function renderOverview(){
  paintTiles([
    {l:'Revenue',v:'—'},{l:'Paid orders',v:'—'},{l:'Visitors',v:'—'},{l:'Checkout attempts',v:'—'},{l:'Paid / visitors',v:'—'},{l:'Online',v:'—'}
  ]);
  loadStats(statsRange);
}
function drawFunnelFallback(){
  const info=data.overview||{},f=info.funnel||{},card=$('funnelCard');
  paintTiles([
    {l:'Revenue today',v:naira(f.revenue_kobo||0),hl:true},
    {l:'Paid today',v:String(f.paid||0)},
    {l:'Visitors today',v:String(f.visitors||0)},
    {l:'Checkout attempts',v:String(f.started||0)},
    {l:'Paid / visitors',v:f.visitors?pct(f.paid,f.visitors)+'%':'—'},
    {l:'Online',v:String(f.online||0)}
  ]);
  if(!card)return;
  $('funnelTitle').textContent='Checkout today';
  card.querySelector('.online b').textContent=String(f.online||0);
  const rows=[['Checkout attempts',f.started],['Pending',f.pending],['Checkout completion',f.started?pct(f.paid,f.started)+'%':'—']];
  $('funnelInsight').textContent='Detailed period data is unavailable. Showing today’s overview.';
  card.querySelector('.fn-rows').replaceChildren(...rows.map(([l,v])=>{
    const c=make('div',undefined,'cell');c.append(make('span',l,'l'),make('b',String(v||0)));return c;
  }));
  const sc=$('statsCard');if(sc)sc.classList.add('hide');
}
const RANGES={today:'Today',yesterday:'Yesterday','7d':'Last 7 days',all:'All time'};
let statsRange='today',statsCache={};
let statsRequest=0;
function loadStats(range,refresh){
  statsRange=range;
  const request=++statsRequest;
  document.querySelectorAll('#rangeChips .chip-btn').forEach(b=>b.classList.toggle('on',b.dataset.range===range));
  if(refresh)delete statsCache[range];
  if(statsCache[range]){renderStats(statsCache[range]);return}
  $('statsUpdated').textContent='Refreshing metrics…';
  api('/api/admin/stats?range='+encodeURIComponent(range)).then(d=>{statsCache[range]=d;if(request===statsRequest)renderStats(d)}).catch(()=>{if(request===statsRequest){$('statsUpdated').textContent='Unable to refresh';drawFunnelFallback()}});
}
function pct(a,b){return b?Math.round(a/b*1000)/10:0}
function delta(cur,prev,fmt){
  if(prev===null||prev===undefined)return '';
  const v=cur-prev;
  if(v===0)return '';
  const t=(v>0?'+':'-')+fmt(Math.abs(v));
  return ' <b class="dlt '+(v>0?'up':'down')+'">'+t+'</b>';
}
function renderStats(d){
  const t=d.totals||{},card=$('funnelCard');
  if(!card)return;
  const pr=d.prev;
  const short={today:'today',yesterday:'yesterday','7d':'7 days',all:'all time'}[d.range]||'today';
  $('statsUpdated').textContent='Updated '+new Intl.DateTimeFormat('en-NG',{timeZone:'Africa/Lagos',hour:'2-digit',minute:'2-digit'}).format(new Date())+' WAT';
  const dl=(cur,prev,fmt)=>(prev===null||prev===undefined)?'':delta(cur,prev,fmt);
  paintTiles([
    {l:'Revenue '+short,v:naira(t.revenue_kobo||0),hl:true,d:dl(t.revenue_kobo||0,pr?pr.revenue_kobo:null,n=>naira(n))},
    {l:'Paid orders '+short,v:String(t.paid||0),d:dl(t.paid,pr?pr.paid:null,n=>String(n))},
    {l:'Visitors '+short,v:String(t.visitors||0),d:dl(t.visitors,pr?pr.visitors:null,n=>String(n))},
    {l:'Checkout attempts',v:String(t.started||0)},
    {l:'Paid / visitors',v:t.visitors?pct(t.paid,t.visitors)+'%':'—'},
    {l:'Online now',v:String(t.online||0)}
  ]);
  $('funnelTitle').textContent='Checkout '+short;
  card.querySelector('.online b').textContent=String(t.online||0);
  const rows=[];
  rows.push(['Checkout attempts',t.started||0,dl(t.started,pr?pr.started:null,n=>String(n))]);
  rows.push(['Abandoned checkouts',t.abandoned||0,'']);
  rows.push(['Checkout completion',t.started?pct(t.paid,t.started)+'%':'—','']);
  rows.push(['Attempts / visitors',t.visitors?pct(t.started,t.visitors)+'%':'—','']);
  $('funnelInsight').textContent=!t.visitors?'No visitor data for this period.':!t.started?'Visitors are arriving. Review the offer and enrollment button to encourage checkout activity.':!t.paid?'Check unfinished orders and the payment experience. No paid orders are recorded in this period.':'Compare the visitor and checkout ratios across periods to identify where people drop off. These are aggregate counts, not individual visitor tracking.';
  if(t.aov_kobo)rows.push(['Avg order',naira(t.aov_kobo),'']);
  if(t.new_buyers)rows.push(['New buyers',t.new_buyers,'']);
  if(t.repeat_buyers)rows.push(['Repeat',t.repeat_buyers,'']);
  if(t.failed)rows.push(['Failed',t.failed,'']);
  if(t.applications)rows.push(['Applications',t.applications,'']);
  card.querySelector('.fn-rows').replaceChildren(...rows.map(([l,v,x])=>{
    const c=make('div',undefined,'cell');
    const b=make('b',String(v));
    if(x)b.innerHTML=String(v)+x;
    c.append(make('span',l,'l'),b);
    return c;
  }));
  const sc=$('statsCard');
  const days=(d.daily||[]).filter(x=>x.visitors||x.started||x.paid);
  const hrs=d.hourly||[];
  sc.classList.toggle('hide',!days.length&&!hrs.length&&!((d.products||[]).length));
  const hs=$('hourSection'),hw=$('hourWrap'),he=$('hourEmpty');
  const hourly=d.range==='today'||d.range==='yesterday';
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
  for(const x of (d.products||[]).slice(0,4)){
    const r=make('div',undefined,'pstat');
    r.append(make('span',x.name),make('b',x.paid+' sold · '+naira(x.revenue_kobo)));
    ps.append(r);
  }
  if(!(d.products||[]).length)ps.append(make('div','No sales in this period.','empty'));
  const gs=$('pageStats');
  gs.replaceChildren();
  for(const x of (d.pages||[]).slice(0,4)){
    const r=make('div',undefined,'pstat');
    r.append(make('span',x.slug||'/'),make('b',x.views+' views · '+x.visitors+' visitors'));
    gs.append(r);
  }
  if(!(d.pages||[]).length)gs.append(make('div','No traffic data.','empty'));
}
document.addEventListener('click',e=>{const b=e.target.closest('#rangeChips .chip-btn');if(b)loadStats(b.dataset.range,true)});
$('refreshStats').addEventListener('click',()=>loadStats(statsRange,true));

function renderProducts(){
  const root=$('productCards');root.replaceChildren();
  if(!data.products.length){root.append(make('div','No products yet. Add one.','empty'));return}
  for(const p of data.products){
    const row=make('div',undefined,'prow');
    const main=make('div',undefined,'pmain');
    main.append(make('div',p.name,'pname'));
    const meta=make('div',undefined,'pmeta');
    meta.append(chip(p.status),make('span',naira(p.price_kobo)));
    meta.append(make('span',p.type==='mentorship'?(p.resource_url?'✓ Link added':'→ Telegram'):(p.resource_url?'✓ Link added':'✗ No link'),p.resource_url||p.type==='mentorship'?'ok-l':'no-l'));
    if(p.sold_count!==undefined)meta.append(make('span',(p.sold_count||0)+' sold · '+naira(p.revenue_kobo||0)+(p.last_sold?' · '+String(p.last_sold).slice(5,10):''),p.sold_count?'ok-l':'no-l'));
    main.append(meta);row.append(main);
    const acts=make('div',undefined,'pacts');
    if(p.status==='published'||p.status==='paused'){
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

function renderOrders(){
  const all=data.overview?.recent_orders||[];
  const selected=$('orderFilter').value;
  const term=($('orderSearch')?.value||'').trim().toLowerCase();
  let orders=selected==='all'?all:all.filter(x=>x.status===selected);
  if(term)orders=orders.filter(x=>String(x.buyer_email||'').toLowerCase().includes(term)||String(x.reference||'').toLowerCase().includes(term)||String(x.name||'').toLowerCase().includes(term));
  const tbody=$('orderRows');tbody.replaceChildren();
  if(!orders.length){
    const tr=make('tr'),cell=make('td');cell.colSpan=4;
    cell.append(make('div',term?'No match.':'Nothing here yet.','empty'));tr.append(cell);tbody.append(tr);renderAbandoned();return;
  }
  for(const o of orders){
    const tr=make('tr');tr.className='oclick';tr.tabIndex=0;
    tr.append(td(o.buyer_email,undefined,(o.created_at||'')+' UTC'),td(o.name),td(naira(o.amount_kobo)));
    const st=make('td');st.append(chip(o.status));tr.append(st);
    tr.addEventListener('click',()=>openOrder(o));
    tr.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openOrder(o)}});
    tbody.append(tr);
  }
  renderAbandoned();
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
    ['Started',(o.created_at||'-')+' UTC'],
    ['Paid at',o.paid_at?o.paid_at+' UTC':'-'],
    ['Paystack id',o.provider_transaction_id||'-'],
    ['Access link',o.status==='paid'?'https://voicefornigeria.com/payment?reference='+o.reference:'-']
  ];
  body.replaceChildren(...rows.map(([l,v])=>{
    const r=make('div',undefined,'pstat');r.append(make('span',l),make('b',String(v??'-')));return r;
  }));
  const foot=$('orderActions');foot.replaceChildren();
  const act=(t,fn)=>{const b=make('button',t,'ghost small');b.type='button';b.addEventListener('click',()=>fn(b));foot.append(b)};
  act('Copy reference',b=>copyText(o.reference,b,'Copy reference'));
  if(o.status==='paid')act('Copy access link',b=>copyText('https://voicefornigeria.com/payment?reference='+o.reference,b,'Copy access link'));
  if(o.status==='pending')act('Copy reminder',b=>copyText(reminderMsg({name:o.name,buyer_email:o.buyer_email,slug:o.slug||''}),b,'Copy reminder'));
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
function reminderMsg(a){
  const ends={'youtube-automation':'28 Nov','youtube-automation-mentorship':'30 Nov','creator-bundle':'30 Nov'};
  return 'Hi, you started your order for '+a.name+' on Digital Training but you did not finish the payment.\nPick it up right here, your details are already filled in:\nhttps://voicefornigeria.com/?resume='+a.buyer_email+'&course='+a.slug+'\nIt takes less than a minute and your access starts the moment payment clears. The launch price ends '+(ends[a.slug]||'soon')+'.';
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
function renderAbandoned(){
  const card=$('abandonedCard');
  if(!card)return;
  const list=data.overview?.abandoned||[];
  card.style.display=list.length?'':'none';
  const box=$('abandonedRows');
  box.replaceChildren();
  for(const a of list){
    const line=document.createElement('div');
    line.style.cssText='display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid #ececec';
    const info=document.createElement('div');
    info.style.cssText='flex:1;min-width:0';
    const b=document.createElement('b');
    b.textContent=a.buyer_email;
    b.style.cssText='display:block;font-size:13px;word-break:break-all';
    const small=document.createElement('div');
    small.style.cssText='font-size:12px;color:#667';
    small.textContent=shortName(a.name)+' \u00b7 '+naira(a.amount_kobo)+' \u00b7 '+timeAgo(a.created_at);
    info.append(b,small);
    const btn=document.createElement('button');
    btn.className='btn';btn.type='button';btn.textContent='Copy reminder';
    btn.onclick=()=>copyText(reminderMsg(a),btn,'Copy reminder');
    line.append(info,btn);
    box.append(line);
  }
}
$('orderFilter').addEventListener('change',renderOrders);
$('orderSearch').addEventListener('input',renderOrders);
setInterval(()=>{
  if(!authenticated||document.hidden)return;
  if(data.view==='overview')loadStats(statsRange,true);
  else if(data.view==='orders')api('/api/admin/overview').then(o=>{data.overview=o;if(data.view==='orders')renderOrders()}).catch(()=>{});
},60000);
document.addEventListener('visibilitychange',()=>{
  if(document.hidden||!authenticated)return;
  if(data.view==='overview')loadStats(statsRange,true);
  else if(data.view==='orders')api('/api/admin/overview').then(o=>{data.overview=o;if(data.view==='orders')renderOrders()}).catch(()=>{});
});

/* Community links */
async function loadCommunity(){
  try{
    const s=(await api('/api/admin/settings')).settings||{};
    $('telegramChannel').value=s.telegram_channel_url||'';
    $('telegramPersonal').value=s.telegram_personal_url||'';
    $('contactEmailInput').value=s.contact_email||'';
    $('courseDeadline').value=String(s.course_deadline||'').slice(0,16);
    $('mentorDeadline').value=String(s.mentor_deadline||'').slice(0,16);
  }catch{}
}
$('communityForm').addEventListener('submit',async event=>{
  event.preventDefault();
  const save=$('saveCommunity');save.disabled=true;save.textContent='Saving…';msg('communityMessage','');
  try{
    await api('/api/admin/settings',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({settings:{
    telegram_channel_url:$('telegramChannel').value.trim(),
    telegram_personal_url:$('telegramPersonal').value.trim(),
    contact_email:$('contactEmailInput').value.trim(),
    course_deadline:$('courseDeadline').value.trim(),
    mentor_deadline:$('mentorDeadline').value.trim()
    }})});
    msg('communityMessage','Saved. Live on the website now.');
  }catch(err){msg('communityMessage','Could not save: '+err.message,true)}
  finally{save.disabled=false;save.textContent='Save links'}
});

/* Proof images */
async function loadMedia(){
  try{
    const rsp=await api('/api/admin/media');data.media=rsp.items||[];renderMedia();
  }catch{renderMedia()}
}
function renderMedia(){
  const box=$('mediaBox');if(box){const smy=box.querySelector('summary');if(smy)smy.textContent='Proof images · '+data.media.length}
  const root=$('mediaRows');root.replaceChildren();
  if(!data.media.length){root.append(make('div','No images yet. Add one.','empty'));return}
  for(const item of data.media){
    const row=make('div',undefined,'mrow');
    const img=document.createElement('img');img.src=/^https?:/i.test(item.image)||String(item.image||'').startsWith('/')?item.image:'/'+item.image;img.alt='';img.loading='lazy';
    const cols=make('div',undefined,'cols');
    const url=make('input',undefined,'f');url.type='url';url.placeholder='Image link (https://… or testimonials/proof-1.jpg)';url.value=item.image;
    const cap=make('input',undefined,'f');cap.placeholder='Caption (e.g. US$3.9k in 28 days)';cap.value=item.caption||'';cap.maxLength=160;
    const lab=make('input',undefined,'f');lab.placeholder='Stats line (optional)';lab.value=item.label||'';lab.maxLength=160;
    cols.append(url,cap,lab);
    const del=make('button','✕','mdel');del.type='button';del.addEventListener('click',()=>{data.media.splice(data.media.indexOf(item),1);renderMedia()});
    url.addEventListener('input',()=>{item.image=url.value.trim();img.src=/^https?:/i.test(item.image)||item.image.startsWith('/')?item.image:'/'+item.image});
    cap.addEventListener('input',()=>item.caption=cap.value);
    lab.addEventListener('input',()=>item.label=lab.value);
    row.append(img,cols,del);root.append(row);
  }
}
$('addMedia').addEventListener('click',()=>{data.media.push({image:'',caption:'',label:''});renderMedia();msg('mediaMessage','')});
$('saveMedia').addEventListener('click',async()=>{
  const save=$('saveMedia');save.disabled=true;save.textContent='Saving…';msg('mediaMessage','');
  const items=data.media.map(x=>({image:String(x.image||'').trim(),caption:String(x.caption||'').trim(),label:String(x.label||'').trim()})).filter(x=>x.image);
  try{
    await api('/api/admin/media',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({items})});
    msg('mediaMessage','Saved. Proof wall updated on the website.');
    data.media=items;renderMedia();
  }catch(err){msg('mediaMessage','Could not save: '+err.message,true)}
  finally{save.disabled=false;save.textContent='Save images'}
});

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
    await api('/api/admin/products',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});
    const refreshed=await api('/api/admin/products');
    data.products=refreshed.products||[];renderProducts();closeEditor();
    $('productToast').textContent='Saved.';$('productToast').classList.remove('hide');
    setTimeout(()=>$('productToast').classList.add('hide'),3000);
  }catch(err){msg('saveMessage','Could not save: '+err.message,true)}
  finally{save.disabled=false;save.textContent='Save'}
});

bootstrap();
