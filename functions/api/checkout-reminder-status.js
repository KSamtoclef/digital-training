// No new checkout reminder requests are accepted; previously requested emails are unaffected.
export function onRequestGet(){
  return Response.json({enabled:false},{headers:{'cache-control':'no-store'}});
}
