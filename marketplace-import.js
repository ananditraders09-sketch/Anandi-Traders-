// Import your own, authorized marketplace product data. No scraping or account credentials.
const text=(v,max=500)=>String(v??"").trim().slice(0,max);
const hosts={flipkart:new Set(["flipkart.com","www.flipkart.com","m.flipkart.com","dl.flipkart.com"]),amazon:new Set(["amazon.in","www.amazon.in","m.amazon.in","amazon.com","www.amazon.com","m.amazon.com"])};
export function parseMarketplaceLink(value){
  let u;try{u=new URL(String(value).trim())}catch{throw Error("Paste a complete Amazon or Flipkart product URL.")}
  if(u.protocol!=="https:"||u.username||u.password||u.port)throw Error("Use an HTTPS marketplace product URL.");
  const host=u.hostname.toLowerCase(),parts=u.pathname.split("/").filter(Boolean);
  let platform,id,slug="",url;
  if(hosts.flipkart.has(host)){
    platform="flipkart";const p=parts.indexOf("p");
    id=(u.searchParams.get("pid")||"").toUpperCase();
    if(p<1||!/^itm[a-z0-9]+$/i.test(parts[p+1]||"")||!/^[A-Z0-9]{8,32}$/.test(id))throw Error("Use the full Flipkart product link with its pid parameter.");
    slug=parts[p-1];url="https://www.flipkart.com/"+encodeURIComponent(decodeURIComponent(slug))+"/p/"+parts[p+1]+"?pid="+id;
  }else if(hosts.amazon.has(host)){
    platform="amazon";let i=parts.indexOf("dp");if(i<0&&parts[0]==="gp"&&parts[1]==="product")i=1;
    id=(parts[i+1]||"").toUpperCase();
    if(i<0||!/^[A-Z0-9]{10}$/.test(id))throw Error("Use a full Amazon product URL containing /dp/ASIN or /gp/product/ASIN.");
    slug=i>0&&parts[0]!=="gp"?parts[i-1]:"";url="https://www."+host.replace(/^(www\.|m\.)/,"")+"/dp/"+id;
  }else throw Error("Paste a full Amazon.in, Amazon.com or Flipkart product link (including dl.flipkart.com). If it is a short link, open it first and copy the product page URL.");
  let title="";try{title=decodeURIComponent(slug).replace(/[-_]+/g," ").replace(/\s+/g," ").trim().slice(0,500)}catch{}
  if(title)title=title[0].toUpperCase()+title.slice(1);
  return {platform,id,key:platform+":"+id,url,title};
}
export const exampleRecord={
 platform:"flipkart",id:"ERGGNCWWEMEKJPKE",
 name:"Anandi Jewels – 36-Pair Stud Earrings in Heart-Shaped Box",
 cat:"Jewellery",subCat:"Stud Earrings",
 desc:"A set of 36 pairs of stud earrings presented in a pink heart-shaped display box. Alloy earrings in assorted colourful designs.",
 images:["assets/heart-earrings.webp"]
};
export function parseCSV(s){
 const rows=[];let row=[],v="",quoted=false;
 for(let i=0;i<s.length;i++){const c=s[i];if(c==='"'){if(quoted&&s[i+1]==='"'){v+='"';i++}else quoted=!quoted}else if(!quoted&&c===","){row.push(v);v=""}else if(!quoted&&(c==="\r"||c==="\n")){if(c==="\r"&&s[i+1]==="\n")i++;row.push(v);rows.push(row);row=[];v=""}else v+=c}
 if(quoted)throw Error("CSV has an unclosed quotation mark.");if(v||row.length){row.push(v);rows.push(row)}
 const keys=(rows.shift()||[]).map(k=>k.replace(/^\uFEFF/,"").trim().toLowerCase().replace(/[ _-]+/g,""));
 return rows.filter(r=>r.some(x=>x.trim())).map(r=>Object.fromEntries(keys.map((k,i)=>[k,r[i]??""])));
}
function numeric(value,max,integer=false){if(value===null||value===undefined||String(value).trim()==="")return undefined;const n=Number(String(value).replace(/[,₹]/g,""));return Number.isFinite(n)&&n>=0&&n<=max&&(!integer||Number.isInteger(n))?n:undefined}
function imageAllowed(s){if(/^assets\/[a-z0-9._-]+$/i.test(s))return true;try{const u=new URL(s);return u.protocol==="https:"&&!u.username&&!u.password&&!u.port}catch{return false}}
// Preserve the URL and sequence as supplied by an authorized catalog; no resizing.
export function parseImageURLs(value){
 const list=Array.isArray(value)?value:String(value??"").split(/\s*\|\s*|\r?\n/);
 return list.map(v=>{
   if(typeof v!=="string")throw Error("Image entries must be URLs or local assets filenames.");
   const url=v.trim();if(!url)return "";
   if(url.length>600000||!imageAllowed(url))throw Error("Invalid image URL. Use HTTPS or a local assets filename.");
   return url;
 }).filter(Boolean);
}
export function orderedGallery(r){
 const explicit=r.images??r.imageurls??r.gallery;
 if(explicit!==undefined&&parseImageURLs(explicit).length)return [...new Set(parseImageURLs(explicit))];
 const leading=r.mainimageurl||r.mainimage||r.primaryimageurl||r.primaryimage||r.imageurl||r.image||"";
 const columns=Object.entries(r).map(([k,v],index)=>{
   const m=k.match(/^(?:otherimage(?:url)?|additionalimage(?:url)?|image(?:url)?|alternativeimage(?:url)?|altimage(?:url)?)(\d+)$/)||k.match(/^(?:otherimage|additionalimage|image|alternativeimage|altimage)(\d+)url$/);
   return m?{n:Number(m[1]),index,v}:null;
 }).filter(Boolean).sort((a,b)=>a.n-b.n||a.index-b.index);
 return [...new Set([...parseImageURLs(leading),...columns.flatMap(x=>parseImageURLs(x.v)),...parseImageURLs(r.otherimageurls??r.additionalimages??"")])];
}
export function normalizeRecord(row){
 if(!row||typeof row!=="object"||Array.isArray(row))throw Error("Invalid catalog row.");
 const r=Object.fromEntries(Object.entries(row).map(([k,v])=>[k.toLowerCase().replace(/[ _-]+/g,""),v]));
 const link=text(r.url||r.link||r.producturl,4000);
 let platform=text(r.platform||r.marketplace,20).toLowerCase(),id=text(r.id||r.productid||r.pid||r.fsn||r.asin,64).toUpperCase();
 if(link){const p=parseMarketplaceLink(link);if(id&&id!==p.id||platform&&platform!==p.platform)throw Error("Catalog ID/platform does not match its URL.");platform=p.platform;id=p.id}
 if(!platform){if(r.asin)platform="amazon";else if(r.pid||r.fsn)platform="flipkart"}
 if(!((platform==="amazon"&&/^[A-Z0-9]{10}$/.test(id))||(platform==="flipkart"&&/^[A-Z0-9]{8,32}$/.test(id))))throw Error("Catalog row needs a valid marketplace and product ID.");
 const name=text(r.name||r.title||r.productname||r.producttitle);
 if(!name)throw Error("Catalog row needs a product name.");
 const images=orderedGallery(r);
 const out={platform,id,name,cat:text(r.cat||r.category),subCat:text(r.subcat||r.subcategory),sku:text(r.sku,150),desc:text(r.desc||r.description,12000),images};
 for(const [k,value,max,integer] of [["price",r.price??r.sellingprice,100000000,false],["mrp",r.mrp??r.listprice,100000000,false]]){const n=numeric(value,max,integer);if(n!==undefined)out[k]=n}
 return out;
}
export function parseCatalog(contents,filename){
 const parsed=filename.toLowerCase().endsWith(".csv")?parseCSV(contents):JSON.parse(contents.replace(/^\uFEFF/,""));
 const rows=Array.isArray(parsed)?parsed:parsed?.products;
 if(!Array.isArray(rows)||!rows.length)throw Error("Use a CSV or a JSON array of products.");
 if(rows.length>2000)throw Error("Upload up to 2,000 rows at a time.");
 const records=[],errors=[];
 rows.forEach((r,i)=>{try{records.push(normalizeRecord(r))}catch(e){errors.push("Row "+(i+1)+": "+e.message)}});
 return {records,errors};
}
