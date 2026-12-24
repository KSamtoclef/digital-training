import {sha256} from './academy.js';
const main='ai-digital-marketing-guide',screen='screen-youtube-18';
export async function clefCourseMetaPayload({env,request,reference,item,result}){
 if(new URL(request.url).origin!=='https://digital-training.pages.dev'||result?.status!=='paid'||result.provider_mode!=='live'||item?.currency!=='NGN')return null;
 if(!/^dtg-[a-f0-9]{30}$/.test(reference))return null;
 const price=Number(item.amount_kobo);
 const offer=(reference.startsWith('dtg-c1e3')&&item.slug===main&&[200000,250000].includes(price))?'skillspark':
   (reference.startsWith('dtg-c1e4')&&item.slug===screen&&price===350000)?'screen':null;
 if(!offer)return null;
 try{
  const source=await env.DB.prepare(`SELECT c.offer FROM clef_meta_course_orders c
    WHERE c.reference=? AND NOT EXISTS (SELECT 1 FROM promo_order_sources p WHERE p.reference=c.reference)`)
    .bind(reference).first();
  if(source?.offer!==offer)return null;
  return {offer,value:price/100,currency:'NGN',content_id:item.slug,id:'clef_'+await sha256('clef-meta-course-v1:'+reference)};
 }catch{return null;}
}
