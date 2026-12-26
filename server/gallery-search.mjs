// Restrict automated retrieval to explicitly authorised product listing IDs.
// Only product gallery metadata, never visually similar search-result photos.
export function productLink(raw) {
 try {
  const u=new URL(raw);
  if(u.protocol!=='https:'||u.username||u.password||u.port||!['www.flipkart.com','flipkart.com','dl.flipkart.com','m.flipkart.com'].includes(u.hostname))return null;
  if(!/\/p\/itm[a-z0-9]+(?:\/|$)/i.test(u.pathname))return null;
  const id=(u.searchParams.get('pid')||'').toUpperCase();
  if(id&&!/^[A-Z0-9]{8,32}$/.test(id))return null;
  const canonical=new URL('https://www.flipkart.com'+u.pathname);if(id)canonical.searchParams.set('pid',id);
  return {id,url:canonical.href};
 }catch{return null}
}
export function galleryURL(raw) {
 try{
  const u=new URL(raw);
  if(u.protocol!=='https:'||u.username||u.password||u.port||!/^rukmini(?:m)?[0-9]+\.(?:flixcart\.com|flipkart\.com)$/i.test(u.hostname)||u.href.length>3000)return null;
  return u.href;
 }catch{return null}
}
export function imageKey(raw){
 const u=galleryURL(raw);if(!u)return raw;
 // Different CDN sizes of a known gallery path should not be added twice.
 return new URL(u).pathname.replace(/\/(?:\d+|image|original)\/(?:\d+|image|original)\//g,'/SIZE/');
}
export function matchedPages(web,{expected='',approved=new Set()}={}){
 const matches=new Map();
 for(const entry of web?.pagesWithMatchingImages||[]){
  const p=productLink(entry.url);
  if(!p||!approved.has(p.id)||(expected&&p.id!==expected))continue;
  if(!matches.has(p.id))matches.set(p.id,{...p,coverMatches:[...(entry.fullMatchingImages||[]),...(entry.partialMatchingImages||[])].map(x=>imageKey(x.url))});
 }
 // A single reference photo may be shared by several product variants.
 if(matches.size!==1)return null;
 return [...matches.values()][0];
}
export function metadataProducts(html) {
 const products=[];
 function walk(item){
  if(!item||typeof item!=='object')return;
  if(Array.isArray(item)){item.forEach(walk);return}
  if([item['@type']].flat().some(t=>t==='Product'||t==='https://schema.org/Product'))products.push(item);
  if(item['@graph'])walk(item['@graph']);
  if(item.mainEntity)walk(item.mainEntity);
 }
 for(const m of html.matchAll(/<script\b[^>]*\btype\s*=\s*['"]application\/ld\+json['"][^>]*>([\s\S]*?)<\/script>/gi)){
  try{walk(JSON.parse(m[1]))}catch{}
 }
 return products;
}
export function metadataProductIDs(html) {
 const result=new Set();
 for(const p of metadataProducts(html)){
  const id=String(p.sku||p.productID||'').toUpperCase();
  if(/^[A-Z0-9]{8,32}$/.test(id))result.add(id);
 }
 return [...result];
}
export function galleryFromMetadata(html,id,pageURL) {
 const matching=metadataProducts(html).filter(p=>{
  const identifiers=[p.sku,p.productID,p.mpn,p.url,p['@id']].flat().filter(x=>typeof x==='string');
  return identifiers.some(x=>x.toUpperCase()===id||productLink(x)?.id===id);
 });
 // Do not guess about a product/variant without a matching identifier.
 const page=productLink(pageURL);
 if(matching.length!==1||!page||(page.id&&page.id!==id))return [];
 const raw=[matching[0].image].flat().filter(Boolean);
 const seen=new Set();return raw.map(x=>galleryURL(typeof x==='string'?x:x?.contentUrl||x?.url)).filter(x=>{if(!x||seen.has(imageKey(x)))return false;seen.add(imageKey(x));return true});
}
export function excludeCover(urls,cover,matches=[]){
 const excluded=new Set([imageKey(cover),...matches]);return urls.filter(u=>!excluded.has(imageKey(u)));
}
// Minimal conservative robots rules for this crawler: support user-agent groups,
// wildcard and end anchors; return false if rules cannot be obtained.
export function robotsAllows(text,url){
 const groups=[];let current=null,hasRules=false;
 for(const raw of text.split(/\r?\n/)){
  const line=raw.split('#')[0].trim();const m=/^([^:]+):\s*(.*)$/.exec(line);if(!m)continue;
  const k=m[1].toLowerCase(),v=m[2].trim();
  if(k==='user-agent'){if(!current||hasRules){current={agents:[],rules:[]};groups.push(current);hasRules=false}current.agents.push(v.toLowerCase())}
  else if(current&&['allow','disallow'].includes(k)){hasRules=true;if(v)current.rules.push({allow:k==='allow',path:v})}
 }
 const specific=groups.filter(g=>g.agents.includes('anandigallery'));const relevant=specific.length?specific:groups.filter(g=>g.agents.includes('*'));
 const u=new URL(url),path=u.pathname+u.search;let best=null;
 for(const rule of relevant.flatMap(g=>g.rules)){
  const end=rule.path.endsWith('$');let pattern=rule.path.replace(/\$$/,'').split('*').map(p=>p.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('.*');
  if(new RegExp('^'+pattern+(end?'$':'')).test(path)){
   const length=rule.path.replace(/[*$]/g,'').length;
   if(!best||length>best.length||(length===best.length&&rule.allow))best={length,allow:rule.allow}
  }
 }
 return !best||best.allow;
}
