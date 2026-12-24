import {DEBBIE_SLUG,DEBBIE_KOBO,isDebbieLibrary,debbieReady} from '../../lib/debbie.js';
import { response,emailAddress,sameOrigin,ready,paystack,randomToken,deliveryUrlFor,mentorshipTarget,effectiveCoursePrice,COURSE_OFFER_END,GUIDE_OFFER_END,DECEMBER_VIDEO_SLUG,isDecemberVideoResource,CLEF_DIRECT_PAYMENT_KOBO,SKILLSPARK_PAYMENT_KOBO,isScreenLibrary } from '../../lib/academy.js';

export const CREATOR_COMMERCE_SLUG='creator-commerce-studio';
export const CREATOR_COMMERCE_KOBO=150000;
export async function creatorEnrollmentReady(env){
  if(env.CLEF_CREATOR_CHECKOUT_ENABLED!=='true'||!env.RESEND_API_KEY||!env.EMAIL_FROM||!ready(env))return false;
  const gate=await env.DB.prepare("SELECT value FROM site_settings WHERE key='creator_commerce_delivery_ready'").first().catch(()=>null);
  return gate?.value==='true';
}
export const DECEMBER_PROMO_END = Date.parse('2027-01-01T11:00:00Z');

// Only store fixed diagnostic categories; never store or display raw provider messages.
export function classifyCheckoutError(e){
  const reason=String(e?.message||'');
  const http=reason.match(/^payment_provider_unavailable:(\d{3})/);
  if(http?.[1]==='400'||reason.startsWith('payment_provider_rejected:')){
    if(/invalid email address|email address is required|email is not allowed to be empty|email must be (?:a valid|an?) email/i.test(reason))return 'provider_invalid_email';
    if(/denied by fraud|risk (?:check|decline)|blacklisted/i.test(reason))return 'provider_risk_rejected';
    if(/please wait a few minutes|too many requests|rate.limit/i.test(reason))return 'provider_rate_limited';
    if(/invalid amount sent|specify a valid amount|amount limit exceeded/i.test(reason))return 'provider_invalid_amount';
    if(/invalid merchant selected/i.test(reason))return 'provider_merchant_unavailable';
    if(/duplicate charge request|duplicate.*reference/i.test(reason))return 'provider_duplicate_reference';
  }
  if(http?.[1]==='429')return 'provider_rate_limited';
  return http?'provider_http_'+http[1]:reason.startsWith('payment_provider_rejected:')?'provider_rejected':reason==='bad_checkout_url'?'invalid_provider_url':e?.name==='TimeoutError'||e?.name==='AbortError'?'provider_timeout':reason==='payment_provider_redirect'?'provider_redirect':'initialization_error';
}
export function checkoutErrorMessage(category){
  if(category==='provider_invalid_email')return 'Paystack could not accept your email address. Please check your email and try again.';
  if(category==='provider_rate_limited')return 'The payment service is busy. Wait a few minutes before trying again. If you were debited, contact support first.';
  if(category==='provider_risk_rejected')return 'Paystack declined this checkout. Please contact payment support before making another attempt.';
  return 'Payment checkout could not open. If it keeps happening or you were debited, contact payment support before paying again.';
}

