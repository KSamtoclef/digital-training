// Serve byte ranges for this small public lesson. Some mobile players start with bytes=0-1.
export async function onRequestGet({request, env}) {
  const asset = await env.ASSETS.fetch(new Request(request.url));
  if (!asset.ok) return asset;
  const headers = new Headers(asset.headers);
  headers.set('Accept-Ranges', 'bytes');
  const range = request.headers.get('Range');
  const match = range?.match(/^bytes=(\d*)-(\d*)$/i);
  if (!match || (!match[1] && !match[2]) || request.headers.has('If-Range')) {
    return new Response(asset.body, { status: asset.status, headers });
  }
  const file = await asset.arrayBuffer();
  const size = file.byteLength;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  headers.delete('Content-Encoding');
  if (start >= size || start > end) {
    headers.set('Content-Range', 'bytes */' + size);
    headers.set('Content-Length', '0');
    return new Response(null, {status: 416, headers});
  }
  headers.set('Content-Range', 'bytes ' + start + '-' + end + '/' + size);
  headers.set('Content-Length', String(end - start + 1));
  return new Response(file.slice(start, end + 1), {status: 206, headers});
}
