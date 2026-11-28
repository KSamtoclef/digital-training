import {response} from '../../../lib/academy.js';
import {getAdmin} from '../../../lib/admin-auth.js';
export const onRequestGet=async({request,env})=>{
  if(!await getAdmin(request,env))return response({error:'forbidden'},403);
  try{
    const rows=await env.DB.prepare(
      "SELECT id,name,email,goal,status,created_at FROM mentorship_applications ORDER BY created_at DESC LIMIT 150"
    ).all();
    return response({applications:rows.results||[]});
  }catch{return response({error:'mentorship_unavailable'},503)}
};
