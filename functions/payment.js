// Only this exact owned payment callback can read a December click cookie.
// Retains both the existing confirmation HTML and its independent Paystack verification.
export async function onRequestGet(context){
  const request=context.request,url=new URL(request.url),proceed=()=>context.next();
  if(url.origin!=='https://digital-training.pages.dev'||url.pathname!=='/payment')return proceed();
  const refs=url.searchParams.getAll('reference'),ref=refs[0];
  if(refs.length!==1||ref.length!==34||!/^dtg-[a-f0-9]{30}$/.test(ref))return proceed();
  const cookies=request.headers.get('cookie')||'';
  if(!cookies.includes('__Secure-december-meta-click-'))return proceed();
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(ref));
  const key='__Secure-december-meta-click-'+Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
  const matches=cookies.split(';').map(x=>x.trim()).filter(x=>x.startsWith(key+'='));
  if(matches.length!==1)return proceed();
  const value=matches[0].slice(key.length+1),dot=value.indexOf('.');
  if(dot!==13)return proceed();
  const rawTime=value.slice(0,dot),time=Number(rawTime),click=value.slice(dot+1),now=Date.now();
  if(/[^0-9]/.test(rawTime)||!Number.isSafeInteger(time)||time>now||now-time>86400000||
     click.length<16||click.length>512||/[^A-Za-z0-9_-]/.test(click))return proceed();
  const response=await proceed();
  if(response.status!==200||!response.headers.get('content-type')?.includes('text/html'))return response;
  const headers=new Headers(response.headers);
  headers.set('Cache-Control','private, no-store');
  const policy='; Path=/payment; Secure; SameSite=Lax';
  headers.append('Set-Cookie',key+'=; Max-Age=0'+policy);
  headers.append('Set-Cookie','_fbc=fb.2.'+time+'.'+click+'; Max-Age=120'+policy);
  return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}
