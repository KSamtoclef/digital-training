const ORIGIN='https://december-promo.pages.dev';
const OFFERS={
  main:['ai-digital-marketing-guide',200000,'dtg-c1e3'],
  screen:['screen-youtube-18',350000,'dtg-c1e4']
};

export const purchaseQuery=`SELECT COUNT(*) AS total FROM orders o
  JOIN products p ON p.id=o.product_id
  JOIN payment_provider_checks v ON v.reference=o.reference AND v.provider_status='success'
  WHERE p.slug=? AND o.amount_kobo=? AND substr(o.reference,1,8)=?
    AND o.provider='paystack' AND o.currency='NGN' AND o.status='paid'
    AND length(o.provider_transaction_id)>0
    AND o.paid_at BETWEEN datetime('now','-7 days') AND datetime('now')
    AND lower(o.buyer_email)<>?`;

export async function onRequestGet({request,env}){
  const origin=request.headers.get('Origin');
  const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',
    'X-Content-Type-Options':'nosniff','Vary':'Origin'};
  const send=(count,status=200)=>new Response(JSON.stringify({count}),{status,headers});
  if(origin===ORIGIN)headers['Access-Control-Allow-Origin']=ORIGIN;
  else if(origin&&origin!==new URL(request.url).origin)return send(0,403);
  const offer=new URL(request.url).searchParams.get('offer');
  if(!Object.hasOwn(OFFERS,offer||''))return send(0,400);
  if(!env.DB || env.PAYSTACK_MODE==='test' || !String(env.PAYSTACK_SECRET_KEY||'').startsWith('sk_live_'))return send(0);
  const [slug,amount,prefix]=OFFERS[offer];
  try {
    const row=await env.DB.prepare(purchaseQuery)
      .bind(slug,amount,prefix,String(env.QA_ALLOWED_EMAIL||'').trim().toLowerCase()).first();
    headers['Cache-Control']='public, max-age=60';
    return send(Math.min(20,Math.max(0,Number(row?.total)||0)));
  }catch{return send(0,503);}
}
