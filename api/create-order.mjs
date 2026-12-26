import {getFirebaseProjectConfig} from '../server/order-push-config.mjs';
import {body,bearer,respond,error,fail,sendOrder} from '../server/order-push.mjs';
function field(p,k,max,pattern){
 const v=p[k];if(typeof v!=='string'||v.length>max||!pattern.test(v))fail(400,'Invalid '+k+'.');return v;
}
export function cleanOrder(p){
 if(!p||typeof p!=='object')fail(400,'Invalid order.');
 if(!Array.isArray(p.items)||p.items.length<1||p.items.length>100)fail(400,'Invalid items.');
 return {customer:field(p,'customer',100,/\S/),phone:field(p,'phone',10,/^\d{10}$/),address:field(p,'address',500,/\S/),pin:field(p,'pin',6,/^[1-9]\d{5}$/),coupon:field(p,'coupon',30,/^[\s\S]*$/),
 items:p.items.map(i=>{if(!i||typeof i!=='object'||!Number.isInteger(i.qty)||i.qty<1||i.qty>99)fail(400,'Invalid quantity.');return {id:field(i,'id',128,/^[^.#$\[\]\/\x00-\x1f\x7f]+$/),variant:field(i,'variant',150,/^[\s\S]*$/),qty:i.qty};}),status:'Requested',createdAt:Date.now()};
}
export default async function handler(req,res){
 try{
  const b=body(req),jwt=bearer(req);
  if(typeof b.orderId!=='string'||!/^[A-Za-z0-9_-]{20}$/.test(b.orderId))fail(400,'Invalid order ID.');
  const order=cleanOrder(b.order),{key,db}=await getFirebaseProjectConfig();
  const a=await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key='+encodeURIComponent(key),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({idToken:jwt}),signal:AbortSignal.timeout(8000)});
  if(!a.ok)fail(a.status>=500?503:401,'Verify your account and sign in again.');
  const u=(await a.json()).users?.[0];if(!u?.localId||!u.emailVerified||u.disabled)fail(403,'Verified customer account required.');
  const url=new URL('/customerOrders/'+encodeURIComponent(u.localId)+'/'+b.orderId+'.json',db);url.searchParams.set('auth',jwt);
  const r=await fetch(url,{method:'PUT',headers:{'Content-Type':'application/json','If-Match':'null_etag'},body:JSON.stringify(order),signal:AbortSignal.timeout(12000)});
  if(!r.ok){
    // A previous attempt may already have completed. Never overwrite it.
    const prev=await fetch(url,{signal:AbortSignal.timeout(6000)});
    if(prev.ok){const existing=await prev.json();if(existing&&existing.customer===order.customer&&existing.phone===order.phone&&existing.address===order.address&&existing.pin===order.pin)return respond(res,200,{saved:true,notified:null});}
    fail(r.status>=500?503:403,'Order not accepted by Firebase. Check stock and checkout information.');
  }
  let notified=0;
  try{notified=await sendOrder(b.orderId)}catch(e){console.error('Order saved; push delivery failed:',e.code||e.status||'push_error');}
  return respond(res,200,{saved:true,notified});
 }catch(e){return error(res,e);}
}
