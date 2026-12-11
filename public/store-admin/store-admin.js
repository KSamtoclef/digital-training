const ui = id => document.getElementById(id);
const money=new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN',maximumFractionDigits:2});
const num=new Intl.NumberFormat('en-NG');
const formatter=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Lagos',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',year:'numeric'});
const clock=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Lagos',hour:'numeric',minute:'2-digit',hour12:true});
const labels={masterclass:'December AI Video Masterclass',youtube:'YouTube Automation'};
const trafficLabels={view:'Page views',course_click:'Offer clicks',checkout_open:'Checkout opened',checkout_submit:'Pay clicked',checkout_redirect:'Sent to Paystack',checkout_error:'Checkout errors'};
let current={store:'masterclass',page:1,view:'overview',search:''},requestNo=0;
const today=new Date(Date.now()+3600000).toISOString().slice(0,10);
for(const k of ['from','to']){ui(k).value=today;ui(k).max=today}
function node(tag,value,cls){const n=document.createElement(tag);if(value!==undefined)n.textContent=value;if(cls)n.className=cls;return n}
function msg(id,value){ui(id).textContent=value;ui(id).hidden=!value}
function title(raw){return String(raw??'Not recorded').replace(/[_-]/g,' ').replace(/^./,m=>m.toUpperCase())}
function formatDate(utc){if(!utc)return '—';const d=new Date(utc.includes('T')?utc:utc.replace(' ','T')+'Z');return Number.isFinite(d.getTime())?formatter.format(d):'—'}
function tile(label,value){const n=node('div',undefined,'tile');n.append(node('small',label),node('strong',value));return n}
function dataList(root,items){root.replaceChildren(...items.map(([label,value])=>{const li=node('li');li.append(node('span',label),node('strong',value));return li}))}
async function api(path,options){
  const r=await fetch(path,{credentials:'same-origin',cache:'no-store',...options});
  const b=await r.json().catch(()=>({}));
  if(!r.ok){const e=new Error(b.message||b.error||'Request failed.');e.status=r.status;throw e}
  return b;
}
function showLogin(reason){
  ui('loading').hidden=true;ui('logout').hidden=true;ui('dashboard').hidden=true;ui('login').hidden=false;
  for(const id of ['metrics','orders','traffic','delivery'])ui(id).replaceChildren();
  msg('loginError',reason||'');
}
function showDashboard(){ui('loading').hidden=true;ui('login').hidden=true;ui('dashboard').hidden=false;ui('logout').hidden=false}
function showSection(container,heading,rows,empty){
  container.append(node('h3',heading));
  if(!rows.length){container.append(node('p',empty,'muted'));return}
  const list=node('ul',undefined,'data-list');dataList(list,rows.map(x=>[title(x.status),num.format(x.n)]));container.append(list)
}
function setView(view){
  current.view=view;
  for(const b of document.querySelectorAll('[data-view]'))b.setAttribute('aria-pressed',String(b.dataset.view===view));
  ui('overviewView').hidden=view!=='overview';ui('ordersView').hidden=view!=='orders';ui('settingsView').hidden=view!=='settings';
  ui('filterRow').hidden=view==='settings';
}
function chart(rows){
  const box=ui('dailyChart');box.replaceChildren();
  if(!rows.length){box.append(node('p','No paid sales in this period.','muted'));return}
  const max=Math.max(1,...rows.map(r=>Number(r.gross_kobo)));
  const bars=node('div',undefined,'bar-list');
  for(const r of rows){
    const row=node('div',undefined,'bar-row'),amount=money.format(Number(r.gross_kobo)/100),bar=node('meter');
    bar.min=0;bar.max=max;bar.value=Number(r.gross_kobo);bar.setAttribute('aria-label',r.d+' paid sales, '+amount);
    row.append(node('span',r.d),bar,node('output',amount));bars.append(row)
  }
  box.append(bars);
}
function settingsProduct(p){
  if(!p){dataList(ui('settings'),[['Product','Not available']]);return}
  dataList(ui('settings'),[['Product',p.name],['Status',title(p.status)],['Current price',money.format(Number(p.effective_price_kobo??p.price_kobo??0)/100)],['Payment provider','Paystack'],['Order source','Existing Digital Training checkout'],['Traffic coverage',current.store==='masterclass'?'Original Masterclass page only':'Shared historic page; unavailable by product']]);
}
function render(d){
  const m=d.metrics||{},f=v=>num.format(v??0);
  ui('storeTitle').textContent=d.label;chart(d.chart||[]);settingsProduct(d.product);
  ui('metrics').replaceChildren(
    tile('Gross paid sales',money.format((m.gross_kobo||0)/100)),tile('Paid orders',f(m.paid)),tile('Checkouts created',f(m.started)),tile('Locally pending',f(m.pending)),tile('Failed attempts',f(m.failed)),tile('Checkout conversion',m.started?new Intl.NumberFormat('en-NG',{style:'percent',maximumFractionDigits:1}).format((m.cohort_paid||0)/m.started):'—')
  );
  const byEvent=Object.fromEntries((d.events||[]).map(e=>[e.kind,e]));
  ui('trafficNote').textContent=d.events===null?'Historic YouTube traffic was recorded on a shared page and cannot be separated. Order and sales figures above are YouTube-only.':'Current storefront activity only. Visits on the separate Pages copy are not included. Unique visitors are estimates.';
  dataList(ui('traffic'),d.events===null?[]:[['Approx. visitors',f(byEvent.view?.approx_visitors)],...Object.entries(trafficLabels).map(([key,label])=>[label,f(byEvent[key]?.n)])]);
  const delivery=ui('delivery');delivery.replaceChildren();
  showSection(delivery,'Paystack status for locally pending orders',d.provider,'No pending orders for this period.');
  showSection(delivery,'Purchase access email for paid orders',d.delivery,'No paid orders for this period.');
  ui('orders').replaceChildren(...d.orders.map(o=>{
    const row=node('tr');
    for(const value of [o.reference,o.buyer_email,money.format(Number(o.amount_kobo||0)/100),title(o.status),title(o.provider_status),title(o.access_status),formatDate(o.status==='paid'?(o.paid_at||o.created_at):o.created_at)])row.append(node('td',value));
    return row;
  }));
  const from=(d.page-1)*d.page_size+1,last=Math.min(d.page*d.page_size,d.total);
  ui('orderEmpty').textContent=d.orders.length?'':'No orders match these filters.';
  ui('pageText').textContent=d.orders.length?f(from)+'–'+f(last)+' of '+f(d.total):'';
  ui('prev').disabled=d.page<=1;ui('next').disabled=last>=d.total;
  ui('updated').textContent='Updated '+clock.format(new Date(d.updated_at))+' WAT';
  ui('report').hidden=false;setView(current.view);
}
async function refresh(){
  const n=++requestNo,params=new URLSearchParams({store:current.store,page:String(current.page),range:ui('range').value,status:ui('status').value,q:current.search});
  if(ui('range').value==='custom'){params.set('from',ui('from').value);params.set('to',ui('to').value)}
  ui('storeTitle').textContent=labels[current.store];ui('updated').textContent='Loading…';ui('report').hidden=true;
  msg('reportError','');
  try{
    const d=await api('/api/store-admin/report?'+params);
    if(n!==requestNo)return;
    showDashboard();render(d)
  }catch(e){
    if(n!==requestNo)return;
    const isInitial=ui('dashboard').hidden;
    if(e.status===403||e.status===401)showLogin();
    else if(isInitial)showLogin('Could not load the admin report. Please try again.');
    else{ui('updated').textContent='';msg('reportError',e.message==='invalid_dates'?'Check your From and To dates. They must be in order and cannot be in the future.':'Could not refresh this report. Please try again.')}
  }
}
ui('loginForm').addEventListener('submit',async ev=>{
  ev.preventDefault();
  const b=ui('loginSubmit'),email=ui('email').value.trim(),p=ui('password');
  b.disabled=true;b.textContent='Signing in…';msg('loginError','');
  try{
    await api('/api/admin/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,password:p.value})});
    p.value='';await refresh();
  }catch(e){p.value='';msg('loginError',e.message)}
  finally{b.disabled=false;b.textContent='Sign in'}
});
ui('logout').addEventListener('click',async()=>{
  const b=ui('logout');b.disabled=true;
  try{await api('/api/admin/logout',{method:'POST'});++requestNo;showLogin()}
  catch{msg('reportError','Could not sign out. Please try again.')}
  finally{b.disabled=false}
});
for(const b of document.querySelectorAll('[data-store]'))b.addEventListener('click',()=>{
  if(current.store===b.dataset.store)return;
  current={...current,store:b.dataset.store,page:1,search:''};ui('status').value='all';ui('orderSearch').value='';
  for(const x of document.querySelectorAll('[data-store]'))x.setAttribute('aria-pressed',String(x===b));
  refresh();
});
for(const b of document.querySelectorAll('[data-view]'))b.addEventListener('click',()=>setView(b.dataset.view));
ui('range').addEventListener('change',()=>{ui('customDates').hidden=ui('range').value!=='custom';current.page=1;refresh()});
ui('status').addEventListener('change',()=>{current.page=1;refresh()});
ui('customDates').addEventListener('submit',e=>{e.preventDefault();current.page=1;refresh()});
ui('searchOrders').addEventListener('submit',e=>{e.preventDefault();current.search=ui('orderSearch').value.trim();current.page=1;refresh()});
ui('clearSearch').addEventListener('click',()=>{current.search='';ui('orderSearch').value='';current.page=1;refresh()});
ui('refresh').addEventListener('click',refresh);
ui('prev').addEventListener('click',()=>{current.page=Math.max(1,current.page-1);refresh()});
ui('next').addEventListener('click',()=>{current.page++;refresh()});
refresh();