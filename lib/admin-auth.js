// Independent administrator authentication. Student sessions do not grant admin privileges.
import { sha256,emailAddress } from './academy.js';
export const allowedAdminEmails=env=>[...new Set([env.ADMIN_EMAIL,'samtoclef@gmail.com','clefdigitalacademy@gmail.com'].map(e=>String(e||'').trim().toLowerCase()).filter(Boolean))];

export const adminCookie=(token,maxAge)=>'dt_admin='+(token||'')+
  '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+maxAge;

export const adminReady=env=>Boolean(env.DB&&env.ADMIN_ENABLED==='true'&&
  emailAddress(env.ADMIN_EMAIL)&&typeof env.ADMIN_PASSWORD==='string'&&
  env.ADMIN_PASSWORD.length>=6&&env.ADMIN_PASSWORD.length<=256);

export async function getAdmin(request,env){
  if(!adminReady(env))return null;
  const cookies=request.headers.get('cookie')||'';
  const token=cookies.split(';').map(v=>v.trim())
    .find(v=>v.startsWith('dt_admin='))?.slice('dt_admin='.length);
  if(!token||!/^[a-f0-9]{64}$/.test(token))return null;
  const row=await env.DB.prepare(
    "SELECT email FROM admin_sessions WHERE token_hash=? AND expires_at>datetime('now')"
  ).bind(await sha256(token)).first();
  return row&&allowedAdminEmails(env).includes(row.email)?row:null;
}

export function equalSecret(provided,configured){
  if(typeof provided!=='string'||typeof configured!=='string')return false;
  // Called only after digesting both operands. Equal-length digest comparison is constant work.
  return provided===configured;
}

export async function constantTimePasswordMatch(provided,configured){
  if(typeof provided!=='string'||provided.length>256||provided.length<1)return false;
  const enc=new TextEncoder();
  const [a,b]=await Promise.all([
    crypto.subtle.digest('SHA-256',enc.encode(provided)),
    crypto.subtle.digest('SHA-256',enc.encode(configured))
  ]);
  const first=new Uint8Array(a),second=new Uint8Array(b);
  let different=0;
  for(let i=0;i<first.length;i++)different|=first[i]^second[i];
  return different===0;
}
export async function attemptIdentity(request,env){
  const ip=request.headers.get('CF-Connecting-IP')||'unknown';
  return sha256('dt-admin-attempt:'+ip+':'+env.ADMIN_EMAIL+':'+env.ADMIN_PASSWORD);
}
