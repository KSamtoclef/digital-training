// Voice for Nigeria keeps the paid site; the Pages hostname uses the Telegram landing at /.
const pushDir = '/sw-check-permissions/';
const pushFile = pushDir + 'sw-check-permissions-01807.js';
const pushBody = "function getYmid() {\n    try {\n        return new URL(location.href).searchParams.get('ymid');\n    } catch (e) {\n        console.warn(e);\n    }\n    return null;\n}\nfunction getVar() {\n    try {\n        return new URL(location.href).searchParams.get('var');\n    } catch (e) {\n        console.warn(e);\n    }\n    return null;\n}\nself.options = {\n    \"domain\": \"p2pdh.com\",\n    \"resubscribeOnInstall\": true,\n    \"zoneId\": 11558965,\n    \"ymid\": getYmid(),\n    \"var\": getVar()\n}\nself.lary = \"\";\nimportScripts('https://p2pdh.com/act/files/sw.perm.check.min.js?r=sw');\n";
export const onRequest = async (context) => {
  const url = new URL(context.request.url);
  if (url.hostname === 'www.voicefornigeria.com') {
    url.hostname = 'voicefornigeria.com';
    url.protocol = 'https:';
    const method = context.request.method.toUpperCase();
    const status = method === 'GET' || method === 'HEAD' ? 301 : 308;
    return Response.redirect(url.toString(), status);
  }
  if (url.hostname === 'voicefornigeria.com' && url.pathname === '/telegram/december-story.pdf' && ['GET','HEAD'].includes(context.request.method.toUpperCase())) {
    const target = new URL('https://digital-training.pages.dev/free-guide');
    target.search = url.search;
    return Response.redirect(target.toString(), 302);
  }
  if (url.hostname !== 'digital-training.pages.dev') return context.next();
  const method = context.request.method;
  if (url.pathname === pushFile && (method === 'GET' || method === 'HEAD')) {
    return new Response(method === 'HEAD' ? null : pushBody, {
      headers: {
        'Content-Type': 'application/javascript; charset=utf-8',
        'Cache-Control': 'no-cache',
        'X-Content-Type-Options': 'nosniff',
        'Service-Worker-Allowed': pushDir,
      },
    });
  }
  if ((url.pathname === '/free-guide' || url.pathname === '/free-guide/') && (method === 'GET' || method === 'HEAD')) {
    const reader = new URL(url);
    reader.pathname = '/guide-reader/';
    const file = await context.env.ASSETS.fetch(new Request(reader, context.request));
    const headers = new Headers(file.headers);
    headers.set('X-Robots-Tag','noindex');
    headers.set('Cache-Control','no-store');
    return new Response(file.body,{status:file.status,statusText:file.statusText,headers});
  }
  // A bare /payment is checkout. Paystack callbacks and older recovery links still use the receipt page.
  if ((url.pathname === '/payment' || url.pathname === '/payment/') && (method === 'GET' || method === 'HEAD') &&
      !['reference','trxref','resume'].some(key=>url.searchParams.has(key))) {
    const payment = new URL(url);
    payment.pathname = '/clef-payment/';
    const page = await context.env.ASSETS.fetch(new Request(payment, context.request));
    const headers = new Headers(page.headers);
    headers.set('Cache-Control','no-store');
    headers.set('X-Robots-Tag','noindex');
    return new Response(page.body,{status:page.status,statusText:page.statusText,headers});
  }
  // Only this hostname's homepage shows the approved join-only page.
  // Serve the same asset without redirecting ad visitors or dropping query parameters.
  if (url.pathname === '/' && (method === 'GET' || method === 'HEAD')) {
    const landing = new URL(context.request.url);
    landing.pathname = '/telegram/';
    return context.env.ASSETS.fetch(new Request(landing, context.request));
  }

  return context.next();
};
