import {createHash} from 'node:crypto';
import {initializeApp,cert,getApps} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {getDatabase} from 'firebase-admin/database';
import {getMessaging} from 'firebase-admin/messaging';
import {getFirebaseProjectConfig} from './order-push-config.mjs';
export function fail(status,message){throw Object.assign(new Error(message),{status});}
export function body(req){
 if(req.method!=='POST')fail(405,'POST required.');
 let b=req.body;if(typeof b==='string')try{b=JSON.parse(b)}catch{fail(400,'Invalid JSON.')}
 if(!b||typeof b!=='object'||Array.isArray(b)||JSON.stringify(b).length>45000)fail(400,'Invalid request.');
 return b;
}
export function bearer(req){let m=/^Bearer ([A-Za-z0-9_.-]{20,12000})$/.exec(req.headers.authorization||'');if(!m)fail(401,'Sign in required.');return m[1];}
export function respond(res,status,data){res.setHeader('Cache-Control','no-store');return res.status(status).json(data);}
export function error(res,e){return respond(res,e.status||503,{ok:false,message:e.status?e.message:'Notification service unavailable. Check server configuration.'});}
export async function admin(){
 const {db}=await getFirebaseProjectConfig();
 let account;try{account=JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON||'');if(!account.project_id||!account.private_key||!account.client_email)throw Error()}catch{fail(503,'Set FIREBASE_SERVICE_ACCOUNT_JSON in Vercel.')}
 const name='anandi-order-push';
 const app=getApps().find(a=>a.name===name)||initializeApp({credential:cert(account),databaseURL:db.origin,projectId:account.project_id},name);
 return {db:getDatabase(app),auth:getAuth(app),messaging:getMessaging(app)};
}
export const tokenKey=token=>createHash('sha256').update(token).digest('hex');
export function checkToken(t){if(typeof t!=='string'||! /^[A-Za-z0-9_:\-.]{20,4096}$/.test(t))fail(400,'Invalid messaging token.');return t;}
export async function seller(req){
 const a=await admin();let u;
 try{u=await a.auth.verifyIdToken(bearer(req),true)}catch{fail(401,'Invalid or expired session.')}
 if((await a.db.ref('admins/'+u.uid).get()).val()!==true)fail(403,'Administrator access required.');
 return {...a,uid:u.uid};
}
export function message(uid,token,kind,orderId=''){
 return {token,data:{uid,kind,orderId},android:{priority:'high',ttl:86400000}};
}
export async function sendOrder(orderId){
 const a=await admin(),snap=await a.db.ref('sellerPushDevices').get(),messages=[],refs=[];
 for(const user of Object.entries(snap.val()||{})){
   const [uid,devices]=user;
   if(messages.length>=50)break;
   if((await a.db.ref('admins/'+uid).get()).val()!==true)continue;
   for(const [key,d] of Object.entries(devices||{})){
      if(messages.length>=50)break;
      if(typeof d?.token!=='string')continue;
      messages.push(message(uid,d.token,'order',orderId));refs.push('sellerPushDevices/'+uid+'/'+key);
   }
 }
 if(!messages.length)return 0;
 const result=await a.messaging.sendEach(messages);
 await Promise.allSettled(result.responses.map((r,i)=>['messaging/registration-token-not-registered','messaging/invalid-registration-token'].includes(r.error?.code)?a.db.ref(refs[i]).remove():Promise.resolve()));
 return result.successCount;
}