export const onRequestPost = async ({ request, env }) => {
  if(!sameOrigin(request,env)) return response({error:'invalid_origin'},403);
  if(!ready(env)) return response({error:'checkout_not_ready',message:'Enrollment is being configured.'},503);
  if((Number(request.headers.get('content-length'))||0)>4000) return response({error:'invalid_request'},413);
  let body;
  try{body=await request.json()}catch{return response({error:'invalid_json'},400)}
  const email=emailAddress(body?.email);
  const slug=typeof body?.slug==='string'?body.slug.trim():'';
  if(!email || !/^[a-z0-9-]{3,80}$/.test(slug))return response({error:'invalid_details'},400);
  const screen=slug==='screen-youtube-18', debbie=slug===DEBBIE_SLUG;
  const screenOrigin=new URL(request.url).origin;
  const creator=slug===CREATOR_COMMERCE_SLUG;
  if(creator||body?.checkout_context===CREATOR_COMMERCE_SLUG){
    if(!creator||body.checkout_context!==CREATOR_COMMERCE_SLUG||screenOrigin!=='https://digital-training.pages.dev'||
       request.headers.get('origin')!==screenOrigin||body.expected_amount_kobo!==CREATOR_COMMERCE_KOBO||
       !['standard','bank_transfer'].includes(body.payment_method))return response({error:'invalid_offer'},400);
    if(!await creatorEnrollmentReady(env))return response({error:'delivery_not_ready',message:'Enrollment is not open yet.'},503);
  }
  if((screen||body?.checkout_context==='clef-screen')&&(!screen||body?.checkout_context!=='clef-screen'||screenOrigin!=='https://digital-training.pages.dev'||request.headers.get('origin')!==screenOrigin||body.expected_amount_kobo!==350000))return response({error:'invalid_offer'},400);
  if((debbie||body?.checkout_context==='debbie-digital')&&(!debbie||body?.checkout_context!=='debbie-digital'||screenOrigin!=='https://digital-training.pages.dev'||request.headers.get('origin')!==screenOrigin||body.expected_amount_kobo!==DEBBIE_KOBO))return response({error:'invalid_offer'},400);
  if(debbie&&!(await debbieReady(env)))return response({error:'delivery_not_ready'},503);
  const skillSpark=body?.checkout_context==='clef-skillspark';
  const clefDirect=skillSpark||body?.checkout_context==='clef-free-guide';
  if(clefDirect && (new URL(request.url).origin!=='https://digital-training.pages.dev'||request.headers.get('origin')!=='https://digital-training.pages.dev'||slug!=='ai-digital-marketing-guide'||body.expected_amount_kobo!==(skillSpark?SKILLSPARK_PAYMENT_KOBO:CLEF_DIRECT_PAYMENT_KOBO)))return response({error:'invalid_offer'},400);
  const promoSource=body.promo_source==='promo-screen'&&screen?'promo-screen':
    body.promo_source==='promo-skillspark'&&skillSpark?'promo-skillspark':null;
  const trafficSource=['google-ads','x-ads','digital-clef','openai-ads','voice-for-nigeria','digital-training'].includes(body.traffic_source)&&skillSpark&&!promoSource?body.traffic_source:null;
  const transferOnly=(creator||promoSource==='promo-screen'||promoSource==='promo-skillspark')&&body.payment_method==='bank_transfer';
  if(promoSource&&Date.now()>=DECEMBER_PROMO_END)return response({error:'promo_ended',message:'The December Promo has ended. No payment was taken.'},410);
  if(screen){const gate=await env.DB.prepare("SELECT value FROM site_settings WHERE key='screen_delivery_ready'").first().catch(()=>null);if(gate?.value!=='true')return response({error:'delivery_not_ready'},503);}
  const nameField=value=>typeof value==='string'?value.normalize('NFC').trim().replace(/\s+/g,' '):'';
  const directDetails=clefDirect&&(body.details_version===1||['first_name','last_name','phone'].some(key=>Object.hasOwn(body,key)));
  const collectName=screen||debbie||directDetails||creator;
  const firstName=collectName?nameField(body.first_name):'',lastName=collectName?nameField(body.last_name):'';
  if(collectName&&[firstName,lastName].some(name=>!name||name.length>70||!/[\p{L}]/u.test(name)||!/^[-\p{L}\p{M} .’']+$/u.test(name)))return response({error:'invalid_details',message:'Enter your first and last name.'},400);
  const collectPhone=directDetails||debbie||creator;
  const suppliedPhone=collectPhone&&typeof body.phone==='string'?body.phone.trim():'';
  const phone=suppliedPhone.replace(/[ ().-]/g,'');
  if(collectPhone&&((body.phone!=null&&typeof body.phone!=='string')||suppliedPhone.length>25||(suppliedPhone&&!/^\+?\d{7,15}$/.test(phone))))return response({error:'invalid_details',message:'Check the phone number or leave it blank.'},400);
  const customFields=collectName?[{display_name:'First name',variable_name:'first_name',value:firstName},{display_name:'Last name',variable_name:'last_name',value:lastName}]:[];
  if(phone)customFields.push({display_name:'Phone number',variable_name:'phone',value:phone});
  if(env.PAYSTACK_MODE==='test' && (!env.QA_ALLOWED_EMAIL || email!==emailAddress(env.QA_ALLOWED_EMAIL))){
    return response({error:'test_checkout_restricted'},403);
  }
  const item=await env.DB.prepare(
    "SELECT id,slug,name,type,price_kobo,currency,resource_url FROM products WHERE slug=? AND status='published'"
  ).bind(slug).first();
  if(creator&&(!item||item.type!=='course'||item.currency!=='NGN'||Number(item.price_kobo)!==CREATOR_COMMERCE_KOBO))return response({error:'delivery_not_ready'},503);
  if(!item || !['course','mentorship','ebook'].includes(item.type))return response({error:'product_unavailable'},404);
  if(debbie&&(!isDebbieLibrary(item)||item.currency!=='NGN'||Number(item.price_kobo)!==DEBBIE_KOBO))return response({error:'delivery_not_ready'},503);
  if(screen&&(!isScreenLibrary(item)||item.currency!=='NGN'||Number(item.price_kobo)!==350000||!env.RESEND_API_KEY||!env.EMAIL_FROM))return response({error:'delivery_not_ready'},503);
  // Do not charge until this product's delivery destination is configured.
  // Mentorship has no delivery link: it falls back to the admin's Telegram links.
  const deliverable=item.type==='mentorship'
    ? Boolean(await mentorshipTarget(env,item))
    : Boolean(deliveryUrlFor(item));
  if(!deliverable){
    return response({error:'delivery_not_ready',message:'Access for this product is not yet ready.'},503);
  }
  if(item.slug===DECEMBER_VIDEO_SLUG){
 const parts=await env.DB.prepare("SELECT COUNT(*) AS n,SUM(length(data_b64)) AS bytes FROM december_video_pdf_parts").first().catch(()=>null);
 if(!isDecemberVideoResource(item)||parts?.n!==28||parts?.bytes!==326924)return response({error:'delivery_not_ready',message:'The masterclass is not ready for delivery.'},503);
 }
 if(item.type==='ebook'&&(!env.RESEND_API_KEY||!env.EMAIL_FROM)){
    return response({error:'delivery_not_ready',message:'Email delivery is being configured.'},503);
  }
  const pricingNow=Date.now();
  if(clefDirect&&!skillSpark&&pricingNow>=GUIDE_OFFER_END)return response({error:'offer_ended',message:'The December offer has ended.'},409);
  if(clefDirect&&(item.type!=='ebook'||item.currency!=='NGN'))return response({error:'product_unavailable'},404);
  let amountKobo=skillSpark?SKILLSPARK_PAYMENT_KOBO:clefDirect?CLEF_DIRECT_PAYMENT_KOBO:effectiveCoursePrice(item,pricingNow);
  if(!creator&&!screen&&!debbie&&item.slug!==DECEMBER_VIDEO_SLUG&&item.slug!=='ai-digital-marketing-guide'&&item.slug!=='youtube-automation'&&item.slug!=='youtube-automation-mentorship')try{
    const sr=await env.DB.prepare("SELECT key,value FROM site_settings WHERE key IN ('bf_start','bf_end','bf_price_kobo')").all();
    const s2={};for(const r of (sr.results||[]))s2[r.key]=String(r.value||'').trim();
    const bp=Number(s2.bf_price_kobo||0);
    const st=Date.parse(s2.bf_start||'');const en=Date.parse(s2.bf_end||'');
    if(bp>=1000&&!isNaN(st)&&!isNaN(en)&&Date.now()>=st&&Date.now()<=en)amountKobo=bp;
  }catch{}
  // Never initialize a transaction at a price different from the one the buyer saw.
  const expected=body.expected_amount_kobo;
  const expiredOffer=(item.slug==='youtube-automation'&&pricingNow>=COURSE_OFFER_END)||(item.slug==='ai-digital-marketing-guide'&&pricingNow>=GUIDE_OFFER_END);
  if((expected!==undefined&&Number(expected)!==amountKobo)||((expiredOffer||item.slug===DECEMBER_VIDEO_SLUG)&&expected===undefined)){
    return response({error:'price_changed',amount_kobo:amountKobo,message:'The course price has changed. Review the updated amount before continuing.'},409);
  }
  const ref=creator?'dtg-cc01'+randomToken(13):debbie?'dtg-db15'+randomToken(13):screen?'dtg-c1e4'+randomToken(13):clefDirect?(skillSpark?'dtg-c1e3':'dtg-c1e2')+randomToken(13):'dtg-'+randomToken(15);
  try {
    await env.DB.prepare(
      "INSERT INTO orders(reference,product_id,buyer_email,amount_kobo,currency,status) VALUES(?,?,?,?,?,'pending')"
    ).bind(ref,item.id,email,amountKobo,item.currency).run();
    // Attribution is analytics only. Never change the checkout URL, price or reference format.
    if(promoSource)await env.DB.prepare('INSERT INTO promo_order_sources(reference,source) VALUES(?,?)')
      .bind(ref,promoSource).run().catch(()=>{});
    if(trafficSource)await env.DB.prepare('INSERT INTO order_sources(reference,source) VALUES(?,?)').bind(ref,trafficSource).run().catch(()=>{});
    // Measurement is optional, not a prerequisite to payment. An unknown origin is never eligible.
    const metaOffer=screen?'screen':skillSpark?'skillspark':null;
    if(metaOffer&&env.PAYSTACK_MODE!=='test'&&screenOrigin==='https://digital-training.pages.dev'&&
        request.headers.get('origin')===screenOrigin&&!Object.hasOwn(body,'promo_source')&&
        body.clef_meta_original_opt_in===metaOffer){
      try {
        await env.DB.prepare('INSERT INTO clef_meta_course_orders(reference,offer) VALUES(?,?)')
          .bind(ref,metaOffer).run();
      } catch {}
    }
    const pay=await paystack(env,'/transaction/initialize',{
      method:'POST',
      signal:AbortSignal.timeout(18000),
      body:JSON.stringify({
        email,
        amount:amountKobo,
        currency:item.currency,
        ...(transferOnly?{channels:['bank_transfer']}:{}),
        reference:ref,
        // Keep the buyer on the site where their first-party attribution cookies were set.
        callback_url:new URL(creator?'/creator-commerce/checkout/':debbie?'/debbie/checkout/':screen?'/screen/checkout/':'/payment',request.url).href,
        metadata:{course_slug:item.slug,...(screen?{checkout_context:'clef-screen'}:{}),...(customFields.length?{custom_fields:customFields}:{}),brand:debbie||creator?'Clef Digital Training':item.slug==='creator-bundle'?'Clevdata':'Digital Training',...(clefDirect?{checkout_context:skillSpark?'clef-skillspark':'clef-free-guide'}:{})}
      })
    });
    if(!/^https:\/\/checkout\.paystack\.com\//.test(pay?.authorization_url||'')){
      throw Error('bad_checkout_url');
    }
    const v3=!creator&&body.recovery_policy==='v3',v2=!creator&&body.recovery_policy==='v2';
    const once=body.recovery_policy==='clef-single'&&(skillSpark||screen);
    await env.DB.prepare('INSERT INTO checkout_recovery(reference,checkout_url,reminder_opt_in,policy_version,unsubscribe_token) VALUES(?,?,?,?,?)').bind(ref,pay.authorization_url,creator?0:once?(promoSource&&env.CLEF_SINGLE_REMINDER_ENABLED==='true'&&body.reminder_opt_in===true&&body.reminder_contact==='button_v1'?2:0):v2?(body.recovery_opt_out===true?0:1):(body.reminder_opt_in===true?1:0),once?(promoSource?5:4):v3?3:v2?2:1,randomToken(24)).run().catch(()=>{});
    return response({checkout_url:pay.authorization_url,reference:ref,amount_kobo:amountKobo});
  }catch(e){
    // Log only bounded, non-sensitive error classification, not buyer data or provider messages.
    const category=classifyCheckoutError(e);
    await env.DB.prepare("INSERT INTO checkout_diagnostics(kind,reason) VALUES('checkout_error',?)").bind(category).run().catch(()=>{});
    await env.DB.prepare("UPDATE orders SET status='failed' WHERE reference=? AND status='pending'").bind(ref).run().catch(()=>{});
    return response({error:category==='provider_invalid_email'?'invalid_details':'checkout_unavailable',message:checkoutErrorMessage(category)},category==='provider_invalid_email'?400:503);
  }
};
