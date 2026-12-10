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
  return context.next();
};
