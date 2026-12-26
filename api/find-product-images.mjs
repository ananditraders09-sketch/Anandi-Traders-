import known from '../server/own-catalog.mjs';
import {productLink, galleryURL, imageKey, matchedPages, galleryFromMetadata, metadataProductIDs, excludeCover, robotsAllows} from '../server/gallery-search.mjs';
const approved=new Set(Object.values(known));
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
async function boundedText(url,maxBytes){
 const r=await fetch(url,{redirect:'manual',headers:{'User-Agent':'AnandiGallery/1.0 (authorized seller gallery import)','Accept':'text/html,text/plain'},signal:AbortSignal.timeout(4000)});
 if(!r.ok||!r.body)throw reject(422,'The listing or site rules are unavailable. No images added.');
 const reader=r.body.getReader();const chunks=[];let total=0;
 try{for(;;){const {value,done}=await reader.read();if(done)break;total+=value.length;if(total>maxBytes)throw reject(422,'Listing response is too large. No images added.');chunks.push(Buffer.from(value))}}finally{await reader.cancel().catch(()=>{})}
 return Buffer.concat(chunks).toString('utf8');
}
async function vision(source){
 const key=process.env.GOOGLE_VISION_API_KEY;
 if(!key)throw reject(503,'Set GOOGLE_VISION_API_KEY in Vercel before automatic photo search.');
 const image=/^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(source);
 // Restrict remote sources to the existing marketplace image CDN. Local
 // uploads and website assets are transmitted as image bytes.
 const payload=image?{content:image[1]}:galleryURL(source)?{source:{imageUri:source}}:null;
 if(!payload||source.length>700000)throw reject(400,'Use an uploaded JPEG, PNG or WebP cover, or your original Flipkart image URL.');
 let result;
 try{result=await requestJSON('https://vision.googleapis.com/v1/images:annotate?key='+encodeURIComponent(key),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requests:[{image:payload,features:[{type:'WEB_DETECTION',maxResults:35}]}]})})}catch{throw reject(502,'Vision search failed. Verify API key, billing, quota and image access.')}
 if(result.responses?.[0]?.error)throw reject(422,'Vision could not search this photo.');
 return result.responses?.[0]?.webDetection||{};
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({error:'POST required.'})}
 try{
  await authenticate(req);
  const body=typeof req.body==='string'?JSON.parse(req.body):req.body||{};
  if(body.authorized!==true)throw reject(400,'Confirm that the source photos are yours or licensed for reuse.');
  const cover=String(body.cover||'');if(!cover||cover.length>700000)throw reject(400,'Upload a supported cover photo first.');
  const sku=String(body.sku||'').trim();const mapped=Object.hasOwn(known,sku)?known[sku]:'';
  const inputKey=/^flipkart:([A-Z0-9]{8,32})$/i.exec(String(body.marketplaceKey||''))?.[1].toUpperCase()||'';
  const provided=productLink(body.listingURL||'');
  const expected=mapped||inputKey||provided?.id||'';
  if(expected&&((inputKey&&inputKey!==expected)||(provided?.id&&provided.id!==expected)))throw reject(400,'The SKU and listing IDs do not match.');
  // Only the supplied 215 listing IDs or an exact seller-approved listing URL
  // can be searched. Unverified search-result photos are never returned.
  const allowed=new Set(approved);
  if(provided?.id&&provided.id===expected)allowed.add(provided.id);
  if(expected&&!allowed.has(expected))throw reject(400,'Supply the full URL of your own listing for this new product.');
  const web=await vision(cover);
  const found=matchedPages(web,{expected,approved:allowed});
  // Search engines often omit pid. Check a few returned listing pages against
  // the seller-approved FSNs in their structured product metadata instead.
  const candidates=new Map();
  if(found)candidates.set(found.url,found);
  if(provided)candidates.set(provided.url,provided);
  for(const entry of web.pagesWithMatchingImages||[]){
   const p=productLink(entry.url);
   if(!p||(p.id&&(!allowed.has(p.id)||(expected&&p.id!==expected))))continue;
   if(!candidates.has(p.url))candidates.set(p.url,{...p,coverMatches:[...(entry.fullMatchingImages||[]),...(entry.partialMatchingImages||[])].map(x=>imageKey(x.url))});
   if(candidates.size>=4)break;
  }
  if(!candidates.size)throw reject(404,'No matching Flipkart listing found from this image. No photos added.');
  const rules=await boundedText('https://www.flipkart.com/robots.txt',300000);
  const verified=new Map();let blocked=0;
  for(const candidate of [...candidates.values()].slice(0,4)){
   if(!robotsAllows(rules,candidate.url)){blocked++;continue}
   try{
    const html=await boundedText(candidate.url,4000000);
    const ids=metadataProductIDs(html).filter(id=>allowed.has(id)&&(!expected||id===expected)&&(!candidate.id||id===candidate.id));
    if(ids.length!==1)continue;
    const id=ids[0],urls=galleryFromMetadata(html,id,candidate.url);
    if(urls.length&&!verified.has(id))verified.set(id,{...candidate,id,urls});
    if(expected&&verified.has(expected))break;
   }catch{}
  }
  if(verified.size!==1)throw reject(422,blocked===candidates.size?'Flipkart does not permit automated access to matching listings. No photos added.':'No unique authorised product gallery could be verified. No photos added.');
  const page=[...verified.values()][0],urls=page.urls;
  const refMatches=[...(page.coverMatches||[]),...(web.fullMatchingImages||[]).map(x=>imageKey(x.url)),...(web.partialMatchingImages||[]).map(x=>imageKey(x.url))];
  const existing=Array.isArray(body.existing)?body.existing.filter(x=>typeof x==='string'&&x.length<=3000).slice(0,50):[];
  // Keep existing covers. If the source is a local cover and the reverse
  // search has no match inside the gallery, skip its primary photo.
  let extras=excludeCover(urls,cover,refMatches);
  if(extras.length===urls.length&&cover.startsWith('data:'))extras=extras.slice(1);
  extras=extras.filter(x=>!existing.some(e=>imageKey(e)===imageKey(x))).slice(0,5);
  if(!extras.length)throw reject(404,'No additional distinct gallery URLs were found.');
  return res.status(200).json({images:extras,source:page.url,fsn:page.id});
 }catch(e){return res.status(e.status||500).json({error:e.status?e.message:'Automatic gallery search could not finish. No photos added.'})}
}
