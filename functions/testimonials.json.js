// Proof wall data emptied Dec 3 2026 (ad-policy clean-up): always returns no items.
export const onRequestGet=async()=>new Response(JSON.stringify({meta:{module_count:6},items:[]}),{
  headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}
});
