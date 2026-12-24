const ORIGIN='https://december-promo.pages.dev';
const isPromoOrigin=o=>o===ORIGIN||/^https:\/\/[a-z0-9-]+\.december-promo\.pages\.dev$/.test(o||'');
const CREATOR_ORIGIN='https://clef-opportunity2027.pages.dev';
const OFFERS={
  creator:['creator-commerce-studio',[150000,150000],'dtg-cc01'],
  main:['ai-digital-marketing-guide',[200000,250000],'dtg-c1e3'],
  screen:['screen-youtube-18',[350000,350000],'dtg-c1e4']
};

export const purchaseQuery=`SELECT COUNT(*) AS total FROM orders o
  JOIN products p ON p.id=o.product_id
  JOIN payment_provider_checks v ON v.reference=o.reference AND v.provider_status='success'
  WHERE p.slug=? AND o.amount_kobo IN (?,?) AND substr(o.reference,1,8)=?
    AND o.provider='paystack' AND o.currency='NGN' AND o.status='paid'
    AND length(o.provider_transaction_id)>0
    AND o.paid_at BETWEEN datetime('now','-7 days') AND datetime('now')
    AND lower(o.buyer_email)<>?`;

// Public response contains only first name, action, amount and time. References stay server-side
// and are used only to read the first name the buyer entered at checkout from Paystack metadata.
export const activityQuery=`WITH matched AS (
  SELECT o.reference AS reference,o.amount_kobo AS amount_kobo, CASE WHEN o.status='paid' THEN 'purchase' ELSE 'checkout' END AS kind,
    CASE WHEN o.status='paid' THEN datetime(o.paid_at) ELSE datetime(r.created_at) END AS event_at,
    lower(o.buyer_email) AS buyer
  FROM orders o
  JOIN products p ON p.id=o.product_id
  LEFT JOIN payment_provider_checks v ON v.reference=o.reference
  LEFT JOIN checkout_recovery r ON r.reference=o.reference
  LEFT JOIN promo_order_sources a ON a.reference=o.reference
  WHERE p.slug=? AND o.amount_kobo IN (?,?) AND substr(o.reference,1,8)=?
    AND o.provider='paystack' AND o.currency='NGN'
    AND lower(o.buyer_email)<>? AND coalesce(a.source,'')=?
    AND (
      (o.status='paid' AND v.provider_status='success' AND length(o.provider_transaction_id)>0)
      OR (o.status='pending' AND r.checkout_url LIKE 'https://checkout.paystack.com/%'
          AND coalesce(v.provider_status,'') NOT IN ('success','failed','abandoned','reversed'))
    )
), ranked AS (
  SELECT kind,event_at,row_number() OVER (
    PARTITION BY buyer ORDER BY (kind='purchase') DESC,event_at DESC
  ) AS ord
  FROM matched
  WHERE event_at BETWEEN datetime('now','-48 hours') AND datetime('now')
)
SELECT reference, kind, event_at, CASE
  WHEN event_at>=datetime('now','-5 minutes') THEN -1
  ELSE CAST(julianday(date('now','+1 hour'))-julianday(date(event_at,'+1 hour')) AS INTEGER)
END AS age
FROM ranked WHERE ord=1 ORDER BY event_at DESC LIMIT 8`;


export function cleanFirstName(value){
  const first=String(value||'').normalize('NFC').trim().split(/\s+/)[0]||'';
  return /^[\p{L}][\p{L}\p{M}'’-]{0,29}$/u.test(first)?first:'';
}
async function firstNameFor(env,reference){
  try{
    const r=await fetch('https://api.paystack.co/transaction/verify/'+encodeURIComponent(reference),{
      headers:{Authorization:'Bearer '+env.PAYSTACK_SECRET_KEY},signal:AbortSignal.timeout(4000)});
    if(!r.ok)return '';
    const j=await r.json();
    const fields=j?.data?.metadata?.custom_fields;
    const f=Array.isArray(fields)?fields.find(x=>x?.variable_name==='first_name')?.value:'';
    return cleanFirstName(f);
  }catch{return '';}
}

export async function onRequestGet({request,env}){
  const origin=request.headers.get('Origin');
  const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',
    'X-Content-Type-Options':'nosniff','Vary':'Origin'};
  const send=(count,status=200,events)=>new Response(JSON.stringify(events?{count,events}:{count}),{status,headers});
  const params=new URL(request.url).searchParams;
  const offer=params.get('offer');
  if(isPromoOrigin(origin)&&offer!=='creator')headers['Access-Control-Allow-Origin']=origin;
  else if(origin===CREATOR_ORIGIN&&offer==='creator')headers['Access-Control-Allow-Origin']=CREATOR_ORIGIN;
  else if(origin&&origin!==new URL(request.url).origin)return send(0,403);
  const activity=offer==='main'&&params.get('activity')==='1';
  if(!Object.hasOwn(OFFERS,offer||''))return send(0,400);
  if(!env.DB || env.PAYSTACK_MODE==='test' || !String(env.PAYSTACK_SECRET_KEY||'').startsWith('sk_live_'))return send(0);
  const [slug,amount,prefix]=OFFERS[offer];
  try {
    if(activity){
      // This parameter is presentation scope, not authentication; both feeds are anonymous.
      const scope=params.get('source')==='promo'?'promo-skillspark':'';
      const cacheKey=new Request('https://activity-cache.invalid/'+scope);
      const cache=typeof caches!=='undefined'?caches.default:null;
      const hit=cache?await cache.match(cacheKey).catch(()=>null):null;
      if(hit){const cached=await hit.json().catch(()=>null);
        if(cached&&Array.isArray(cached.events)){headers['Cache-Control']='public, max-age=60';return send(cached.events.length,200,cached.events);}}
      const {results}=await env.DB.prepare(activityQuery)
        .bind(slug,amount[0],amount[1],prefix,String(env.QA_ALLOWED_EMAIL||'').trim().toLowerCase(),scope).all();
      const rows=(results||[]).filter(row=>['purchase','checkout'].includes(row.kind)&&
        Number.isInteger(row.age)&&row.age>=-1&&row.age<=2&&row.reference);
      const named=await Promise.all(rows.map(async row=>({row,first_name:await firstNameFor(env,row.reference)})));
      const events=named.filter(x=>x.first_name).map(({row,first_name})=>({
        first_name,
        action:row.kind==='purchase'?'paid':'started_checkout',
        amount:row.amount_kobo/100,
        timestamp:String(row.event_at||'').replace(' ','T')+'Z',
        age:row.age
      }));
      if(cache)await cache.put(cacheKey,new Response(JSON.stringify({events}),
        {headers:{'Content-Type':'application/json','Cache-Control':'public, max-age=60'}})).catch(()=>{});
      headers['Cache-Control']='public, max-age=60';
      return send(events.length,200,events);
    }
    const row=await env.DB.prepare(purchaseQuery)
      .bind(slug,amount[0],amount[1],prefix,String(env.QA_ALLOWED_EMAIL||'').trim().toLowerCase()).first();
    headers['Cache-Control']='public, max-age=60';
    return send(Math.min(20,Math.max(0,Number(row?.total)||0)));
  }catch{return send(0,503);}
}
