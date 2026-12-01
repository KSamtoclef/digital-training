// Canonical host: old digital-training.pages.dev links forward to voicefornigeria.com.
export const onRequest = async (context) => {
  const url = new URL(context.request.url);
  if (url.hostname === 'digital-training.pages.dev' || url.hostname === 'www.voicefornigeria.com') {
    url.hostname = 'voicefornigeria.com';
    url.protocol = 'https:';
    const method = context.request.method.toUpperCase();
    const status = method === 'GET' || method === 'HEAD' ? 301 : 308;
    return Response.redirect(url.toString(), status);
  }
  return context.next();
};
