/**
 * Clef Digital Academy Cloudflare Worker.
 * Serves static pages via Workers Assets.
 * Paid endpoints deliberately unavailable until verified integrations exist.
 */
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (path.startsWith('/api/')) {
      return new Response(JSON.stringify({
        error: 'not_configured',
        message: 'This service is not available yet.'
      }), {
        status: 503,
        headers: {
          'content-type': 'application/json; charset=utf-8',
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff'
        }
      });
    }
    if (path === '/admin' || path.startsWith('/admin/')) {
      return new Response('Not found', {
        status: 404,
        headers: { 'cache-control': 'no-store' }
      });
    }
    return env.ASSETS.fetch(request);
  }
};
