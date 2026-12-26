import {body,seller,checkToken,tokenKey,message,respond,error,fail} from '../server/order-push.mjs';
export default async function handler(req,res){
 try{
  const b=body(req),a=await seller(req),token=checkToken(b.token),key=tokenKey(token),r=a.db.ref('sellerPushDevices/'+a.uid+'/'+key);
  if(b.action==='register'){
    // Keep a bounded list; this token can be refreshed without creating duplicates.
    const all=await r.parent.get();if(!all.hasChild(key)&&all.numChildren()>=10)fail(409,'Device limit reached. Sign out of an older device.');
    await r.update({token,updatedAt:Date.now()});
    return respond(res,200,{ok:true,message:'Order notifications enabled.'});
  }
  if(b.action==='unregister'){await r.remove();return respond(res,200,{ok:true,message:'Device removed.'});}
  if(b.action==='test'){
    const current=await r.get();if(current.child('token').val()!==token)fail(400,'Register this device first.');
    const gate=await r.child('lastTest').transaction(old=>Date.now()-Number(old||0)>=30000?Date.now():undefined);
    if(!gate.committed)fail(429,'Wait 30 seconds before testing again.');
    await a.messaging.send(message(a.uid,token,'test'));
    return respond(res,200,{ok:true,message:'Test alert sent to Firebase. Check your notification tray.'});
  }
  fail(400,'Invalid action.');
 }catch(e){return error(res,e);}
}
