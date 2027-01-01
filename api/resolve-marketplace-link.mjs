import {getFirebaseProjectConfig} from '../server/order-push-config.mjs';
const FSN=/^[A-Z0-9]{8,32}$/;
const HOSTS=new Set(['www.shopsy.in','shopsy.in']);
function verified(value,fsn,base='https://www.shopsy.in'){
 try{const u=new URL(value.replace(/&amp;/g,'&'),base);
  return u.protocol==='https:'&&HOSTS.has(u.hostname)&&!u.username&&!u.password&&!u.port&&/\/p\/itm[a-z0-9]+/i.test(u.pathname)&&!/^\/product\/p\/itme\/?$/i.test(u.pathname)&&u.searchParams.get('pid')?.toUpperCase()===fsn?u.href:'';
 }catch{return ''}
}
export function findExactShopsyLink(html,fsn){
 // Only actual public listing URLs with the exact FSN, never a title-only match.
 for(const m of html.matchAll(/(?:href|content)\s*=\s*["']([^"']{1,2000})["']/gi)){const link=verified(m[1],fsn);if(link)return link;}
 return '';
}
async function resolve(fsn){
 const start='https://www.shopsy.in/product/p/itme?pid='+encodeURIComponent(fsn);
 for(const url of [start,'https://www.shopsy.in/search?q='+encodeURIComponent(fsn)]){
  try{const r=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(4500),headers:{Accept:'text/html'}});
   const next=r.headers.get('location');if(next){const found=verified(next,fsn,url);if(found)return found;}
   if(!r.ok)continue;const body=await r.text();const link=findExactShopsyLink(body.slice(0,2500000),fsn);if(link)return link;
  }catch{}
 }
 return '';
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='POST')return res.status(405).json({error:'POST required'});
 try{
  const token=String(req.headers.authorization||'').match(/^Bearer ([^\s]+)$/)?.[1];
  if(!token)return res.status(401).json({error:'Sign in first.'});
  const {key,db}=await getFirebaseProjectConfig();
  const a=await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key='+encodeURIComponent(key),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({idToken:token}),signal:AbortSignal.timeout(5000)});
  if(!a.ok)return res.status(401).json({error:'Invalid session.'});const uid=(await a.json()).users?.[0]?.localId;
  if(!uid)return res.status(401).json({error:'Invalid session.'});
  const url=new URL('/admins/'+encodeURIComponent(uid)+'.json',db);url.searchParams.set('auth',token);
  const admin=await fetch(url,{signal:AbortSignal.timeout(5000)});if(!admin.ok||await admin.json()!==true)return res.status(403).json({error:'Admin only.'});
  const b=typeof req.body==='string'?JSON.parse(req.body):req.body;
  if(!Array.isArray(b?.fsns)||b.fsns.length<1||b.fsns.length>6||b.fsns.some(x=>typeof x!=='string'||!FSN.test(x)))return res.status(400).json({error:'Invalid FSNs.'});
  const results=await Promise.all([...new Set(b.fsns)].map(async fsn=>({fsn,url:await resolve(fsn)})));
  return res.status(200).json({results});
 }catch{return res.status(503).json({error:'Marketplace lookup unavailable.'})}
}
