// Build public search links. No scraping, no private credentials, no paid APIs.
export const GOOGLE_LENS_HOME = 'https://www.google.com/imghp';
export function listingSearches({name='',sku='',key='',listing=''}={}) {
 const text=String(name).trim().slice(0,300),code=String(sku).trim().slice(0,100);
 const match=/^(flipkart|amazon):([A-Z0-9]{8,32})$/i.exec(String(key));
 const id=match?.[2].toUpperCase()||'';
 const search=(q,images=false)=>{
   const u=new URL('https://www.google.com/search');
   u.searchParams.set('q',q);if(images)u.searchParams.set('tbm','isch');return u.href;
 };
 const title=[text,code].filter(Boolean).join(' ');
 const exact=id?'"'+id+'"':title;
 let original='';
 try {
  const u=new URL(listing);
  if(u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&/^(?:(?:www|m|dl)\.)?(?:flipkart\.com|amazon\.in|amazon\.com)$/i.test(u.hostname)) original=u.href;
 }catch{}
 return {
  images: title||id?search(id?[(match[1].toLowerCase()==='flipkart'?'site:flipkart.com':'site:amazon.in'),exact,text].filter(Boolean).join(' '):title,true):'',
  flipkart: title||id?search('site:flipkart.com '+(match?.[1].toLowerCase()==='flipkart'?exact:title||id)):'',
  amazon: title||id?search('site:amazon.in '+(match?.[1].toLowerCase()==='amazon'?exact:title||id)):'',
  original
 };
}
export function downloadableCover(src,sku='product') {
 const format=/^data:image\/(jpeg|png|webp|gif);base64,/i.exec(src||'');
 if(!format)return null;
 return {href:src,filename:(String(sku).replace(/[^a-z0-9_-]/gi,'_').slice(0,80)||'product')+'-cover.'+(format[1].toLowerCase()==='jpeg'?'jpg':format[1].toLowerCase())};
}
// Check whether a supplied direct URL displays as an image. This does not
// establish ownership or establish that it depicts the same product.
export function checkPhotoURL(src) {
 return new Promise(resolve=>{
  const image=new Image();
  const finish=ok=>{clearTimeout(timer);image.onload=image.onerror=null;resolve(ok)};
  const timer=setTimeout(()=>finish(false),10000);
  image.onload=()=>finish(image.naturalWidth>0&&image.naturalHeight>0);
  image.onerror=()=>finish(false);
  image.referrerPolicy='no-referrer';
  image.src=src;
 });
}

// Authorised reverse search endpoint; credentials never enter this frontend.
export async function autoFindProductPhotos({cover, sku='', marketplaceKey='', listingURL='', existing=[], user}) {
 if(!cover||!user)throw Error('Upload a product cover and sign in first.');
 let source=cover;
 if(/^assets\//i.test(source)){
  const r=await fetch(source);if(!r.ok)throw Error('Cover file could not be read.');
  const b=await r.blob();source=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(b)});
 }
 const token=await user.getIdToken();
 const response=await fetch('/api/find-product-images',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},body:JSON.stringify({cover:source,sku,marketplaceKey,listingURL,existing:existing.filter(x=>/^https:\/\//i.test(x)),authorized:true}),signal:AbortSignal.timeout(55000)});
 let result;try{result=await response.json()}catch{throw Error('Search backend unavailable. Check the Vercel deployment.')}
 if(!response.ok)throw Error(result.error||'Search failed.');
 const links=[...new Set(result.images||[])].filter(x=>typeof x==='string'&&/^https:\/\//i.test(x)&&!existing.includes(x));
 const checks=await Promise.all(links.map(checkPhotoURL));const images=links.filter((x,i)=>checks[i]);
 if(!images.length)throw Error('No additional gallery photos could be loaded.');
 return {...result,images};
}
