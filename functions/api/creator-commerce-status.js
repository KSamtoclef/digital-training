import {creatorEnrollmentReady,CREATOR_COMMERCE_SLUG,CREATOR_COMMERCE_KOBO} from './checkout.js';
import {deliveryUrlFor} from '../../lib/academy.js';
export async function onRequestGet({env}){
  let open=false;
  try{
    if(await creatorEnrollmentReady(env)){
      const item=await env.DB.prepare("SELECT slug,type,price_kobo,currency,resource_url FROM products WHERE slug=? AND status='published'").bind(CREATOR_COMMERCE_SLUG).first();
      open=Boolean(item?.type==='course'&&item.currency==='NGN'&&Number(item.price_kobo)===CREATOR_COMMERCE_KOBO&&deliveryUrlFor(item));
    }
  }catch{}
  return Response.json({open},{headers:{'cache-control':'no-store'}});
}
