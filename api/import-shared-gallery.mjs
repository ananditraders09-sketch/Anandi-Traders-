import {resolveShare} from '../server/shared-listing.mjs';
const requestJSON=async(url,options={})=>{
 const r=await fetch(url,{...options,signal:AbortSignal.timeout(10000),redirect:'error'});
 if(!r.ok)throw new Error('Service returned '+r.status);
 return r.json();
};
const reject=(status,message)=>Object.assign(new Error(message),{status});
async function authenticate(req){
 const token=/^Bearer (\S+)$/.exec(req.headers.authorization||'')?.[1];
 if(!token||token.length>5000)throw reject(401,'Sign in to the admin panel first.');
 const key=process.env.FIREBASE_WEB_API_KEY,base=process.env.FIREBASE_DATABASE_URL;
 if(!key||!base)throw reject(503,'Configure Firebase environment variables in Vercel.');
 let db;try{db=new URL(base);if(db.protocol!=='https:'||!/(?:\.firebaseio\.com|\.firebasedatabase\.app)$/.test(db.hostname))throw Error()}catch{throw reject(503,'Invalid Firebase database URL configuration.')}
 let user;try{
 const a=await requestJSON('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key='+encodeURIComponent(key),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({idToken:token})});user=a.users?.[0];
 }catch{throw reject(401,'Admin session expired. Sign in again.')}
 if(!user||user.disabled)throw reject(401,'Admin session invalid.');
 const u=new URL('/admins/'+encodeURIComponent(user.localId)+'.json',db.origin);u.searchParams.set('auth',token);
 let isAdmin;try{isAdmin=await requestJSON(u)}catch{throw reject(403,'Cannot verify admin access.')}
 if(isAdmin!==true)throw reject(403,'Administrator access required.');
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({error:'POST required.'})}
 try{
  await authenticate(req);
  const body=typeof req.body==='string'?JSON.parse(req.body):req.body||{};
  if(body.authorized!==true)return res.status(400).json({error:'Confirm you own or have permission to import every listing photo.'});
  if(typeof body.link!=='string'||body.link.length>10000)return res.status(400).json({error:'Paste a valid shared product link.'});
  let result;try{result=await resolveShare(body.link)}catch(e){return res.status(422).json({error:e.message||'Listing unavailable.'})}
  return res.status(200).json(result);
 }catch(e){return res.status(e.status||500).json({error:e.status?e.message:'Unable to import the complete gallery.'})}
}
