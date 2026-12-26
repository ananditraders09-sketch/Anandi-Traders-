import {metadataProducts,galleryURL,productLink,robotsAllows} from './gallery-search.mjs';
import known from './own-catalog.mjs';
const allowedHosts=new Set(['flipkart.com','www.flipkart.com','m.flipkart.com','dl.flipkart.com']);
export function shareURL(input) {
 const matches=String(input||'').match(/https:\/\/[^\s<>"']+/gi)||[];
 for(const raw of matches){
  try{
   const u=new URL(raw.replace(/[),.;!]+$/,''));
   if(u.protocol==='https:'&&allowedHosts.has(u.hostname)&&!u.username&&!u.password&&!u.port&&
    (/\/p\/itm[a-z0-9]+(?:\/|$)/i.test(u.pathname)||(u.hostname==='dl.flipkart.com'&&/^\/s\/[a-zA-Z0-9_-]+\/?$/.test(u.pathname))))return u.href;
  }catch{}
 }
 return '';
}
export function completeGallery(html, url) {
 const source=productLink(url);
 if(!source)throw Error('The shared link did not resolve to a Flipkart product page.');
 const products=metadataProducts(html);
 const candidates=products.filter(p=>{
  const id=String(p.sku||p.productID||'').toUpperCase();
  return /^[A-Z0-9]{8,32}$/.test(id)&&(!source.id||id===source.id);
 });
 if(candidates.length!==1)throw Error('The exact product ID was not uniquely verified.');
 const product=candidates[0],fsn=String(product.sku||product.productID).toUpperCase();
 const raw=Array.isArray(product.image)?product.image:[product.image].filter(Boolean);
 if(!raw.length)throw Error('The product did not expose a gallery.');
 const urls=raw.map(x=>galleryURL(typeof x==='string'?x:x?.contentUrl||x?.url));
 if(urls.some(x=>!x))throw Error('At least one gallery photo has an unsupported URL. No partial gallery will be imported.');
 // Exact source order, no cutoff and no substitution. Reject duplicate
 // entries rather than misrepresenting the total number of separate photos.
 if(new Set(urls).size!==urls.length)throw Error('The source gallery contains duplicate URLs. Review the original listing.');
 const sku=Object.keys(known).find(key=>known[key]===fsn)||fsn;
 const canonical=new URL(source.url);canonical.searchParams.set('pid',fsn);
 return {fsn,sku,source:canonical.href,name:String(product.name||'').slice(0,500),images:urls,count:urls.length};
}
export async function resolveShare(input, fetcher=fetch) {
 let url=shareURL(input);
 if(!url)throw Error('Share a Flipkart product link or dl.flipkart.com/s/ short link.');
 for(let i=0;i<6;i++){
   const u=new URL(url);
   // Check site access rules before retrieving a page, including the
   // short-link endpoint; no proxy, browser impersonation or bypass.
   const response=await fetcher(u.origin+'/robots.txt',{redirect:'manual',signal:AbortSignal.timeout(6000),headers:{'User-Agent':'AnandiGallery/1.0'}});
   if(!response.ok&&response.status!==404)throw Error('Site access rules could not be checked. No gallery imported.');
   if(response.ok){
    const rules=await response.text();
    if(rules.length>300000||!robotsAllows(rules,url))throw Error('Flipkart does not permit automated access to this URL.');
   }
   const r=await fetcher(url,{redirect:'manual',signal:AbortSignal.timeout(8000),headers:{'User-Agent':'AnandiGallery/1.0','Accept':'text/html'}});
   if([301,302,303,307,308].includes(r.status)){
    const location=r.headers.get('location');if(!location)throw Error('Invalid share redirect.');
    url=shareURL(new URL(location,url).href);
    await r.body?.cancel().catch(()=>{});
    if(!url)throw Error('The share link redirected outside a supported Flipkart product URL.');
    continue;
   }
   if(!r.ok||!productLink(url)||!r.body)throw Error('Flipkart did not provide an accessible product gallery.');
   const reader=r.body.getReader();let total=0;const chunks=[];
   try{while(true){const {value,done}=await reader.read();if(done)break;total+=value.length;if(total>8000000)throw Error('Listing response is too large; no partial gallery imported.');chunks.push(Buffer.from(value))}}
   finally{await reader.cancel().catch(()=>{})}
   return completeGallery(Buffer.concat(chunks).toString('utf8'),url);
 }
 throw Error('Too many redirects. Open the link in Flipkart and share the full product link.');
}
