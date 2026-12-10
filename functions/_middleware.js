const selarMarkets = {
  NG: ['NGN', '₦2,500'],
  US: ['USD', '$11'],
  GB: ['GBP', '£3'],
  CM: ['XAF', '≈ CFA 1,292'],
  GH: ['GHS', 'GH¢70'],
  KE: ['KES', 'KSh 700'],
  ZA: ['ZAR', 'R100'],
  TZ: ['TZS', 'TSh 12,000'],
  UG: ['UGX', 'USh 20,000']
};

export function courseCheckout(country) {
  const [currency, price] = selarMarkets[country] || selarMarkets.US;
  const url = new URL('https://selar.com/bm9177p9x7');
  url.search = new URLSearchParams({add_to_cart: '1', email: '', fullname: '', mobile: '', currency}).toString();
  return {currency, price, url: url.href};
}

// www.voicefornigeria.com forwards to apex. digital-training.pages.dev serves the site directly (user asked both hosts to work, no auto redirect).
export const onRequest = async (context) => {
  const url = new URL(context.request.url);
  if (url.hostname === 'www.voicefornigeria.com') {
    url.hostname = 'voicefornigeria.com';
    url.protocol = 'https:';
    const method = context.request.method.toUpperCase();
    const status = method === 'GET' || method === 'HEAD' ? 301 : 308;
    return Response.redirect(url.toString(), status);
  }
  const page = await context.next();
  if (!/^\/(?:courses|mentorship)?\/?$/.test(url.pathname) ||
      !page.headers.get('content-type')?.includes('text/html')) return page;
  const checkout = courseCheckout(context.request.cf?.country);
  const localized = new HTMLRewriter()
    .on('body', {element(el) { el.setAttribute('data-selar-course', ''); }})
    .on('[data-course-price]', {element(el) { el.setInnerContent(checkout.price); }})
    .on('[data-course-offer], #offerNudge', {element(el) { el.setAttribute('hidden', ''); }})
    .on('[data-standard-hero]', {element(el) { el.removeAttribute('hidden'); }})
    .on('.hero-payment', {element(el) { el.setInnerContent('Secure checkout by Selar · ' + checkout.currency); }})
    .on('[data-action="course"]', {element(el) {
      el.tagName = 'a';
      el.removeAttribute('type');
      el.removeAttribute('data-action');
      el.setAttribute('data-selar-checkout', '');
      el.setAttribute('href', checkout.url.replaceAll('&', '&amp;'));
    }})
    .transform(page);
  const headers = new Headers(localized.headers);
  headers.set('cache-control', 'private, no-store');
  headers.delete('etag');
  return new Response(localized.body, {status: localized.status, headers});
};
