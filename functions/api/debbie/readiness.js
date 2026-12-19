import {response,ready} from '../../../lib/academy.js';
import {DEBBIE_SLUG,DEBBIE_KOBO,debbieReady,isDebbieLibrary} from '../../../lib/debbie.js';
export async function onRequestGet({request,env}){
 try{
  if(new URL(request.url).origin!=='https://digital-training.pages.dev'||!ready(env)||!(await debbieReady(env)))return response({open:false});
  const p=await env.DB.prepare("SELECT slug,type,resource_url,price_kobo,currency FROM products WHERE slug=? AND status='published'").bind(DEBBIE_SLUG).first();
  return response({open:isDebbieLibrary(p)&&p.currency==='NGN'&&p.price_kobo===DEBBIE_KOBO});
 }catch{return response({open:false})}
}
