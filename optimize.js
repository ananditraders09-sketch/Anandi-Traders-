import {config,initializeApp,getDatabase,ref,get,set,update,onValue,getAuth,onAuthStateChanged,signInWithEmailAndPassword,signOut,setPersistence,browserSessionPersistence,$,obj,photos} from "./shared.js";
import {runTransaction} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-database.js";
import {isEmbedded,publishEmbeddedImages} from "./fast-media.js?v=15";
const app=initializeApp(config,"speed-optimizer"),db=getDatabase(app),auth=getAuth(app);
let admin=null,snapshot=null,working=false,stopped=false,generation=0;
const status=t=>$("status").textContent=t;
const progress=(n,max)=>{$("progress").max=Math.max(1,max);$("progress").value=n};
function error(t){$("errors").hidden=false;const line=document.createElement("p");line.textContent=t;$("error-list").append(line)}
function busy(value){working=value;$("scan").disabled=value;$("backup-file").disabled=value;$("start").disabled=value||!snapshot;$("stop").disabled=!value;$("logout").disabled=value}
function current(token){if(token!==generation||!admin||auth.currentUser?.uid!==admin)throw Error("Session changed. Sign in again.")}
async function requestJSON(path){
 const rest=new URL(config.databaseURL);rest.pathname=path;const r=await fetch(rest,{cache:"no-store",signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error("Firebase returned "+r.status);return r.json()
}
async function keys(){
 const url=new URL(config.databaseURL);url.pathname="/catalog.json";url.search="?shallow=true";
 const r=await fetch(url,{signal:AbortSignal.timeout(30000),cache:"no-store"});if(!r.ok)throw Error("Could not read catalogue keys: "+r.status);
 return Object.keys(obj(await r.json()));
}
function download(data){const url=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:"application/json"}));const a=document.createElement("a");a.href=url;a.download="anandi-catalog-before-speed-"+new Date().toISOString().slice(0,10)+".json";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000)}
function summarize(catalog){
 const candidates=Object.values(catalog).filter(p=>photos(p).some(isEmbedded));
 const count=candidates.reduce((n,p)=>n+photos(p).filter(isEmbedded).length,0);
 const chars=candidates.reduce((n,p)=>n+photos(p).filter(isEmbedded).reduce((sum,src)=>sum+src.length,0),0);
 $("summary").textContent=Object.keys(catalog).length+" products • "+candidates.length+" with embedded photos • "+count+" embedded images • about "+(chars/1e6).toFixed(1)+" MB of image text.";
 return candidates.length;
}
function gallerySignature(p){return JSON.stringify([p?.images??null,p?.image??null])}
// A transaction needs a complete cached snapshot. Keep a value listener
// attached until the write is acknowledged; get() alone does not keep it.
async function withLiveProduct(r,operation){
 let unsubscribe=()=>{},timer;
 try{
  const latest=await new Promise((resolve,reject)=>{
   timer=setTimeout(()=>reject(Error("Timed out reading one product. Please retry.")),30000);
   unsubscribe=onValue(r,s=>{clearTimeout(timer);resolve(s.val())},e=>{clearTimeout(timer);reject(e)});
  });
  return await operation(latest);
 }finally{clearTimeout(timer);unsubscribe()}
}
function nextProduct(value,original,urls){
 if(!value||gallerySignature(value)!==gallerySignature(original))return undefined;
 const next={...value,images:urls};delete next.image;return next;
}
// Independent REST compare-and-swap fallback if SDK still aborts a transaction.
// Never overwrite a changed/deleted product or issue an unconditional write.
async function conditionalReplace(id,original,urls,token){
 current(token);const url=new URL(config.databaseURL);
 url.pathname="/catalog/"+encodeURIComponent(id)+".json";
 const request=await fetch(url,{headers:{"X-Firebase-ETag":"true"},cache:"no-store",signal:AbortSignal.timeout(30000)});
 if(!request.ok)throw Error("Unable to verify product: HTTP "+request.status);
 const tag=request.headers.get("ETag"),fresh=await request.json();
 const next=nextProduct(fresh,original,urls);if(!next)return false;
 if(!tag)throw Error("Firebase did not expose a version tag; no unsafe overwrite attempted.");
 current(token);const actor=auth.currentUser;const idToken=await actor.getIdToken();
 current(token);url.searchParams.set("auth",idToken);
 const written=await fetch(url,{method:"PUT",headers:{"Content-Type":"application/json","If-Match":tag},body:JSON.stringify(next),cache:"no-store",signal:AbortSignal.timeout(30000)});
 if(written.status===412)return false;
 if(!written.ok)throw Error("Conditional write rejected: HTTP "+written.status);
 const confirmed=await written.json();
 if(!confirmed||JSON.stringify(photos(confirmed))!==JSON.stringify(urls))throw Error("Write confirmation did not match the expected gallery. Re-scan.");
 return true;
}
await setPersistence(auth,browserSessionPersistence);
onAuthStateChanged(auth,async user=>{
 const token=++generation;admin=null;snapshot=null;$("work").hidden=true;$("login").hidden=false;
 if(!user)return;
 try{if((await get(ref(db,"admins/"+user.uid))).val()!==true)throw Error("Administrator account required.");if(token!==generation)return;admin=user.uid;$("login").hidden=true;$("work").hidden=false;busy(false);status("Ready — optimizer v16 transaction fix. Scan the catalogue to make a backup.")}
 catch(e){$("login-message").textContent=e.message;await signOut(auth)}
});
$("login-form").onsubmit=async e=>{e.preventDefault();$("login-message").textContent="Signing in…";try{await signInWithEmailAndPassword(auth,$("email").value,$("password").value);$("password").value="";$("login-message").textContent=""}catch{$("login-message").textContent="Sign-in failed. Check your admin email and password."}};
$("logout").onclick=()=>signOut(auth);
$("stop").onclick=()=>{stopped=true;status("Stopping after the current operation…")};
$("scan").onclick=async()=>{
 if(!admin||working)return;busy(true);snapshot=null;stopped=false;const token=generation;$("errors").hidden=true;$("error-list").replaceChildren();
 try{
  status("Reading product IDs…");const ids=await keys();const catalog={};let n=0;
  // Download in small concurrent batches, not a single massive catalogue request.
  for(let i=0;i<ids.length;i+=4){current(token);if(stopped)throw Error("Scan stopped; no products were changed.");
   await Promise.all(ids.slice(i,i+4).map(async id=>{const value=await requestJSON("/catalog/"+encodeURIComponent(id)+".json");if(value)catalog[id]=value;n++;progress(n,ids.length);status("Backing up "+n+" / "+ids.length+" products…")}));
  }
  current(token);snapshot=catalog;download({version:1,catalog});const count=summarize(catalog);
  status(count?"Backup download started. Keep the file, then click Optimize catalogue.":"No embedded product photos found. Catalogue is already lightweight. You can enable optimized future uploads with step 2.");
 }catch(e){snapshot=null;status("Scan failed: "+e.message+" No catalogue changes made.")}finally{busy(false)}
};
$("backup-file").onchange=async()=>{
 const file=$("backup-file").files[0];if(!file||working||!admin)return;
 busy(true);snapshot=null;const token=generation;stopped=false;$("errors").hidden=true;$("error-list").replaceChildren();
 try{
  if(file.size>300000000)throw Error("Backup file is too large; use Scan instead.");
  status("Reading existing local backup…");
  const parsed=JSON.parse(await file.text());current(token);
  if(parsed.version!==1||!parsed.catalog||typeof parsed.catalog!=="object"||Array.isArray(parsed.catalog)||!Object.keys(parsed.catalog).length||Object.values(parsed.catalog).some(p=>!p||typeof p!=="object"||typeof p.name!=="string"))throw Error("Choose an original optimiser catalogue backup JSON.");
  snapshot=parsed.catalog;summarize(snapshot);status("Backup loaded. Click Optimize catalogue. Each product is checked against current Firebase data before any write.");
 }catch(e){snapshot=null;status("Backup could not be loaded: "+e.message)}finally{busy(false)}
};
$("start").onclick=async()=>{
 if(!admin||working||!snapshot)return;
 if(!confirm("Have you saved the backup? Move embedded photos to separate media records and replace their catalogue entries with verified image URLs?"))return;
 const token=generation;busy(true);stopped=false;let done=0,skipped=0,failed=0,visited=0,verified=false;const cache=new Map();const candidates=Object.entries(snapshot).filter(([,p])=>photos(p).some(isEmbedded));
 try{
  for(const [id,p] of candidates){
   current(token);if(stopped)break;status("Optimizing "+(visited+1)+" / "+candidates.length+" — "+done+" converted, "+skipped+" skipped, "+failed+" failed: "+String(p.name||id));
   try{
    // Check actual source record again, to avoid replacing a concurrently edited gallery.
    const r=ref(db,"catalog/"+id);
    const outcome=await withLiveProduct(r,async latest=>{
     if(!latest||gallerySignature(latest)!==gallerySignature(p))return "changed";
     const source=photos(latest);
     const urls=await publishEmbeddedImages(source,{cache,verify:!verified,write:async(hash,record)=>{current(token);await update(ref(db,"productMedia/"+hash),record)}});
     verified=true;current(token);
     const result=await runTransaction(r,value=>nextProduct(value,latest,urls),{applyLocally:false});
     if(result.committed){
      if(JSON.stringify(photos(result.snapshot.val()))!==JSON.stringify(urls))throw Error("Gallery verification failed. Re-scan.");
      return "done";
     }
     // No unconditional writes: retry using Firebase's server-side ETag guard.
     return await conditionalReplace(id,latest,urls,token)?"done":"changed";
    });
    if(outcome==="done"){done++;}else{skipped++;error((p.name||id)+": actual gallery change or deletion; skipped.");}
    if(!done&&skipped>=3)throw Error("No galleries converted after three skips. Stop and re-scan before trying again.");

   }catch(e){failed++;error((p.name||id)+": "+e.message);if(!verified){throw Error("First photo could not be verified. Existing catalogue unchanged. "+e.message)}if(failed>=3)throw Error("Paused after three errors to avoid repeated failure.")}
   finally{visited++;progress(visited,candidates.length)}
  }
  if(!stopped&&!failed&&!skipped){
   // Enable separate storage for future uploads only after verifying the endpoint.
   if(verified||candidates.length===0){
    await set(ref(db,"storefront/fastMediaEnabled"),true);
   }
  }
  status((stopped?"Stopped safely.":"Finished.")+" "+done+" converted, "+skipped+" skipped, "+failed+" failed. "+(!stopped&&!failed&&!skipped?"Future upload optimization enabled. Refresh the store and admin.":"Re-scan and retry outstanding photos."));
 }catch(e){status("Paused: "+e.message+"\n"+done+" converted • "+skipped+" skipped • "+failed+" failed. Original photos remain in media or the existing catalogue. Re-scan to resume.")}finally{snapshot=null;busy(false)}
};
