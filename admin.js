import {PLATFORM_NAMES,purchaseSettings,validatePurchaseSettings,marketplaceDestination,validMarketplaceLink,listingPID,resolveListing,exportFlipkartLink} from "./purchase-routing.js?v=24";
import {LISTING_RECORDS} from "./marketplace-sku-map.js?v=24";
import {isEmbedded,thumbnailURL,publishEmbeddedImages} from "./fast-media.js?v=15";
import {incomingShare,importSharedGallery} from "./shared-gallery-client.js?v=13";
import {runTransaction} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-database.js";
import {GOOGLE_LENS_HOME,listingSearches,downloadableCover,checkPhotoURL,autoFindProductPhotos} from "./internet-image-search.js?v=12";
import {matchProduct,groupImageFiles,parseGalleryCatalog,originalDataURL} from "./bulk-images.js?v=6";
import {parseMarketplaceLink,parseCatalog,exampleRecord,normalizeRecord,parseImageURLs} from "./marketplace-import.js?v=6";
import {config,initializeApp,getDatabase,ref,get,set,update,onValue,remove,push,getAuth,onAuthStateChanged,signInWithEmailAndPassword,signOut,sendPasswordResetEmail,setPersistence,browserSessionPersistence,$,el,btn,obj,entries,money,photos,pic,safeImage,pinRate,discount,statuses,printPage} from "./shared.js";
const app=initializeApp(config),db=getDatabase(app),auth=getAuth(app);let catalogReady=false,allowed=false,user=null,stops=[],active="dashboard",catalog={},costs={},extras={},cats={},settings={},storefront={},orders={},oldOrders={},requests={},submissions={},published={},activity={},social={},editing=null,editingImages=[],sortable=null,busy=false,toastTimer,epoch=0;
const state={};let inventoryCategory="",inventorySearch="",inventoryTrending=false,inventoryPage=0,inventorySelected=new Set(),adminFrame=0;const INVENTORY_SIZE=25;
const pageDependencies={dashboard:["catalog","customerOrders","orders"],inventory:["catalog","productCosts","productExtras","categories"],orders:["catalog","customerOrders","orders","orderRequests","productCosts","productExtras","storefront"],reviews:["catalog","reviewSubmissions","reviews"],backup:["adminActivity"],categories:["catalog","categories","productExtras"]};
function scheduleAdminRender(){if(adminFrame)return;adminFrame=requestAnimationFrame(()=>{adminFrame=0;if(allowed&&!busy)render()})}
let sharedLink=incomingShare();
function notify(t){$("toast").textContent=t;$("toast").hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$("toast").hidden=true,4000)}
function panel(title){const b=el("section",undefined,"panel");if(title)b.append(el("h2",title));return b}
function field(label,value="",type="text",required=false){const w=el("label",label),e=el(type==="textarea"?"textarea":type==="select"?"select":"input");if(e.tagName==="INPUT")e.type=type;e.className="field";e.value=value??"";e.required=required;w.append(e);return [w,e]}
function select(label,values,value=""){const [w,e]=field(label,"","select");values.forEach(v=>e.append(new Option(v,v)));e.value=value;return [w,e]}
function check(label,value=false){const w=el("label"),e=el("input");e.type="checkbox";e.checked=!!value;w.append(e,document.createTextNode(" "+label));return [w,e]}
function submit(text,fn,form){const b=el("button",text,"btn");b.type="submit";form.append(b);form.onsubmit=async e=>{e.preventDefault();if(busy||!allowed)return;busy=true;b.disabled=true;try{await fn()}catch(x){notify(x.message||"Save failed. Verify database rules.")}finally{busy=false;b.disabled=false}};return b}
function download(name,data,type="application/json"){const url=URL.createObjectURL(new Blob([data],{type}));const a=el("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function log(action,details=""){if(!allowed)return Promise.resolve();return set(push(ref(db,"adminActivity")),{action:String(action).slice(0,100),details:String(details).slice(0,300),createdAt:Date.now()}).catch(()=>{})}
function listen(path,fn){stops.push(onValue(ref(db,path),s=>{fn(obj(s.val()));if(!busy&&pageDependencies[active]?.includes(path))scheduleAdminRender()},()=>notify("Cannot read "+path+". Check Firebase rules.")))}
function stop(){catalogReady=false;stops.forEach(fn=>fn());stops=[];if(adminFrame)cancelAnimationFrame(adminFrame);adminFrame=0;inventorySelected.clear();inventorySearch="";inventoryCategory="";inventoryTrending=false;inventoryPage=0}
async function guard(u){const token=++epoch;stop();allowed=false;$("admin").hidden=true;$("login").hidden=false;if(!u)return;try{const s=await get(ref(db,"admins/"+u.uid));if(token!==epoch||auth.currentUser?.uid!==u.uid)return;if(s.val()!==true){$("login-msg").textContent="Not authorized as an administrator.";await signOut(auth);return}user=u;allowed=true;$("login").hidden=true;$("admin").hidden=false;$("password").value="";listen("catalog",v=>{catalog=v;catalogReady=true});listen("productCosts",v=>costs=v);listen("productExtras",v=>extras=v);listen("categories",v=>cats=v);listen("publicSettings",v=>settings=v);listen("storefront",v=>storefront=v);listen("customerOrders",v=>orders=v);listen("orders",v=>oldOrders=v);listen("orderRequests",v=>requests=v);listen("reviewSubmissions",v=>submissions=v);listen("reviews",v=>published=v);listen("adminActivity",v=>activity=v);listen("socialLinks",v=>social=v);go(sharedLink?"shareGallery":"dashboard")}catch{$("login-msg").textContent="Could not verify admin permissions.";await signOut(auth)}}
await setPersistence(auth,browserSessionPersistence);await signOut(auth);onAuthStateChanged(auth,guard);
$("login-form").onsubmit=async e=>{e.preventDefault();$("login-msg").textContent="Signing in…";try{await signInWithEmailAndPassword(auth,$("email").value,$("password").value);$("login-msg").textContent=""}catch{$("login-msg").textContent="Sign-in failed. Check your email and password."}};
$("reset").onclick=async()=>{try{await sendPasswordResetEmail(auth,$("email").value);notify("If registered, reset instructions will be sent.")}catch{notify("Enter a valid email.")}};
$("logout").onclick=()=>signOut(auth);
document.querySelectorAll("[data-page]").forEach(b=>b.onclick=()=>{if(busy)return notify("Please wait for the current operation.");go(b.dataset.page)});
function go(page){if(!allowed)return;if(active!==page){if(adminFrame)cancelAnimationFrame(adminFrame);adminFrame=0;if(page==="inventory"){inventoryPage=0;inventorySelected.clear()}}active=page;if(page==="product"){editing=null;editingImages=[]}document.querySelectorAll("[data-page]").forEach(b=>b.classList.toggle("active",b.dataset.page===page));$("page-title").textContent=({dashboard:"Dashboard",inventory:"Inventory",product:"Add Product",marketplace:"Import Product Link",shareGallery:"Import Shared Product Gallery",bulkImages:"Bulk Images",categories:"Categories",orders:"Orders",reviews:"Review Moderation",banners:"Homepage & Category Banners",offers:"Offers & Delivery",settings:"Website Settings",backup:"Backup & Activity"})[page];render()}
function render(){if(!allowed)return;if(adminFrame)cancelAnimationFrame(adminFrame);adminFrame=0;const root=$("page");if(sortable){sortable.destroy();sortable=null}root.replaceChildren();({dashboard,inventory,product,marketplace,shareGallery,bulkImages,categories,ordersPage,reviewsPage,banners,offers,settingsPage,backup})[({orders:"ordersPage",reviews:"reviewsPage",settings:"settingsPage"})[active]||active]?.(root)}
function orderList(){return entries(orders).flatMap(([uid,list])=>entries(list).map(([id,o])=>({...o,id,uid})))}
function paidStatus(o){return ["Delivered","Completed","completed","delivered"].includes(o.status)}
function sales(){return [...orderList(),...entries(oldOrders).map(([id,o])=>({...o,id}))].filter(o=>paidStatus(o)&&Number.isFinite(Number(o.total)))}
function statsBox(name,value){const b=panel();b.classList.add("stat");b.append(el("span",name,"small"),el("strong",value));return b}
function dashboard(root){const complete=sales(),rev=complete.reduce((n,o)=>n+Number(o.total||0),0),cost=complete.reduce((n,o)=>n+Number(o.cost||0),0),known=complete.every(o=>Number.isFinite(Number(o.cost)));const low=entries(catalog).filter(([id,p])=>p.stock!==undefined&&Number(p.stock)<=5);const stats=el("div",undefined,"stats");stats.append(statsBox("Total products",catalogReady?Object.keys(catalog).length:"Loading…"),statsBox("Total orders",orderList().length+Object.keys(oldOrders).length),statsBox("Delivered order revenue",money(rev)),statsBox("Gross margin estimate",known?money(rev-cost):"Cost data missing"));root.append(stats);const b=panel("Sales report"),sel=el("select");["Last 7 days","Last 30 days","All time"].forEach(s=>sel.append(new Option(s,s)));const report=el("div");function graph(){const days=sel.value==="Last 7 days"?7:sel.value==="Last 30 days"?30:0;let list=complete.filter(o=>!days||Number(o.createdAt)>=Date.now()-days*86400000),total=list.reduce((n,o)=>n+Number(o.total||0),0);const chart=el("div",undefined,"chart");const rows=Array.from({length:7},(_,i)=>{const d=new Date();d.setHours(0,0,0,0);d.setDate(d.getDate()-6+i);return{label:d.toLocaleDateString("en-IN",{weekday:"short"}),value:complete.filter(o=>o.createdAt>=d.getTime()&&o.createdAt<d.getTime()+86400000).reduce((n,o)=>n+Number(o.total||0),0)}});const max=Math.max(1,...rows.map(x=>x.value));rows.forEach(x=>{const a=el("div",undefined,"bar-wrap"),bar=el("div",undefined,"bar");bar.style.height=(Math.max(2,x.value/max*125))+"px";a.append(el("span",money(x.value)),bar,el("div",x.label));chart.append(a)});report.replaceChildren(el("p","Delivered-order total: "+money(total)),el("p","Last seven days (order creation date)","small"),chart,btn("Export report CSV",()=>download("sales-report.csv",["Order ID,Status,Total,Cost",...list.map(x=>[x.id,x.status,x.total,x.cost??""].map(csvCell).join(","))].join("\n"),"text/csv"),"secondary"))}sel.onchange=graph;b.append(sel,report);graph();root.append(b);const l=panel("Low-stock products");low.forEach(([id,p])=>l.append(el("p",p.name+" — "+p.stock+" remaining")));if(!low.length)l.append(el("p","No low-stock products.","small"));root.append(l)}
function table(headers){const sc=el("div",undefined,"scroll"),t=el("table",undefined,"table"),head=el("tr");headers.forEach(x=>head.append(el("th",x)));t.append(head);sc.append(t);return [sc,t]}
function tr(t,values){const row=el("tr");values.forEach(v=>{const td=el("td");if(v instanceof Node)td.append(v);else td.textContent=String(v??"");row.append(td)});t.append(row);return row}
const csvCell=v=>'"'+String(v??"").replace(/"/g,'""').replace(/^[=+@-]/,"'$&")+'"';
async function optimizedUploads(images){
 if(!images.some(isEmbedded))return images;
 // Keep pre-migration behavior until the administrator finishes the one-time migration.
 if((await get(ref(db,"storefront/fastMediaEnabled"))).val()!==true)return images;
 const actor=auth.currentUser?.uid;
 return publishEmbeddedImages(images,{verify:true,write:async(hash,record)=>{if(!allowed||auth.currentUser?.uid!==actor)throw Error("Admin session changed");await update(ref(db,"productMedia/"+hash),record)}});
}
function inventoryPhoto(src,name){
 const b=el("div");b.style.cssText="width:72px;height:72px;flex:0 0 72px;display:grid;place-items:center;background:#f4f3f1;border-radius:8px;overflow:hidden";
 const missing=()=>{b.replaceChildren(el("span","No image","small"))};
 if(!safeImage(src)){missing();return b}
 const img=pic(thumbnailURL(src),name);img.decoding="async";img.width=72;img.height=72;img.style.cssText="width:100%;height:100%;object-fit:contain";img.onerror=missing;b.append(img);return b;
}
function bulkImages(root){
 const b=panel("Bulk image update"),message=el("p","","notice"),summary=el("p","","small"),preview=el("div");
 const permission=check("I own these photos or have permission to use them.");
 const replace=check("Replace existing image galleries (otherwise fill missing galleries only).");
 const files=el("input");files.type="file";files.multiple=true;files.accept=".webp,.jpg,.jpeg,.png,.gif";
 const folderFiles=el("input");folderFiles.type="file";folderFiles.multiple=true;folderFiles.setAttribute("webkitdirectory","");folderFiles.setAttribute("directory","");const sheet=el("input");sheet.type="file";sheet.accept=".csv,.json";
 let groups=new Map(),errors=[],loading=false;
 const alive=()=>allowed&&active==="bulkImages"&&root.isConnected;
 function draw(){
  preview.replaceChildren();let matched=0,unknown=0,duplicate=0,total=0;
  const seen=new Set(),[sc,t]=table(["SKU / FSN","Product","Images","Status"]);
  for(const [key,images] of groups){
   const ids=matchProduct(catalog,extras,key);let label=ids.length===1?(catalog[ids[0]]?.name||""):"—";
   let state=ids.length===0?"Not found":ids.length>1?"Ambiguous":seen.has(ids[0])?"Duplicate target":"Matched";
   if(state==="Matched"){matched++;seen.add(ids[0]);total+=images.length}
   else if(state==="Not found")unknown++;else duplicate++;
   tr(t,[key,label,images.length,state]);
  }
  summary.textContent=matched+" matched products • "+total+" supplied images • "+unknown+" not found • "+duplicate+" ambiguous/duplicates • "+errors.length+" invalid rows/files";
  preview.append(sc);if(errors.length)preview.append(el("p",errors.slice(0,8).join(" | "),"small"));
 }
 function startLoad(){if(!allowed||busy||loading||!permission[1].checked){message.textContent="Confirm image permission before selecting files.";return false}loading=true;message.textContent="Reading images…";return true}
 async function loadPhotoFiles(control){if(!startLoad()){control.value="";return}try{
  const result=groupImageFiles([...control.files]);const next=new Map();errors=result.errors;
  for(const [key,items] of result.groups){try{
    const urls=[];let bytes=0;
    for(const {file} of items){if(!alive())return;const data=await originalDataURL(file);bytes+=data.length;if(bytes>12*1024*1024)throw Error("Gallery size limit reached");urls.push(data)}
    next.set(key,urls);
  }catch(e){errors.push(key+": "+e.message)}}
  if(!alive())return;groups=next;message.textContent="Original file bytes retained. Preview matches before saving.";draw();
 }finally{loading=false;control.value=""}}
 files.onchange=()=>loadPhotoFiles(files);folderFiles.onchange=()=>loadPhotoFiles(folderFiles);
 sheet.onchange=async()=>{const file=sheet.files[0];if(!file||!startLoad()){sheet.value="";return}try{
  if(file.size>5*1024*1024)throw Error("Use a file under 5 MB.");
  const r=parseGalleryCatalog(await file.text(),file.name);if(!alive())return;groups=r.groups;errors=r.errors;message.textContent="Image URL order retained. Preview matches before saving.";draw();
 }catch(e){message.textContent=e.message}finally{loading=false;sheet.value=""}};
 const apply=btn("Apply Bulk Images",async()=>{
  if(!allowed||busy||loading||!groups.size||!permission[1].checked)return notify("Load authorized images first.");
  const canReplace=replace[1].checked;
  if(!confirm(canReplace?"Replace matched product galleries? Existing images for those products will be replaced.":"Fill empty galleries for matched products? Existing galleries will be kept."))return;
  busy=true;apply.disabled=true;const actor=auth.currentUser?.uid;let done=0,skipped=0,failed=0;
  try{
   const [c,e]=await Promise.all([get(ref(db,"catalog")),get(ref(db,"productExtras"))]);
   const current=obj(c.val()),extra=obj(e.val()),seen=new Set();
   for(const [key,images] of groups){
    if(!allowed||auth.currentUser?.uid!==actor)break;
    const ids=matchProduct(current,extra,key);
    if(ids.length!==1||seen.has(ids[0])||(!canReplace&&photos(current[ids[0]]).length)){skipped++;continue}
    const id=ids[0];seen.add(id);
    try{const hosted=await optimizedUploads(images);await update(ref(db),{["catalog/"+id+"/images"]:hosted,["catalog/"+id+"/image"]:null,["catalog/"+id+"/updatedAt"]:Date.now()});done++}catch(e){failed++;if(failed>=3)break}
    message.textContent=done+" updated • "+skipped+" skipped • "+failed+" failed";
   }
   await log("Bulk image update",String(done));message.textContent=done+" updated • "+skipped+" skipped • "+failed+" failed. Product visibility, prices and stock unchanged.";
  }catch(e){message.textContent=e.message||"Firebase read failed."}finally{busy=false;apply.disabled=false}
 });
 b.append(el("p","Match your authorized photo files or image URL catalog to existing products by exact SKU or marketplace FSN. Images are saved in order; products remain hidden if currently hidden.","small"),permission[0],el("h3","Option A · original image files"),el("p","Name files SKU_1.webp, SKU_2.webp, etc. Original bytes retained up to 449 KB per file; larger files require an authorized HTTPS image URL.","small"),files,el("h3","Choose the entire Product-Image-Folders directory"),el("p","Folders use FSN__Product name and photos use 01.webp, 02.webp, 03.webp. Empty folders have no images to import.","small"),folderFiles,el("h3","Option B · CSV or JSON image URLs"),el("p","Columns: sku, image1, image2, image3 (or FSN and an ordered images array).","small"),sheet,btn("Download image CSV template",()=>download("bulk-images-template.csv","sku,image1,image2,image3\nAJUJSC001,,,\n","text/csv"),"secondary"),replace[0],summary,preview,message,apply);root.append(b);draw();
}
async function deleteProduct(id){return deleteProducts([id])}
async function deleteProducts(selected){
 if(!allowed||busy)return;
 const ids=[...new Set(selected)].filter(id=>Object.prototype.hasOwnProperty.call(catalog,id));
 if(!ids.length)return notify("Select products to delete.");
 const selectedIds=new Set(ids);
 const signatures=ids.map(id=>catalog[id]).map(p=>({sku:String(p.sku||"").trim().toUpperCase(),name:String(p.name||"").trim().toLowerCase()}));
 const similar=entries(catalog).filter(([other,q])=>!selectedIds.has(other)&&signatures.some(p=>(p.sku&&String(q.sku||"").trim().toUpperCase()===p.sku)||(p.name&&String(q.name||"").trim().toLowerCase()===p.name)));
 const warning=similar.length?"\n\n"+similar.length+" unselected record(s) have the same SKU or name. They will remain.":"";
 const label=ids.length===1?catalog[ids[0]].name:ids.length+" selected products";
 if(!confirm("Permanently delete "+label+" from inventory and the online store? This cannot be undone. Existing orders are preserved."+warning))return;
 if(ids.length>1&&prompt('Type DELETE '+ids.length+' to confirm permanent bulk deletion.')!=='DELETE '+ids.length)return notify("Bulk deletion cancelled.");
 const token=epoch;busy=true;
 try{
  const changes={};
  ids.forEach(id=>{changes["catalog/"+id]=null;changes["productCosts/"+id]=null;changes["productExtras/"+id]=null});
  await update(ref(db),changes);
  if(token!==epoch||!allowed)return;
  // The atomic update is acknowledged before confirming individual product records.
  for(let i=0;i<ids.length;i+=12){
   if(token!==epoch||!allowed)return;
   const batch=ids.slice(i,i+12);
   const snapshots=await Promise.all(batch.map(id=>get(ref(db,"catalog/"+id))));
   if(snapshots.some(snapshot=>snapshot.exists()))throw Error("Some products still exist. Refresh inventory to check.");
  }
  if(token!==epoch||!allowed)return;
  ids.forEach(id=>{delete catalog[id];delete costs[id];delete extras[id]});
  await log(ids.length===1?"Delete product":"Bulk delete products",ids.length===1?ids[0]:String(ids.length)+" products");
  notify(ids.length+" deleted from inventory and online store."+(similar.length?" Other matching listings may remain.":""));
 }catch(e){if(token===epoch)notify("Deletion not verified: "+(e.message||"Check connection and Firebase rules."))}
 finally{busy=false;if(token===epoch&&allowed&&["inventory","dashboard"].includes(active))render()}
}
function matchesInventory(p,category,query){return (!category||p.cat===category)&&[p.name,p.sku,p.cat].join(" ").toLowerCase().includes(String(query||"").toLowerCase())}
async function setTrending(selected,value){
 if(!allowed||busy)return;
 const ids=[...new Set(selected)].filter(id=>Object.prototype.hasOwnProperty.call(catalog,id));
 if(!ids.length)return notify("Select products first.");
 const token=epoch;busy=true;
 try{
  const changes={};
  for(const id of ids)changes["productExtras/"+id+"/trending"]=value;
  await update(ref(db),changes);
  if(!allowed||token!==epoch)return;
  for(const id of ids)extras[id]={...obj(extras[id]),trending:value};
  const hidden=ids.filter(id=>extras[id]?.hidden===true).length;
  await log(value?"Mark trending":"Remove trending",String(ids.length)+" products");
  notify((value?"Marked trending: ":"Removed from trending: ")+ids.length+(value&&hidden?" ("+hidden+" hidden; not displayed in store)":""));
 }catch(e){if(token===epoch)notify("Could not update trending: "+(e.message||"Check connection."))}
 finally{busy=false;if(token===epoch&&allowed&&active==="inventory")render()}
}
let autoGallerySummary="",autoGalleryErrors=[];
async function autoFindSelected(selected,progress){
 if(!allowed||busy)return;
 const ids=[...new Set(selected)].filter(id=>catalog[id]&&photos(catalog[id]).length===1);
 if(!ids.length)return notify("Select products with exactly one cover image.");
 if(!confirm("Search for extra photos for "+ids.length+" products? Confirm you own or have permission to use the photos from the matched listings. Each search consumes one Vision API unit. Existing galleries will be preserved."))return;
 const token=epoch;busy=true;let saved=0,skipped=0,failed=0;const errors=[];
 try{
  for(let i=0;i<ids.length;i++){
   if(!allowed||token!==epoch)break;
   const id=ids[i];progress.textContent="Searching "+(i+1)+" / "+ids.length+" • "+saved+" updated • "+failed+" without results";
   try{
    const r=ref(db,"catalog/"+id),p=(await get(r)).val(),current=p?photos(p):[];
    if(current.length!==1){skipped++;continue}
    const ex=extras[id]||{},result=await autoFindProductPhotos({cover:current[0],sku:p.sku,marketplaceKey:ex.marketplaceKey,listingURL:ex.marketplaceUrl,existing:current,user:auth.currentUser});
    if(!allowed||token!==epoch)break;
    const tx=await runTransaction(r,value=>{
     if(!allowed||token!==epoch||!value)return;
     const latest=photos(value);
     if(latest.length!==1||latest[0]!==current[0])return;
     const images=[...new Set([...latest,...result.images])];
     const next={...value,images,updatedAt:Date.now()};delete next.image;return next;
    },{applyLocally:false});
    if(tx.committed)saved++;else skipped++;
   }catch(e){failed++;errors.push((catalog[id]?.sku||id)+": "+e.message);if(/Configure Firebase|Set GOOGLE_VISION|Vision search failed|backend unavailable|Admin session|Administrator access/i.test(e.message)){errors.push("Stopped to avoid repeating a configuration or service failure.");break}}
  }
  if(allowed&&token===epoch){autoGallerySummary=saved+" updated • "+skipped+" skipped • "+failed+" without results. Products without a verified gallery are unchanged.";autoGalleryErrors=errors;await log("Find online galleries",saved+" updated");notify(autoGallerySummary)}
 }finally{busy=false;if(token===epoch&&allowed&&active==="inventory")render()}
}
function purchaseFields(existing={},importURL="",product={}){
 const current=purchaseSettings(existing,importURL);const match=resolveListing(product,existing,LISTING_RECORDS);if(match.record&&(!current.flipkartUrl||match.record.lid))current.flipkartUrl=exportFlipkartLink(match.record);const box=el("section",undefined,"panel");
 const [enabledWrap,enabled]=field("Purchase on Marketplace?","","select");
 enabled.append(new Option("No — buy on Anandi Traders","no"),new Option("Yes — redirect to marketplace","yes"));enabled.value=current.enabled?"yes":"no";
 const [platformWrap,platform]=field("Marketplace","","select");
 platform.append(new Option("Flipkart","flipkart"),new Option("Shopsy","shopsy"));platform.value=current.platform;
 const [flipWrap,flip]=field("Flipkart product / share link",current.flipkartUrl,"url");
 const [shopWrap,shop]=field("Shopsy product / share link",current.shopsyUrl,"url");
 const details=el("div",undefined,"form-grid");details.append(platformWrap,flipWrap,shopWrap);
 box.append(el("h3","Purchase destination"),enabledWrap,details,el("p","Yes: customers open the selected marketplace when clicking this product. No: customers can buy directly on your website. Marketplace prices, delivery and returns are handled there.","small"));
 return {box,value:()=>validatePurchaseSettings({enabled:enabled.value==="yes",platform:platform.value,flipkartUrl:flip.value,shopsyUrl:shop.value})};
}
function openBulkPurchase(selected){
 if(!allowed||busy)return;
 const ids=[...new Set(selected)].filter(id=>Object.prototype.hasOwnProperty.call(catalog,id));
 if(!ids.length)return notify("Select products first.");
 const dialog=el("dialog",undefined,"modal");dialog.style.maxWidth="780px";
 const form=el("form"),status=el("p","","notice");
 const [modeWrap,mode]=field("Purchase on Marketplace?","","select");
 mode.append(new Option("Choose Yes or No",""),new Option("No — buy on Anandi Traders","no"),new Option("Yes — redirect to marketplace","yes"));mode.required=true;mode.value="";
 const [platformWrap,platform]=field("Marketplace","","select");platform.append(new Option("Flipkart","flipkart"),new Option("Shopsy","shopsy"));
 const linkRows=el("div");linkRows.style.cssText="max-height:48vh;overflow:auto";
 const drafts=new Map(ids.map(id=>[id,purchaseSettings(extras[id])]));
 const [sampleWrap,sample]=field("One sample product link (optional — not needed for Flipkart)","","url");
 const auto=btn("Match selected listings automatically",()=>findLinks(),"secondary");
 async function findLinks(){
  if(busy||mode.value!=="yes")return;
  collect();const target=platform.value,fieldName=target+"Url",sampleURL=validMarketplaceLink(sample.value,target),samplePID=listingPID(sampleURL);
  if(target==="shopsy"&&sample.value.trim()&&(!sampleURL||!samplePID)){status.textContent="Open the shared link and paste the full Shopsy product page link with its PID (FSN), or leave the sample empty.";return}
  busy=true;auto.disabled=true;saveButton.disabled=true;mode.disabled=platform.disabled=true;let apiError="";
  try{
   const wanted=[];
   for(const id of ids){const d=drafts.get(id),match=resolveListing(catalog[id],extras[id],LISTING_RECORDS),fsn=match.record?.fsn;
    if(target==="flipkart"&&match.record?.lid){d[fieldName]=exportFlipkartLink(match.record);continue;}
    if(samplePID&&samplePID===fsn)d[fieldName]=sampleURL;
    if(d[fieldName]&&fsn&&listingPID(d[fieldName])&&listingPID(d[fieldName])!==fsn)d[fieldName]="";if(d[fieldName]||!fsn)continue;
    if(target==="flipkart")d[fieldName]=exportFlipkartLink(match.record);else wanted.push({id,fsn});
   }
   if(wanted.length){const token=await auth.currentUser.getIdToken();let emptyBatches=0;
    for(let i=0;i<wanted.length;i+=6){const batch=wanted.slice(i,i+6);status.textContent="Checking Shopsy listings "+(i+1)+"–"+Math.min(i+6,wanted.length)+" / "+wanted.length+"…";
     try{const response=await fetch("/api/resolve-marketplace-link",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({fsns:batch.map(x=>x.fsn)})});
      if(!response.ok){apiError="Shopsy lookup unavailable; unmatched products remain unchanged.";break}
      const result=await response.json();let found=0;for(const x of batch){const link=validMarketplaceLink(result.results?.find(y=>y.fsn===x.fsn)?.url,target);if(link&&listingPID(link)===x.fsn){drafts.get(x.id)[fieldName]=link;found++}}if(found)emptyBatches=0;else if(++emptyBatches>=2){apiError="Shopsy returned no matches twice; stopped to avoid repeated timeouts. Try another selection later.";break}
     }catch{apiError="Shopsy lookup unavailable; unmatched products remain unchanged.";break}
    }
   }
   fields.clear();drawLinks();const n=ids.filter(id=>validMarketplaceLink(drafts.get(id)[fieldName],target)).length;
   status.textContent=n+" / "+ids.length+" product links ready. "+(target==="flipkart"?"Latest seller export: 215 listings. Live availability not checked. ":"")+apiError+" Unmatched products remain unchanged. See each row for its match reason.";
  }finally{busy=false;auto.disabled=false;saveButton.disabled=false;mode.disabled=platform.disabled=false}
 }
 const fields=new Map();
 function collect(){for(const [id,input] of fields){const draft=drafts.get(id);draft[input.dataset.platform+"Url"]=input.value;}}
 function drawLinks(){collect();fields.clear();linkRows.replaceChildren();const enabled=mode.value==="yes";platformWrap.hidden=!enabled;sampleWrap.hidden=auto.hidden=!enabled;sample.disabled=!enabled;linkRows.hidden=!enabled;if(!enabled)return;
  for(const id of ids){const d=drafts.get(id),p=catalog[id];const [wrap,input]=field((p.name||id)+(p.sku?" · "+p.sku:""),d[platform.value+"Url"],"url",true);input.dataset.platform=platform.value;input.required=false;input.placeholder="Not matched yet";fields.set(id,input);const match=resolveListing(p,extras[id],LISTING_RECORDS);const note=match.record?match.source+" · FSN "+match.record.fsn+(match.record.lid?" · Listing "+match.record.lid:"")+(match.record.status?" · "+match.record.status+" in export":"")+(platform.value==="shopsy"&&!d.shopsyUrl?" · Shopsy link not confirmed":""):match.reason;wrap.append(el("small",note,"small"));linkRows.append(wrap)}
 }
 mode.onchange=platform.onchange=()=>{drawLinks();if(mode.value==="yes")findLinks()};
 const header=el("div",undefined,"modal-head");header.append(el("h2","Update purchase destination"),btn("×",()=>{if(!busy)dialog.close()},"close"));
 dialog.append(header,el("p",ids.length+" selected products. Latest listing export: 215 products. Flipkart links are generated from matching SKU and Listing ID. Each product needs its own exact link.","small"));
 form.append(modeWrap,platformWrap,sampleWrap,auto,linkRows,status);
 const saveButton=el("button","Apply to selected products","btn");saveButton.type="submit";form.append(saveButton,btn("Cancel",()=>{if(!busy)dialog.close()},"secondary"));
 form.onsubmit=async event=>{
  event.preventDefault();if(!allowed||busy)return;collect();status.textContent="";
  const settingsById=new Map();
  try{for(const id of ids){if(!catalog[id])throw Error("A selected product no longer exists. Close and reselect.");
    const d=drafts.get(id);if(mode.value==="yes"&&!d[platform.value+"Url"])continue;const value=mode.value==="yes"?{...d,enabled:true,platform:platform.value}:{...purchaseSettings(extras[id]),enabled:false};
    try{const setting=validatePurchaseSettings(value);const fsn=resolveListing(catalog[id],extras[id],LISTING_RECORDS).record?.fsn,pid=listingPID(setting[setting.platform+"Url"]);if(setting.enabled&&fsn&&pid&&pid!==fsn)throw Error("Link PID does not match this product’s FSN.");settingsById.set(id,setting)}catch(error){throw Error((catalog[id].sku||catalog[id].name)+": "+error.message)}
  }}catch(error){status.textContent=error.message;return}
  if(!settingsById.size){status.textContent="No matching product links. Run automatic lookup first.";return}if(!confirm("Apply to "+settingsById.size+" products? "+(ids.length-settingsById.size)+" unmatched will remain unchanged."))return;
  const token=epoch;busy=true;saveButton.disabled=true;
  try{const changes={};for(const [id,value] of settingsById)changes["productExtras/"+id+"/marketplacePurchase"]=value;
    await update(ref(db),changes);if(!allowed||token!==epoch)return;
    for(const [id,value] of settingsById)extras[id]={...obj(extras[id]),marketplacePurchase:value};
    await log("Bulk purchase destination",settingsById.size+" products");dialog.close();notify("Purchase destination updated for "+settingsById.size+" products. "+(ids.length-settingsById.size)+" unchanged.");
  }catch(error){status.textContent=error.message||"Save failed. Check database rules."}
  finally{busy=false;saveButton.disabled=false;if(!dialog.open&&allowed&&token===epoch&&active==="inventory")render()}
 };
 dialog.addEventListener("cancel",e=>{if(busy)e.preventDefault()});dialog.addEventListener("close",()=>dialog.remove(),{once:true});dialog.append(form);document.body.append(dialog);drawLinks();dialog.showModal();
}
function inventory(root){const b=panel("Product inventory"),search=el("input");search.placeholder="Search name or SKU";search.value=inventorySearch;const categorySelect=el("select");categorySelect.setAttribute("aria-label","Filter inventory by category");categorySelect.append(new Option("All categories",""),...categoryRows().map(x=>new Option(x.name,x.name)));if(![...categorySelect.options].some(x=>x.value===inventoryCategory))inventoryCategory="";categorySelect.value=inventoryCategory;const [trendingLabel,trendingOnly]=check("Trending only",inventoryTrending);let deleteSelectedButton,autoImagesButton,purchaseButton,searchTimer;const checked=inventorySelected;for(const id of checked)if(!catalog[id])checked.delete(id);const [sc,t]=table(["Select","Image","Product","Category","SKU","Selling","Cost","Stock","Visibility","Trending","Purchase destination","Actions"]);const list=el("div",undefined,"actions"),pageStatus=el("span","","small");const previous=btn("Previous",()=>{inventoryPage--;draw()},"ghost"),next=btn("Next",()=>{inventoryPage++;draw()},"secondary");list.append(previous,pageStatus,next);
function filtered(){return entries(catalog).filter(([id,p])=>matchesInventory(p,categorySelect.value,search.value)&&(!trendingOnly.checked||extras[id]?.trending===true))}
function draw(){while(t.rows.length>1)t.deleteRow(1);const rows=filtered();const pages=Math.max(1,Math.ceil(rows.length/INVENTORY_SIZE));inventoryPage=Math.min(Math.max(0,inventoryPage),pages-1);const start=inventoryPage*INVENTORY_SIZE;pageStatus.textContent=rows.length?(start+1)+"–"+Math.min(start+INVENTORY_SIZE,rows.length)+" of "+rows.length+" products · "+checked.size+" selected":catalogReady?"No matching products":"Loading inventory…";previous.disabled=inventoryPage===0;next.disabled=inventoryPage>=pages-1;rows.slice(start,start+INVENTORY_SIZE).forEach(([id,p])=>{const cb=el("input");cb.type="checkbox";cb.checked=checked.has(id);cb.onchange=()=>{if(cb.checked)checked.add(id);else checked.delete(id);updateDeleteSelection()};const a=el("div",undefined,"actions");a.append(btn("Edit",()=>{if(busy)return;go("product");editing=id;editingImages=photos(p);$("page-title").textContent="Edit Product";render()},"secondary"),btn("Duplicate",()=>{if(busy)return;go("product");editing=null;editingImages=photos(p);product($("page"),p,extras[id],costs[id])},"ghost"),btn("Barcode",()=>barcode(p,id),"ghost"),btn("Delete",()=>deleteProduct(id),"danger"));tr(t,[cb,inventoryPhoto(photos(p)[0],p.name),p.name,p.cat||"—",p.sku||"—",money(p.price),money(costs[id]),p.stock??"Untracked",extras[id]?.hidden?"Hidden":"Visible",extras[id]?.trending===true?"Trending":"—",marketplaceDestination(extras[id])?.name||"Website",a])});updateDeleteSelection()}function updateDeleteSelection(){pageStatus.textContent=pageStatus.textContent.replace(/ · \d+ selected$/,"")+" · "+checked.size+" selected";if(deleteSelectedButton){deleteSelectedButton.textContent="Delete selected ("+checked.size+")";deleteSelectedButton.disabled=!checked.size||busy}if(purchaseButton){purchaseButton.textContent="Purchase destination ("+checked.size+")";purchaseButton.disabled=!checked.size||busy}if(autoImagesButton){const eligible=[...checked].filter(id=>catalog[id]&&photos(catalog[id]).length===1).length;autoImagesButton.textContent="Auto-find photos ("+eligible+")";autoImagesButton.disabled=!eligible||busy}}search.oninput=()=>{inventorySearch=search.value;inventoryPage=0;checked.clear();clearTimeout(searchTimer);searchTimer=setTimeout(()=>{if(search.isConnected)draw()},120)};categorySelect.onchange=()=>{inventoryCategory=categorySelect.value;inventoryPage=0;checked.clear();draw()};trendingOnly.onchange=()=>{inventoryTrending=trendingOnly.checked;inventoryPage=0;checked.clear();draw()};const tools=el("div",undefined,"actions");const autoProgress=el("p",autoGallerySummary,"small");autoProgress.setAttribute("role","status");autoImagesButton=btn("Auto-find photos (0)",()=>autoFindSelected([...checked],autoProgress),"secondary");purchaseButton=btn("Purchase destination (0)",()=>openBulkPurchase([...checked]),"btn");deleteSelectedButton=btn("Delete selected (0)",()=>deleteProducts([...checked]),"danger");tools.append(purchaseButton,btn("Clear selection",()=>{checked.clear();draw()},"ghost"),btn("Select all",()=>{entries(catalog).forEach(([id,p])=>{if(matchesInventory(p,categorySelect.value,search.value)&&(!trendingOnly.checked||extras[id]?.trending===true))checked.add(id)});draw()},"ghost"),btn("Bulk price",async()=>{if(busy)return;if(!checked.size)return notify("Select products");const v=prompt("New selling price in ₹");if(v===null||v.trim()===""||!Number.isFinite(Number(v))||Number(v)<0)return;const u={};checked.forEach(id=>u["catalog/"+id+"/price"]=Number(v));try{await update(ref(db),u);await log("Bulk price update",String(checked.size));notify("Prices updated")}catch{notify("Update failed")}},"secondary"),btn("Hide selected",()=>bulkVisibility(true),"ghost"),btn("Show selected",()=>bulkVisibility(false),"ghost"),btn("Mark trending",()=>setTrending([...checked],true),"secondary"),btn("Remove trending",()=>setTrending([...checked],false),"ghost"),autoImagesButton,btn("Auto-find all single-photo products",()=>autoFindSelected(entries(catalog).filter(([id,p])=>photos(p).length===1).map(([id])=>id),autoProgress),"secondary"),deleteSelectedButton,btn("Export CSV",()=>download("products.csv",["name,cat,subCat,sku,desc,price,mrp,stock,cost,video,image",...entries(catalog).map(([id,p])=>[p.name,p.cat,p.subCat,p.sku,p.desc,p.price,p.mrp,p.stock,costs[id],p.video,photos(p)[0]?.startsWith("https:")?photos(p)[0]:""].map(csvCell).join(","))].join("\n"),"text/csv"),"secondary"));async function bulkVisibility(value){if(busy)return;if(!checked.size)return notify("Select products");const u={};checked.forEach(id=>u["productExtras/"+id+"/hidden"]=value);try{await update(ref(db),u);notify("Visibility updated");await log("Bulk visibility",String(checked.size))}catch{notify("Update failed")}}const filters=el("div",undefined,"actions");filters.append(search,categorySelect,trendingLabel);b.append(filters,tools,autoProgress);if(autoGalleryErrors.length){const detail=el("details");detail.append(el("summary","Search results and errors"),...autoGalleryErrors.map(e=>el("p",e,"small")));b.append(detail)}b.append(sc,list);root.append(b);draw();const imp=panel("Bulk import from Excel / CSV"),f=el("input");f.type="file";f.accept=".csv,text/csv";imp.append(el("p","Export your Excel sheet as CSV. Required column headers: name, price. Optional: cat, subCat, sku, desc, mrp, stock, cost, video, image (HTTPS URL). Imports create new products.","small"),btn("Download CSV template",()=>download("product-template.csv","name,cat,subCat,sku,desc,price,mrp,stock,cost,video,image\n","text/csv"),"ghost"),f,btn("Import CSV",async()=>{if(!f.files[0])return notify("Choose a CSV file");try{const rows=parseCSV(await f.files[0].text());const headers=rows.shift().map(s=>s.trim());if(!headers.includes("name")||!headers.includes("price"))throw Error("CSV must have name and price headers.");if(rows.length>200)throw Error("Import up to 200 rows at a time.");const u={};for(const [i,row] of rows.entries()){if(!row.some(Boolean))continue;const x=Object.fromEntries(headers.map((h,i)=>[h,row[i]||""]));if(!x.name.trim()||x.price.trim()===""||!Number.isFinite(Number(x.price))||Number(x.price)<0)throw Error("Invalid name or price in row "+(i+2));const id=push(ref(db,"catalog")).key,p={name:x.name.trim(),price:Number(x.price),cat:x.cat||"",subCat:x.subCat||"",sku:x.sku||"",desc:x.desc||"",video:x.video||"",createdAt:Date.now(),updatedAt:Date.now(),images:safeImage(x.image)?[x.image]:[]};for(const k of ["mrp","stock"])if(x[k]!==undefined&&x[k]!==""){if(!Number.isFinite(Number(x[k]))||Number(x[k])<0||(k==="stock"&&!Number.isInteger(Number(x[k]))))throw Error("Invalid "+k+" row "+(i+2));p[k]=Number(x[k])}u["catalog/"+id]=p;if(x.cost!==undefined&&x.cost!==""){if(!Number.isFinite(Number(x.cost))||Number(x.cost)<0)throw Error("Invalid cost row "+(i+2));u["productCosts/"+id]=Number(x.cost)}}if(!Object.keys(u).length)return notify("No product rows.");if(!confirm("Import new products?"))return;await update(ref(db),u);await log("CSV import",String(rows.length));notify("Import complete.")}catch(e){notify(e.message)}}));root.append(imp)}
function parseCSV(text){const rows=[];let row=[],v="",quoted=false;for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){v+='"';i++}else quoted=!quoted}else if(!quoted&&c===","){row.push(v);v=""}else if(!quoted&&(c==="\n"||c==="\r")){if(c==="\r"&&text[i+1]==="\n")i++;row.push(v);rows.push(row);row=[];v=""}else v+=c}if(quoted)throw Error("Unclosed quoted CSV field");if(v||row.length){row.push(v);rows.push(row)}return rows}
function barcode(p,id){const code=p.sku||id,w=window.open("","_blank","width=500,height=400");if(!w)return notify("Allow pop-ups");w.document.title="Product barcode";const h=w.document.createElement("h2");h.textContent=p.name;const svg=w.document.createElementNS("http://www.w3.org/2000/svg","svg");w.document.body.append(h,svg);if(window.JsBarcode)try{window.JsBarcode(svg,code,{format:"CODE128",height:70,displayValue:true})}catch{svg.remove();w.document.body.append(w.document.createTextNode(code))}else w.document.body.append(w.document.createTextNode("SKU: "+code+" (barcode library unavailable)"));const b=w.document.createElement("button");b.textContent="Print";b.onclick=()=>w.print();w.document.body.append(b)}
async function compress(file){if(!file.type.startsWith("image/")||file.size>12*1024*1024)throw Error("Choose an image smaller than 12 MiB.");const url=URL.createObjectURL(file);try{const i=new Image();i.src=url;await i.decode();const scale=Math.min(1,1000/Math.max(i.width,i.height)),c=document.createElement("canvas");c.width=Math.round(i.width*scale);c.height=Math.round(i.height*scale);const ctx=c.getContext("2d");ctx.fillStyle="white";ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(i,0,0,c.width,c.height);let result=c.toDataURL("image/jpeg",.83);if(result.length>400000)result=c.toDataURL("image/jpeg",.62);if(result.length>600000)throw Error("Image is too large after compression.");return result}finally{URL.revokeObjectURL(url)}}
function galleryWidget(target,images,onChange){let localSortable;const draw=()=>{if(localSortable){localSortable.destroy();localSortable=null}target.replaceChildren();images.forEach((src,i)=>{const card=el("div",undefined,"gallery-card");card.dataset.index=i;card.append(pic(thumbnailURL(src),"Image "+(i+1)),el("span",i===0?"1 · Cover":String(i+1),"small"));const controls=el("div",undefined,"actions");controls.append(btn("←",()=>move(i,i-1),"ghost"),btn("→",()=>move(i,i+1),"ghost"),btn("×",()=>{images.splice(i,1);onChange();draw()},"secondary"));card.append(controls);card.draggable=true;card.ondragstart=e=>{e.dataTransfer.setData("text/plain",String(i));card.classList.add("dragging")};card.ondragend=()=>card.classList.remove("dragging");card.ondragover=e=>{e.preventDefault();card.classList.add("over")};card.ondragleave=()=>card.classList.remove("over");card.ondrop=e=>{e.preventDefault();card.classList.remove("over");const from=Number(e.dataTransfer.getData("text/plain"));if(Number.isInteger(from))move(from,i)};target.append(card)});if(window.Sortable){localSortable=new window.Sortable(target,{animation:180,draggable:".gallery-card",filter:"button",preventOnFilter:false,onEnd:e=>{if(e.oldIndex!==e.newIndex){const item=images.splice(e.oldIndex,1)[0];images.splice(e.newIndex,0,item);onChange();queueMicrotask(draw)}}});sortable=localSortable}};function move(a,b){if(a<0||b<0||a>=images.length||b>=images.length||a===b)return;images.splice(b,0,images.splice(a,1)[0]);onChange();draw()}draw();return draw}
function shareGallery(root){
 const b=panel("Import all photos from a shared Flipkart product");
 const [linkWrap,link]=field("Shared product link or share message",sharedLink,"textarea");
 link.rows=3;link.placeholder="Paste the Flipkart share link (short links also supported).";
 const [consentWrap,consent]=check("I own or have permission to use all photos on this listing. Replace the matching product gallery with the complete source gallery in its original order.");
 const status=el("p","","notice"),preview=el("div",undefined,"gallery");status.setAttribute("role","status");
 function clearShare(){sharedLink="";const u=new URL(location.href);["share_title","share_text","share_url"].forEach(k=>u.searchParams.delete(k));history.replaceState(null,"",u.href)}
 const importButton=btn("Import ALL listing photos",async()=>{
  if(busy||!allowed)return;
  if(!consent.checked)return notify("Confirm permission to use every photo and replace the gallery.");
  if(!link.value.trim())return notify("Share or paste a Flipkart product link first.");
  busy=true;importButton.disabled=true;const token=epoch;status.textContent="Opening shared listing and checking its full gallery…";preview.replaceChildren();
  try{
   const result=await importSharedGallery(link.value,auth.currentUser);
   if(!allowed||token!==epoch||active!=="shareGallery"||!b.isConnected)return;
   result.images.forEach((src,i)=>{const card=el("div",undefined,"gallery-card");card.append(pic(src,"Listing image "+(i+1)),el("span",(i+1)+(i===0?" · Cover":""),"small"));preview.append(card)});
   const [c,e]=await Promise.all([get(ref(db,"catalog")),get(ref(db,"productExtras"))]);
   const productMap=obj(c.val()),extraMap=obj(e.val());
   const key="flipkart:"+result.fsn;
   const matches=entries(productMap).filter(([id,p])=>extraMap[id]?.marketplaceKey===key||String(p.sku||"").trim().toUpperCase()===result.fsn||String(p.sku||"").trim().toUpperCase()===String(result.sku||result.fsn).trim().toUpperCase());
   if(!allowed||token!==epoch||active!=="shareGallery"||!b.isConnected)return;
   if(matches.length>1)throw Error("More than one inventory product matches "+result.fsn+". No gallery replaced.");
   if(matches.length===1){
    const [id,p]=matches[0],old=photos(p);
    const transaction=await runTransaction(ref(db,"catalog/"+id),latest=>{
     if(!allowed||token!==epoch||!latest||latest.sku!==p.sku||JSON.stringify(photos(latest))!==JSON.stringify(old))return;
     const next={...latest,images:result.images.slice(),updatedAt:Date.now()};delete next.image;return next;
    },{applyLocally:false});
    if(!transaction.committed)throw Error("Product changed while importing. No gallery was overwritten; retry.");
    if(!allowed||token!==epoch)return;
    catalog[id]=transaction.snapshot.val();
    await log("Import complete shared gallery",result.fsn+" · "+result.count+" photos");
    clearShare();
    status.textContent="Success: all "+result.count+" of "+result.count+" listing photos saved to "+p.name+" in their original order. Other product fields unchanged.";
    notify("Saved all "+result.count+" listing photos.");
   }else{
    status.textContent="Found all "+result.count+" listing photos. This product is not yet in inventory. Review its new hidden draft.";
    const info={platform:"flipkart",id:result.fsn,key,url:result.source,title:result.name};
    const draft={name:result.name||"",sku:result.sku||result.fsn,stock:0};
    clearShare();go("product");editingImages=result.images.slice();$("page-title").textContent="Review New Shared Product";product($("page"),draft,{hidden:true},null,info);
    notify("All "+result.count+" photos loaded into draft. Enter price and Save Product.");
   }
  }catch(err){status.textContent=err.message||"Could not import the complete gallery. No partial gallery was saved.";notify(status.textContent)}
  finally{busy=false;importButton.disabled=false}
 },"btn");
 b.append(el("p","Share your own listing to Anandi Traders using the installed web app, or paste the shared URL below. No image-by-image selection. All gallery photos exposed by the exact listing must load before saving.","small"),linkWrap,consentWrap,importButton,status,preview);
 root.append(b);
}
function marketplace(root){
 const b=panel("Import from Amazon or Flipkart");
 b.append(btn("Import complete Flipkart shared gallery",()=>go("shareGallery"),"secondary"));
 b.append(el("p","Paste a marketplace product link to find its product ID and load matching details from your own authorized catalog. No live marketplace scraping.","small"));
 const source=panel("Your product catalog"),key="anandi-import-catalog-"+user.uid;
 let records=new Map();
 try{const stored=JSON.parse(localStorage.getItem(key)||"[]");for(const r of stored){const v=normalizeRecord(r);records.set(v.platform+":"+v.id,v)}}catch{}
 const count=el("p","","small"),upload=el("input");upload.type="file";upload.accept=".csv,.json";
 const consent=check("I own these product descriptions/images or have permission to reuse them.");
 const message=el("p","","notice");
 function refresh(){count.textContent=records.size+" saved product records on this browser · sample available"}
 function save(){try{localStorage.setItem(key,JSON.stringify([...records.values()]))}catch{message.textContent="Catalog loaded for this visit only (browser storage full or unavailable)."}refresh()}
 source.append(el("p","Upload your own seller catalog once (CSV or JSON). Matching links will auto-fill name, category, description, prices and all authorized image URLs in their original order where supplied. Stock is never copied from another marketplace.","small"),consent[0],upload,count,message);
 upload.onchange=async()=>{const file=upload.files[0];if(!file)return;try{if(!consent[1].checked)throw Error("Confirm that you have permission to use these product details.");if(file.size>5*1024*1024)throw Error("Choose a catalog under 5 MB.");const result=parseCatalog(await file.text(),file.name);if(!allowed||!root.isConnected||active!=="marketplace")return;for(const r of result.records)records.set(r.platform+":"+r.id,r);message.textContent=result.records.length+" loaded. "+(result.errors.length?result.errors.length+" skipped: "+result.errors.slice(0,3).join("; "):"Ready to import.");save()}catch(e){message.textContent=e.message}finally{upload.value=""}};
 source.append(btn("Download CSV template",()=>download("marketplace-catalog-template.csv","platform,id,name,cat,subCat,sku,desc,price,mrp,images\nflipkart,ERGGNCWWEMEKJPKE,36-Pair Stud Earrings in Heart-Shaped Box,Jewellery,Stud Earrings,,Assorted stud earrings,,,assets/heart-earrings.webp\n","text/csv"),"secondary"),btn("Clear saved catalog",()=>{if(confirm("Remove the saved import records from this browser? Existing store products are unchanged.")){records.clear();message.textContent="Catalog cleared.";save()}},"ghost"));refresh();
 const bulk=panel("Bulk import products"),bulkState=el("p","","notice"),bulkProgress=el("p","","small");
 const bulkConsent=check("I have permission to reuse the supplied catalog content and understand products will be hidden drafts.");
 function bulkSummary(){
   const rows=[...records.values()];
   const matches=rows.filter(r=>r.images?.length).length;
   bulkState.textContent=rows.length+" catalog products • "+matches+" with supplied images • "+(rows.length-matches)+" missing images";
 }
 const oldRefresh=refresh;refresh=()=>{oldRefresh();bulkSummary()};
 bulkSummary();
 bulk.append(el("p","Create new hidden drafts in your store. Existing SKUs and marketplace IDs are skipped. Stock starts at zero; review prices and images before publishing.","small"),bulkState,bulkConsent[0]);
 const bulkButton=btn("Import All as Hidden Drafts",async()=>{
   if(!allowed||busy)return;
   if(!bulkConsent[1].checked)return notify("Confirm your permission and draft status.");
   if(!records.size)return notify("Upload a product catalog first.");
   if(!confirm("Create hidden drafts for up to "+records.size+" catalog records? Existing products will not be changed."))return;
   busy=true;bulkButton.disabled=true;
   const actor=auth.currentUser?.uid;
   let created=0,skipped=0,failed=0;
   try{
     // Refresh both paths immediately to avoid using stale inventory state.
     const [c,e]=await Promise.all([get(ref(db,"catalog")),get(ref(db,"productExtras"))]);
     const existing=obj(c.val()),extra=obj(e.val()),seen=new Set();
     const skus=new Set();
     for(const [id,p] of Object.entries(existing)){
       if(extra[id]?.marketplaceKey)seen.add(extra[id].marketplaceKey);
       if(p.sku)skus.add(String(p.sku).trim().toUpperCase());
     }
     for(const r of records.values()){
       if(!allowed||auth.currentUser?.uid!==actor)break;
       const mk=r.platform+":"+r.id,sku=r.sku||r.id,sk=String(sku).trim().toUpperCase();
       if(seen.has(mk)||skus.has(sk)||skus.has(r.id)||!Number.isFinite(r.price)){skipped++;continue}
       const images=(r.images||[]).filter(safeImage);
       if(images.join("").length>12*1024*1024){failed++;continue}
       const id=push(ref(db,"catalog")).key,now=Date.now();
       const data={name:r.name,price:r.price,cat:r.cat||"",subCat:r.subCat||"",sku,desc:r.desc||"",video:"",images,stock:0,createdAt:now,updatedAt:now};
       if(Number.isFinite(r.mrp))data.mrp=r.mrp;
       const ex={hidden:true,bestSeller:false,trending:false,deal:false,dealUntil:0,marketplaceKey:mk};
       try{
         await update(ref(db),{["catalog/"+id]:data,["productExtras/"+id]:ex});
         seen.add(mk);skus.add(sk);created++;
       }catch(err){failed++;if(failed>=3){bulkProgress.textContent="Stopped after repeated save errors. Check Firebase permissions.";break}}
       bulkProgress.textContent=created+" created • "+skipped+" skipped • "+failed+" failed";
     }
     await log("Bulk marketplace drafts",String(created));
     bulkProgress.textContent=created+" created • "+skipped+" skipped • "+failed+" failed. Review Inventory before publishing.";
   }catch(err){bulkProgress.textContent="Import stopped: "+(err.message||"database access failed")}
   finally{busy=false;bulkButton.disabled=false}
 });
 bulk.append(bulkButton,bulkProgress);
 const form=el("form"),[w,input]=field("Product link","","url",true),status=el("p","","notice"),preview=el("div");
 input.placeholder="https://www.flipkart.com/... or https://www.amazon.in/dp/...";
 form.append(w,btn("Use earrings example",()=>{input.value="https://www.flipkart.com/anandi-jewels-stud-combo-36-pair-heart-shape-box-alloy-earring/p/itmeee5660f5a06b?pid=ERGGNCWWEMEKJPKE";preview.replaceChildren();status.textContent=""},"ghost"));
 const button=el("button","Import Product","btn");button.type="submit";form.append(button,status,preview);
 input.oninput=()=>{status.textContent="";preview.replaceChildren()};
 form.onsubmit=e=>{e.preventDefault();if(!allowed||busy)return;preview.replaceChildren();try{
 const info=parseMarketplaceLink(input.value),duplicate=entries(catalog).find(([id,p])=>extras[id]?.marketplaceKey===info.key||String(p.sku||"").toUpperCase()===info.id);
 if(duplicate){status.textContent="This marketplace ID already exists in your store.";preview.append(btn("Edit existing product",()=>{go("product");editing=duplicate[0];editingImages=photos(duplicate[1]);$("page-title").textContent="Edit Product";render()},"secondary"));return}
 const sample=info.platform===exampleRecord.platform&&info.id===exampleRecord.id;
 const r=records.get(info.key)||(sample?exampleRecord:null);
 const draft={name:r?.name||info.title||"",cat:r?.cat||"",subCat:r?.subCat||"",sku:r?.sku||info.id,desc:r?.desc||"",price:r?.price,mrp:r?.mrp,stock:0};
 status.textContent=(info.platform==="flipkart"?"Flipkart":"Amazon")+" • "+info.id+" — "+(r?"Catalog match found.":"No matching catalog record. Only product ID and any URL title are available; upload your data or fill the missing fields.");
 const summary=panel();summary.append(el("h3",draft.name||"Untitled product"),el("p",draft.cat||"Category not supplied","small"),el("p",draft.price===undefined?"Price not supplied":"Catalog price: "+money(draft.price)),el("p",draft.desc||"No description supplied."));
 const orderedImages=[...(r?.images||[])];
 const imageBox=el("div",undefined,"gallery"),imageCount=el("p","","small");
 function renderImages(){
  imageCount.textContent=orderedImages.length+" images · original URL order · image 1 is cover";
  imageBox.replaceChildren();
  orderedImages.forEach((image,index)=>{const card=el("div",undefined,"gallery-card"),im=pic(image,draft.name+" — image "+(index+1));card.append(im,el("span",index===0?"1 · Cover":String(index+1),"small"));im.onerror=()=>{card.append(el("span","Image unavailable","small"))};imageBox.append(card)});
 }
 const [urlWrap,urlArea]=field("Ordered image URLs (one URL per line)",orderedImages.join("\n"),"textarea");
 urlArea.rows=5;urlArea.placeholder="Paste your authorized original image URLs in marketplace gallery order";
 const imageConsent=check("I have permission to use these supplied image URLs.");
 const imageMsg=el("p","","notice");
 function applyImages(){
  if(!imageConsent[1].checked)throw Error("Confirm permission to use the supplied images.");
  const urls=[...new Set(parseImageURLs(urlArea.value))];if(urls.join("").length>12*1024*1024)throw Error("Gallery size exceeds the existing database limit.");
  orderedImages.splice(0,orderedImages.length,...urls);urlArea.value=urls.join("\n");imageMsg.textContent="Image order updated.";renderImages();
 }
 summary.append(el("h3","Product gallery"),imageCount,imageBox,urlWrap,imageConsent[0],imageMsg,btn("Apply image URLs in order",()=>{try{applyImages()}catch(e){imageMsg.textContent=e.message}},"secondary"),btn("Review & Edit Draft",()=>{
  if(!allowed)return;
  if(urlArea.value.trim()!==orderedImages.join("\n").trim()){try{applyImages()}catch(e){imageMsg.textContent=e.message;return}}
  go("product");editingImages=[...orderedImages];$("page-title").textContent="Review Imported Product";product($("page"),draft,{hidden:true},null,info)
 }));renderImages();preview.append(summary);
 }catch(e){status.textContent=e.message}};
 b.append(form);root.append(b,source,bulk);
}
function product(root,copy=null,copyExtra=null,copyCost=null,importInfo=null){root.replaceChildren();const p=copy||catalog[editing]||{},ex=copyExtra||extras[editing]||{},f=el("form"),b=panel(editing?"Edit product":"Add product"),fields={};const [nameWrap,name]=field("Product name",p.name,"text",true);f.append(nameWrap);if(importInfo){const status=el("p","Imported draft • verify all details, enter your own selling price and stock, then uncheck Hide from store when ready.","notice");f.append(status)}const row=el("div",undefined,"form-grid");for(const [k,label,type,v,req] of [["cat","Category","text",p.cat,false],["subCat","Subcategory","text",p.subCat,false],["sku","SKU","text",importInfo?p.sku:copy?"":p.sku,false],["price","Selling price ₹","number",p.price,true],["mrp","MRP ₹","number",p.mrp,false],["stock","Stock quantity","number",p.stock,false],["cost","Cost price ₹","number",copyCost??costs[editing],false],["video","YouTube URL","url",p.video,false]]){const [w,e]=field(label,v,type,req);if(type==="number"){e.min=0;e.step=k==="stock"?"1":"0.01"}if(k==="cat"){const dl=el("datalist");dl.id="cat-list";categoryRows().forEach(x=>dl.append(new Option(x.name,x.name)));e.setAttribute("list","cat-list");w.append(dl)}fields[k]=e;row.append(w)}f.append(row,btn("Generate SKU",()=>fields.sku.value="AT-"+Date.now().toString(36).toUpperCase(),"ghost"));const [dw,desc]=field("Description",p.desc,"textarea"),[vw,v]=field("Variants (one per line, same price and shared stock)",Object.values(obj(ex.variants)).join("\n"),"textarea");f.append(dw,vw);const purchase=purchaseFields(copy&&!editing?{}:ex,importInfo?.url||"",copy&&!editing?{}:p);f.append(purchase.box);const flags={};["hidden","bestSeller","trending","deal"].forEach(k=>{const [w,e]=check(({hidden:"Hide from store",bestSeller:"Best Seller",trending:"Trending",deal:"Deal of the Day"})[k],ex[k]);flags[k]=e;f.append(w)});const [ew,expiry]=field("Deal end date (optional)",ex.dealUntil?new Date(ex.dealUntil).toISOString().slice(0,10):"","date");f.append(ew);const input=el("input");input.type="file";input.accept="image/*";input.multiple=true;const dz=el("div",undefined,"dropzone");dz.append(el("p","Drop images here or choose files"),input);const g=el("div",undefined,"gallery"),count=el("p","","small"),redraw=galleryWidget(g,editingImages,()=>count.textContent=editingImages.length+" images · first image is cover");count.textContent=editingImages.length+" images · drag to reorder";async function addFiles(files){
 if(busy)return;const target=editingImages,startedEmpty=target.length===0;busy=true;
 try{for(const file of files){const src=await compress(file);if(!f.isConnected||target!==editingImages)return;if(target.join("").length+src.length>12*1024*1024)throw Error("Gallery size limit reached.");target.push(src)}redraw();count.textContent=target.length+" images · first image is cover"}
 catch(e){notify(e.message);redraw()}
 finally{busy=false;input.value=""}
 if(startedEmpty&&target.length===1&&target===editingImages&&f.isConnected&&autoPermission.checked)await runAutoSearch();
};input.onchange=()=>addFiles(input.files);dz.ondragover=e=>e.preventDefault();dz.ondrop=e=>{e.preventDefault();addFiles(e.dataTransfer.files)};const [urlWrap,urlField]=field("Add original image URLs (one per line)","","textarea");urlField.rows=3;
 const searchPanel=el("div",undefined,"panel");
 const searchStatus=el("p","","small");searchStatus.setAttribute("role","status");
 function searchLinks(){return listingSearches({name:name.value,sku:fields.sku.value,key:importInfo?.key||ex.marketplaceKey,listing:importInfo?.url||ex.marketplaceUrl})}
 function openPublic(url){if(!url)return notify("Enter the product name or SKU first.");window.open(url,"_blank","noopener,noreferrer")}
 const searchActions=el("div",undefined,"actions");
 searchActions.append(
 btn("Search Google Images",()=>openPublic(searchLinks().images),"secondary"),
 btn("Find Flipkart listing",()=>openPublic(searchLinks().original&&searchLinks().original.includes("flipkart.com/")?searchLinks().original:searchLinks().flipkart),"ghost"),
 btn("Find Amazon listing",()=>openPublic(searchLinks().original&&/amazon\.(?:in|com)\//i.test(searchLinks().original)?searchLinks().original:searchLinks().amazon),"ghost")
 );
 const lensActions=el("div",undefined,"actions");
 lensActions.append(btn("Open Google Lens / image search",()=>{
  if(!editingImages.length)return notify("Upload one product photo first.");
  openPublic(GOOGLE_LENS_HOME);
  searchStatus.textContent="Use Google's camera icon and upload the cover, or paste the cover URL. In Chrome, you can also right-click your cover preview and choose Search with Google Lens.";
 },"secondary"),btn("Download cover for Lens",()=>{
  if(!editingImages.length)return notify("Upload a cover photo first.");
  const file=downloadableCover(editingImages[0],fields.sku.value);
  if(file){const a=el("a");a.href=file.href;a.download=file.filename;a.click();searchStatus.textContent="Cover downloaded. Open Google Lens and upload it."}
  else if(/^https:\/\//i.test(editingImages[0])){openPublic(editingImages[0]);searchStatus.textContent="Cover opened. Right-click to copy its image address or save it."}
  else{openPublic(new URL(editingImages[0],location.href).href);searchStatus.textContent="Cover opened. Save the photo or search it with Lens."}
 },"ghost"),btn("Copy cover image URL",async()=>{
  const src=editingImages[0];
  if(!src||!/^https:\/\//i.test(src))return notify("This cover is stored locally. Download it instead.");
  try{await navigator.clipboard.writeText(src);searchStatus.textContent="Cover URL copied. Paste it into Google Lens."}catch{searchStatus.textContent="Copy unavailable. Open the cover and right-click to copy its address."}
 },"ghost"));
 const [listingWrap,listingInput]=field("Your own Flipkart listing URL (optional for the existing 215 products)",importInfo?.url||ex.marketplaceUrl||"","url");
 const permissionKey="anandi-auto-photo-search-"+auth.currentUser?.uid;
 let enabled=false;try{enabled=sessionStorage.getItem(permissionKey)==="true"}catch{}
 const [autoPermissionWrap,autoPermission]=check("Automatically find more photos after uploading one cover",enabled);
 autoPermission.onchange=()=>{
  if(autoPermission.checked&&!confirm("Enable reverse-image search for this admin session? Each new single-photo upload sends the cover to Google Vision and consumes one API request. Confirm you own the listing photos or have permission to reuse them.")){autoPermission.checked=false}
  try{sessionStorage.setItem(permissionKey,String(autoPermission.checked))}catch{}
  if(autoPermission.checked&&editingImages.length===1)runAutoSearch();
 };
 let automaticSource=null;
 async function runAutoSearch(force=false){
  if(busy||!allowed)return;
  if(!autoPermission.checked)return notify("Confirm permission to use the listing photos and search your cover.");
  if(editingImages.length!==1)return notify("Automatic search requires exactly one cover image.");
  const target=editingImages,cover=target[0],token=epoch;
  if(!force&&automaticSource===cover)return;automaticSource=cover;busy=true;autoButton.disabled=true;
  searchStatus.textContent="Searching matching listing and verifying gallery…";
  try{
   const result=await autoFindProductPhotos({cover,sku:fields.sku.value,marketplaceKey:importInfo?.key||ex.marketplaceKey,listingURL:listingInput.value,existing:target,user:auth.currentUser});
   if(!allowed||token!==epoch||!f.isConnected||target!==editingImages||target[0]!==cover)return;
   const newImages=result.images.filter(x=>!target.includes(x));
   if(target.join("").length+newImages.join("").length>12*1024*1024)throw Error("Gallery limit reached.");
   target.push(...newImages);redraw();count.textContent=target.length+" images · first image is cover";
   searchStatus.textContent=newImages.length+" matching listing photos added. Review and Save Product. Source FSN: "+result.fsn;
  }catch(e){searchStatus.textContent=e.message||"No verified photos found.";notify(searchStatus.textContent)}
  finally{busy=false;autoButton.disabled=false}
 }
 const autoButton=btn("Find more photos for existing cover",()=>runAutoSearch(true),"secondary");
 searchPanel.append(el("h3","Find more real product photos"),el("p","Search by your cover photo or by product name / marketplace ID. Use only photos from your own listings or photos you have permission to reuse.","small"),el("p","Automatic mode needs Google Vision configuration. The source photo stays first; results are added only when an exact approved listing is verified.","small"),autoButton,searchStatus,listingWrap,el("p","Manual search (fallback)","small"),lensActions,searchActions);
 const permission=check("I own these photos or have permission to reuse them, and they show the exact same product.");
 const candidateList=el("div",undefined,"gallery"),candidateStatus=el("p","","small");candidateStatus.setAttribute("role","status");
 let candidates=[],previewRevision=0,previewing=false;
 const addURLs=btn("Add selected photos to gallery",()=>{
  if(busy||previewing)return;
  if(!permission[1].checked)return notify("Confirm image ownership and exact product match.");
  const selected=candidates.filter(x=>x.ok&&x.checkbox.checked).map(x=>x.src).filter(x=>!editingImages.includes(x));
  if(!selected.length)return notify("Preview and select at least one valid photo first.");
  if(editingImages.join("").length+selected.join("").length>12*1024*1024)return notify("Gallery size limit reached.");
  editingImages.push(...selected);redraw();count.textContent=editingImages.length+" images · first image is cover";
  const added=new Set(selected);candidates=candidates.filter(x=>!added.has(x.src));for(const x of [...candidateList.children])if(added.has(x.dataset.src))x.remove();
  candidateStatus.textContent=selected.length+" photos added. Review, drag to reorder and Save Product.";
  urlField.value=candidates.map(x=>x.src).join("\n");
 },"secondary");
 urlField.oninput=()=>{previewRevision++;candidates=[];candidateList.replaceChildren();candidateStatus.textContent="Preview the URLs before adding them.";};
 const preview=btn("Preview found images",async()=>{
  if(previewing||busy)return;
  let urls;try{urls=[...new Set(parseImageURLs(urlField.value))].filter(x=>!editingImages.includes(x));if(!urls.length)throw Error("Paste new direct image URLs first.");if(urls.length>30)throw Error("Preview up to 30 photos at a time.")}catch(e){return notify(e.message)}
  const revision=++previewRevision;previewing=true;preview.disabled=true;candidates=[];candidateList.replaceChildren();candidateStatus.textContent="Checking photo links…";
  try{
   const checks=await Promise.all(urls.map(checkPhotoURL));
   if(revision!==previewRevision||!f.isConnected)return;
   urls.forEach((src,i)=>{
    const ok=checks[i],card=el("div",undefined,"gallery-card"),[label,checkbox]=check(ok?"Select this photo":"Image did not load",ok);
    card.dataset.src=src;checkbox.disabled=!ok;
    const image=pic(src,"Candidate photo "+(i+1));image.referrerPolicy="no-referrer";
    card.append(image,label);candidateList.append(card);candidates.push({src,ok,checkbox});
   });
   candidateStatus.textContent=checks.filter(Boolean).length+" / "+urls.length+" images loaded. Verify the product, variant and colour before adding.";
  }finally{previewing=false;preview.disabled=false}
 },"secondary");
 urlWrap.firstChild.textContent="Paste direct image URLs from your own listing (one per line)";
 f.append(el("h3","Product images"),autoPermissionWrap,dz,searchPanel,urlWrap,preview,candidateStatus,candidateList,permission[0],addURLs,count,g,btn("Remove all images",()=>{if(busy)return;if(confirm("Remove all selected images?")){editingImages.splice(0);redraw();count.textContent="0 images"}},"ghost"));
 submit("Save Product",async()=>{const id=editing||push(ref(db,"catalog")).key,price=Number(fields.price.value);if(!name.value.trim()||fields.price.value===""||!Number.isFinite(price)||price<0)throw Error("Invalid product name or price");if(importInfo&&!flags.hidden.checked&&(fields.stock.value===""||!editingImages.length))throw Error("Enter stock and add at least one product image before publishing.");const purchaseValue=purchase.value(),purchaseFSN=resolveListing({sku:fields.sku.value,name:name.value},ex,LISTING_RECORDS).record?.fsn,purchasePID=listingPID(purchaseValue[purchaseValue.platform+"Url"]);if(purchaseValue.enabled&&purchaseFSN&&purchasePID&&purchaseFSN!==purchasePID)throw Error("Marketplace link PID does not match this product’s FSN.");const hosted=await optimizedUploads([...editingImages]);const data={name:name.value.trim(),price,cat:fields.cat.value.trim(),subCat:fields.subCat.value.trim(),sku:fields.sku.value.trim(),desc:desc.value,video:fields.video.value,images:hosted,createdAt:p.createdAt||Date.now(),updatedAt:Date.now()};for(const k of ["mrp","stock"])if(fields[k].value!=="")data[k]=Number(fields[k].value);const x={variants:v.value.split("\n").map(s=>s.trim()).filter(Boolean).map(s=>s.slice(0,150)).slice(0,50),hidden:flags.hidden.checked,bestSeller:flags.bestSeller.checked,trending:flags.trending.checked,deal:flags.deal.checked,dealUntil:expiry.value?new Date(expiry.value+"T23:59:59").getTime():0};x.marketplacePurchase=purchaseValue;if(importInfo){x.marketplaceKey=importInfo.key;x.marketplaceUrl=importInfo.url}else if(editing){if(ex.marketplaceKey)x.marketplaceKey=ex.marketplaceKey;if(ex.marketplaceUrl)x.marketplaceUrl=ex.marketplaceUrl}const u={["catalog/"+id]:data,["productExtras/"+id]:x,["productCosts/"+id]:fields.cost.value===""?null:Number(fields.cost.value)};await update(ref(db),u);await log(editing?"Edit product":"Add product",id);notify("Product saved.");go("inventory")},f);f.append(btn("Cancel",()=>{if(!busy)go("inventory")},"secondary"));b.append(f);root.append(b)}
function categoryRows(saved=cats,products=catalog,metadata=extras){
 const rows=new Map();
 function entry(name){
  if(!rows.has(name))rows.set(name,{name,savedIds:[],total:0,visible:0,hidden:0,subcategories:new Set()});
  return rows.get(name);
 }
 for(const [id,name] of entries(saved))if(typeof name==="string"&&name.trim())entry(name).savedIds.push(id);
 for(const [id,p] of entries(products)){
  if(typeof p?.cat!=="string"||!p.cat.trim())continue;
  const x=entry(p.cat);x.total++;
  if(metadata[id]?.hidden===true)x.hidden++;
  else if(p.name&&Number.isFinite(Number(p.price))&&Number(p.price)>=0)x.visible++;
  if(typeof p.subCat==="string"&&p.subCat.trim())x.subcategories.add(p.subCat);
 }
 return [...rows.values()];
}
function categories(root){
 const b=panel("Categories"),f=el("form"),[w,n]=field("Category name","","text",true);
 f.append(w);
 submit("Add category",async()=>{
  const name=n.value.trim();
  if(!name)return notify("Enter a category name.");
  if(categoryRows().some(x=>x.name===name&&x.savedIds.length))return notify("Category already saved.");
  const target=push(ref(db,"categories"));await set(target,name);cats[target.key]=name;
  await log("Add category",name);notify("Category added");render();
 },f);
 b.append(f);
 const rows=categoryRows(),summary=el("p",rows.length+" categories • "+rows.reduce((n,x)=>n+x.total,0)+" categorized inventory products","small");
 b.append(summary,el("p","Categories are shown from both saved categories and existing products. Removing a saved category never deletes its products.","small"));
 const [sc,t]=table(["Category","Products","Visible","Hidden","Subcategories","Source","Actions"]);
 for(const x of rows){
  const a=el("div",undefined,"actions");
  a.append(btn("View products",()=>{inventoryCategory=x.name;go("inventory")},"secondary"));
  if(x.savedIds.length)a.append(btn("Remove saved",async()=>{
   if(!allowed||busy)return;
   if(!confirm("Remove the saved category "+x.name+"? Its products will remain. The category will still appear if products use it."))return;
   busy=true;
   try{const changes={};x.savedIds.forEach(id=>changes["categories/"+id]=null);await update(ref(db),changes);x.savedIds.forEach(id=>delete cats[id]);await log("Remove saved category",x.name);notify("Saved category removed. Products unchanged.")}
   catch(e){notify("Category could not be removed: "+(e.message||"Check permissions."))}
   finally{busy=false;if(active==="categories")render()}
  },"ghost"));
  tr(t,[x.name,x.total,x.visible,x.hidden,[...x.subcategories].join(", ")||"—",x.savedIds.length?(x.total?"Saved + products":"Saved"):"From products",a]);
 }
 if(!rows.length)b.append(el("p","No categories yet.","empty"));
 else b.append(sc);
 root.append(b);
}
function computeOrder(o){let sub=0,cost=0,known=true;const items=Object.values(obj(o.items)).map(x=>{const p=catalog[x.id];if(!p||extras[x.id]?.hidden||!Number.isInteger(x.qty)||x.qty<1||x.qty>99)throw Error("Unavailable or invalid order product.");if(Number(p.stock??999999)<Object.values(obj(o.items)).filter(a=>a.id===x.id).reduce((n,a)=>n+a.qty,0))throw Error("Not enough stock for "+p.name);if(x.variant&&!Object.values(obj(extras[x.id]?.variants)).includes(x.variant))throw Error("Product variant is unavailable.");const price=Number(p.price);if(!Number.isFinite(price)||price<0)throw Error("Invalid catalogue price.");sub+=price*x.qty;if(costs[x.id]===undefined)known=false;else cost+=Number(costs[x.id])*x.qty;return {id:x.id,name:p.name,variant:x.variant||"",qty:x.qty,price}});if(!items.length)throw Error("Empty order");const shipping=pinRate(o.pin,storefront);if(shipping===null)throw Error("Invalid PIN code.");const off=discount(o.coupon,sub,storefront.coupons),result={confirmedItems:items,subtotal:sub,discount:off,shipping,total:sub-off+shipping};if(known)result.cost=cost;return result}
function ordersPage(root){const b=panel("Customer order requests & tracking"),list=orderList().sort((a,b)=>b.createdAt-a.createdAt);if(!list.length)b.append(el("p","No online order requests yet.","small"));for(const o of list){const row=panel("Order "+o.id);row.append(el("p",o.customer+" · "+o.phone+" · "+o.pin),el("p",o.address),el("p","Status: "+o.status,"status"));for(const x of Object.values(obj(o.confirmedItems||o.items)))row.append(el("p",(x.name||catalog[x.id]?.name||x.id)+" × "+x.qty+(x.variant?" · "+x.variant:"")));if(o.total!==undefined)row.append(el("strong","Confirmed total: "+money(o.total)));const [tw,tracking]=field("Carrier / tracking information",o.tracking||""),[sw,status]=select("Order status",statuses,o.status);row.append(tw,sw,btn("Save status",async()=>{try{if(status.value==="Requested"&&o.status!=="Requested")throw Error("Cannot move a confirmed order back to Requested.");const u={status:status.value,tracking:tracking.value.trim(),updatedAt:Date.now()};if(o.status==="Requested"&&!["Requested","Cancelled"].includes(status.value)){Object.assign(u,computeOrder(o));if(!confirm("Confirm order totals?\nTotal "+money(u.total)+"\nStock must be adjusted manually in Inventory."))return}await update(ref(db,"customerOrders/"+o.uid+"/"+o.id),u);await log("Order status",o.id+" "+status.value);notify("Order updated.")}catch(e){notify(e.message)}}),btn("Print invoice / order summary",()=>{if(o.total===undefined)return notify("Confirm order first.");printPage("Anandi Traders — Order Summary "+o.id,[o.customer,o.phone,o.address,"PIN "+o.pin,...Object.values(obj(o.confirmedItems)).map(x=>x.name+" "+x.variant+" × "+x.qty+" · "+money(x.price*x.qty)),"Subtotal "+money(o.subtotal),"Discount "+money(o.discount),"Shipping "+money(o.shipping),"Total "+money(o.total),"Status "+o.status,"Not a tax invoice; payment status not recorded."])},"secondary"),btn("Print shipping label",()=>printPage("Shipping label",[settings.name||"Anandi Traders","Order "+o.id,"SHIP TO:",o.customer,o.address,"PIN "+o.pin,"Phone "+o.phone,"FROM:",settings.addr||"Set dispatch address in website settings"]),"ghost"));const req=requests[o.uid]?.[o.id];if(req){row.append(el("p",req.type+" request — "+(req.decision||"Pending"),"status"));for(const decision of ["Approved","Rejected"])row.append(btn(decision,async()=>{if(!confirm(decision+" request?"))return;const u={["orderRequests/"+o.uid+"/"+o.id+"/decision"]:decision};if(decision==="Approved")u["customerOrders/"+o.uid+"/"+o.id+"/status"]=req.type==="Return"?"Returned":"Cancelled";try{await update(ref(db),u);await log("Order request "+decision,o.id);notify("Request updated")}catch{notify("Unable to update request")}},"secondary"))}b.append(row)}root.append(b);const legacy=panel("Existing manual orders");const [sc,t]=table(["Order ID","Customer","Total","Status"]);entries(oldOrders).forEach(([id,o])=>tr(t,[id,o.customer||"",money(o.total),o.status||""]));legacy.append(sc);root.append(legacy)}
function reviewsPage(root){const b=panel("Pending reviews");let n=0;entries(submissions).forEach(([pid,rs])=>entries(rs).forEach(([uid,r])=>{n++;const x=el("div",undefined,"review");x.append(el("strong",(catalog[pid]?.name||pid)+" — "+r.rating+"★"),el("p",r.text),btn("Approve",async()=>{try{await update(ref(db),{["reviews/"+pid+"/"+uid]:{rating:r.rating,text:r.text,createdAt:r.createdAt},["reviewSubmissions/"+pid+"/"+uid]:null});await log("Approve review",pid);notify("Review approved")}catch{notify("Approval failed")}}),btn("Reject",async()=>{await remove(ref(db,"reviewSubmissions/"+pid+"/"+uid));notify("Review rejected")},"danger"));b.append(x)}));if(!n)b.append(el("p","No pending reviews.","small"));root.append(b);const pub=panel("Published reviews");entries(published).forEach(([pid,rs])=>entries(rs).forEach(([uid,r])=>{const x=el("div",undefined,"review");x.append(el("p",(catalog[pid]?.name||pid)+" — "+r.rating+"★ · "+r.text),btn("Remove",()=>confirm("Remove review?")&&remove(ref(db,"reviews/"+pid+"/"+uid)),"danger"));pub.append(x)}));root.append(pub)}
function banners(root){const b=panel("Banner manager"),arr=Object.values(obj(storefront.banners)).filter(x=>x?.image).map(x=>({...x}));const g=el("div",undefined,"gallery");let dragging=-1;function draw(){g.replaceChildren();arr.forEach((x,i)=>{const card=el("div",undefined,"gallery-card");card.draggable=true;card.ondragstart=()=>dragging=i;card.ondragover=e=>e.preventDefault();card.ondrop=e=>{e.preventDefault();if(dragging>=0&&dragging!==i){arr.splice(i,0,arr.splice(dragging,1)[0]);draw()}};const [w,c]=field("Category (blank = home)",x.category||"");c.oninput=()=>x.category=c.value;const [aw,a]=check("Enabled",x.active!==false);a.onchange=()=>x.active=a.checked;card.append(pic(x.image,"Banner"),w,aw,btn("←",()=>{if(i>0){arr.splice(i-1,0,arr.splice(i,1)[0]);draw()}},"ghost"),btn("→",()=>{if(i<arr.length-1){arr.splice(i+1,0,arr.splice(i,1)[0]);draw()}},"ghost"),btn("Delete",()=>{arr.splice(i,1);draw()},"danger"));g.append(card)})}draw();const f=el("input");f.type="file";f.multiple=true;f.accept="image/*";f.onchange=async()=>{try{for(const file of f.files)arr.push({image:await compress(file),category:"",active:true});draw()}catch(e){notify(e.message)}f.value=""};b.append(el("p","Your four original accessory photos remain on the first homepage slide. Upload more banners and drag to reorder; optional category displays matching image.","notice"),f,g,btn("Save banners",async()=>{if(JSON.stringify(arr).length>12*1024*1024)return notify("Banner data too large.");try{await set(ref(db,"storefront/banners"),arr);await log("Update banners");notify("Banners saved")}catch{notify("Save failed")}}));root.append(b)}
function offers(root){const b=panel("Delivery estimates"),f=el("form"),[dw,d]=field("Delhi estimate ₹",storefront.delhiRate??40,"number",true),[ow,o]=field("Other locations estimate ₹",storefront.otherRate??80,"number",true),[pw,p]=field("Exact PIN overrides (PIN=charge, one per line)",entries(storefront.pincodes).map(([k,v])=>k+"="+v).join("\n"),"textarea");d.min=o.min=0;f.append(dw,ow,pw,el("p","110xxx is treated as a Delhi estimate. Rates do not verify courier serviceability.","notice"));submit("Save rates",async()=>{const pins={};for(const line of p.value.split("\n").filter(x=>x.trim())){const [k,v]=line.split("=");if(!/^[1-9]\d{5}$/.test(k.trim())||v===undefined||v.trim()===""||!Number.isFinite(Number(v))||Number(v)<0)throw Error("Use valid PIN=charge lines.");pins[k.trim()]=Number(v)}await update(ref(db,"storefront"),{delhiRate:Number(d.value),otherRate:Number(o.value),pincodes:pins});await log("Update delivery rates");notify("Rates saved")},f);b.append(f);root.append(b);const cp=panel("Coupons"),cf=el("form"),[cw,c]=field("Coupon code","","text",true),[tw,t]=select("Discount type",["percent","fixed"],"percent"),[aw,a]=field("Discount value","","number",true),[mw,m]=field("Minimum subtotal ₹",0,"number"),[ew,e]=field("Expires on (optional)","","date");a.min=0;m.min=0;cf.append(cw,tw,aw,mw,ew);submit("Create / update coupon",async()=>{const code=c.value.toUpperCase().trim();if(!/^[A-Z0-9_-]{1,30}$/.test(code)||Number(a.value)<=0||(t.value==="percent"&&Number(a.value)>100))throw Error("Invalid coupon code or discount.");await set(ref(db,"storefront/coupons/"+code),{active:true,type:t.value,amount:Number(a.value),min:Number(m.value)||0,expires:e.value?new Date(e.value+"T23:59:59").getTime():0});await log("Coupon saved",code);notify("Coupon saved");render()},cf);cp.append(cf);entries(storefront.coupons).forEach(([code,x])=>{const row=el("div",undefined,"item");row.append(el("strong",code+" — "+x.amount+(x.type==="percent"?"%":" ₹"),"grow"),btn(x.active?"Disable":"Enable",async()=>{await set(ref(db,"storefront/coupons/"+code+"/active"),!x.active);render()},"ghost"),btn("Delete",async()=>{if(confirm("Delete coupon?")){await remove(ref(db,"storefront/coupons/"+code));render()}},"danger"));cp.append(row)});root.append(cp)}
function settingsPage(root){const b=panel("Store information"),f=el("form"),fields={};for(const [k,label,type] of [["name","Store name","text"],["desc","Hero description","textarea"],["about","About","textarea"],["wa","Store WhatsApp number","text"],["email","Public business email","email"],["addr","Business address","textarea"]]){const [w,e]=field(label,settings[k]??(k==="name"?"Anandi Traders":""),type);fields[k]=e;f.append(w)}let logo=settings.logo||"";const file=el("input");file.type="file";file.accept="image/*";const preview=pic(logo,"Store logo");preview.style.cssText="width:90px;height:90px;object-fit:contain";file.onchange=async()=>{try{logo=await compress(file.files[0]);preview.src=logo}catch(e){notify(e.message)}};f.append(el("label","Store logo"),preview,file);submit("Save store information",async()=>{const data=Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,v.value.trim()]));data.logo=logo;await update(ref(db,"publicSettings"),data);await log("Update store info");notify("Settings saved")},f);b.append(f);root.append(b);const pb=panel("Store policies"),pf=el("form"),pol={};for(const [key,label] of [["privacy","Privacy Policy"],["returns","Return & Refund Policy"],["shipping","Shipping Policy"]]){const [w,e]=field(label,storefront.policies?.[key]||"","textarea");pol[key]=e;pf.append(w)}pf.append(el("p","Enter your actual reviewed policies. No automatic legal promises are generated.","notice"));submit("Save policies",async()=>{await set(ref(db,"storefront/policies"),Object.fromEntries(Object.entries(pol).map(([k,v])=>[k,v.value])));await log("Update policies");notify("Policies saved")},pf);pb.append(pf);root.append(pb)}
function backup(root){const b=panel("Backup & restore"),paths=["catalog","productCosts","productExtras","categories","publicSettings","storefront","socialLinks"];b.append(el("p","Backup contains store and private cost data. Keep it secure. Customer data and admin credentials are excluded.","notice"),btn("Download catalogue backup",()=>download("anandi-catalogue-backup.json",JSON.stringify({version:1,catalog,productCosts:costs,productExtras:extras,categories:cats,publicSettings:settings,storefront,socialLinks:social},null,2))));const input=el("input");input.type="file";input.accept=".json";b.append(input,btn("Restore backup",async()=>{if(!input.files[0])return notify("Select backup");try{const x=JSON.parse(await input.files[0].text());if(x.version!==1||!paths.every(k=>x[k]&&typeof x[k]==="object"))throw Error("Invalid catalogue backup.");if(!confirm("Replace current catalogue, costs and store settings? Export a backup first."))return;const u={};for(const k of paths)u[k]=x[k];await update(ref(db),u);await log("Restore backup");notify("Backup restored")}catch(e){notify(e.message)}},"danger"));b.append(btn("Download separated photo backup",async()=>{try{const s=await get(ref(db,"productMedia"));download("anandi-product-media.json",JSON.stringify(s.val()||{}));notify("Photo backup download started.")}catch(e){notify("Unable to export photo media. Check Firebase rules.")}},"secondary"),el("p","Keep separated photo backup with your catalogue backup if you ever move to another Firebase project.","small"));root.append(b);const a=panel("Admin activity log (client recorded)");entries(activity).sort((a,b)=>b[1].createdAt-a[1].createdAt).slice(0,100).forEach(([id,v])=>a.append(el("p",new Date(v.createdAt).toLocaleString()+" · "+v.action+" · "+v.details)));root.append(a)}
