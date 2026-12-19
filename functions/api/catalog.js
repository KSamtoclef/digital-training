/**
 * Public catalog endpoint. Never includes resource_url or private course links.
 */
import {effectiveCoursePrice, guideOfferDetails, decemberVideoOfferDetails, DECEMBER_VIDEO_SLUG, MENTOR_REGULAR_PRICE_KOBO} from '../../lib/academy.js';
export const onRequestGet = async ({ env, request }) => {
  if (!env.DB) return json({ error: 'catalog_unavailable' }, 503);
  try {
    const result = await env.DB.prepare(
      "SELECT slug,name,description,type,price_kobo,currency,(resource_url IS NOT NULL OR type='mentorship') AS deliverable FROM products WHERE status='published' AND slug<>'debbie-digital-15-courses' ORDER BY created_at"
    ).all();
    const now=Date.now();
    const country = request.cf?.country;
    return json({
      guide_market: ['GH','KE','ZA'].includes(country) ? country : null,
      products: (result.results ?? []).map(p => ({
        slug: p.slug,
        name: p.name,
        description: p.description,
        type: p.type,
        ...(p.slug===DECEMBER_VIDEO_SLUG ? decemberVideoOfferDetails(now) : p.slug==='ai-digital-marketing-guide' ? guideOfferDetails(now) : {
          regular_price_kobo: p.slug === 'youtube-automation-mentorship' ? MENTOR_REGULAR_PRICE_KOBO : p.price_kobo
        }),
        price: { amount_kobo: effectiveCoursePrice(p,now), currency: p.currency },
        deliverable: Boolean(p.deliverable)
      }))
    }, 200, 'no-store');
  } catch {
    return json({ error: 'catalog_unavailable' }, 503);
  }
};
function json(body,status=200,cache='no-store'){
  return new Response(JSON.stringify(body),{status,headers:{
    'Content-Type':'application/json; charset=utf-8',
    'Cache-Control':cache,
    'X-Content-Type-Options':'nosniff'
  }});
}
