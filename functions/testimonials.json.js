// Proof wall data, editable from the admin. Falls back to baked-in defaults.
export const onRequestGet=async({request,env})=>{
  let items=[];
  try{
    const rows=await env.DB.prepare('SELECT image,caption,label FROM site_media ORDER BY sort').all();
    const norm=u=>/^https?:/i.test(u)||String(u||'').startsWith('/')?u:'/'+String(u||'');
    items=(rows.results||[]).map(r=>({image:norm(r.image),caption:r.caption||'',label:r.label||''}));
  }catch{}
  if(items.length){
    return new Response(JSON.stringify({meta:{module_count:6},items}),{
      headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}
    });
  }
  try{
    return await env.ASSETS.fetch(new Request(new URL('/testimonials-defaults.json',request.url),request));
  }catch{
    return new Response(JSON.stringify({meta:{},items:[]}),{
      status:200,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}
    });
  }
};
