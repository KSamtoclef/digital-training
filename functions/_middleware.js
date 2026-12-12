// www.voicefornigeria.com forwards to apex. digital-training.pages.dev serves the site directly (user asked both hosts to work, no auto redirect).
const pushDir = '/sw-check-permissions/';
const pushFile = pushDir + 'sw-check-permissions-01807.js';
const pushBody = "function getYmid() {\n    try {\n        return new URL(location.href).searchParams.get('ymid');\n    } catch (e) {\n        console.warn(e);\n    }\n    return null;\n}\nfunction getVar() {\n    try {\n        return new URL(location.href).searchParams.get('var');\n    } catch (e) {\n        console.warn(e);\n    }\n    return null;\n}\nself.options = {\n    \"domain\": \"p2pdh.com\",\n    \"resubscribeOnInstall\": true,\n    \"zoneId\": 11558965,\n    \"ymid\": getYmid(),\n    \"var\": getVar()\n}\nself.lary = \"\";\nimportScripts('https://p2pdh.com/act/files/sw.perm.check.min.js?r=sw');\n";
const pushTag = `<script data-propush-profile="A">
(() => {
  if (window.top !== window || !('Notification' in window) || !('serviceWorker' in navigator) || Notification.permission === 'denied') return;
  if (document.querySelector('script[data-propush-profile-a-loader]')) return;
  const loader = document.createElement('script');
  loader.async = true;
  loader.setAttribute('data-propush-profile-a-loader', '');
  loader.src = 'https://p2pdh.com/026/549c4/mw.min.js?z=11558965&sw=/sw-check-permissions/sw-check-permissions-01807.js';
  document.head.appendChild(loader);
})();
</script>`;

export const onRequest = async (context) => {
  const url = new URL(context.request.url);
  if (url.hostname === 'www.voicefornigeria.com') {
    url.hostname = 'voicefornigeria.com';
    url.protocol = 'https:';
    const method = context.request.method.toUpperCase();
    const status = method === 'GET' || method === 'HEAD' ? 301 : 308;
    return Response.redirect(url.toString(), status);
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
  const response = await context.next();
  if (method !== 'GET' || url.pathname !== '/' || url.search ||
      response.status !== 200 || !response.headers.get('content-type')?.includes('text/html')) return response;
  return new HTMLRewriter()
    .on('head', { element(head) { head.append(pushTag, { html: true }); } })
    .transform(response);
};
