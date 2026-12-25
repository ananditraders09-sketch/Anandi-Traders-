import {parseCSV,orderedGallery} from "./marketplace-import.js?v=6";
const norm=x=>String(x??"").trim().toUpperCase();
export function matchProduct(catalog,extras,identifier){
 const key=norm(identifier);
 if(!key)return [];
 return Object.entries(catalog||{}).filter(([id,p])=>{
  const market=String(extras?.[id]?.marketplaceKey||"").split(":").pop();
  return norm(p?.sku)===key||norm(market)===key;
 }).map(([id])=>id);
}
export function groupImageFiles(files){
 const groups=new Map(),errors=[];
 for(const file of files){
  const path=String(file.webkitRelativePath||"").split("/").filter(Boolean);
  const parent=path.length>1?path[path.length-2]:"";
  const folder=parent.match(/^([A-Z0-9]{8,32})__.+$/i);
  const numbered=file.name.match(/^(\d+)\.(jpe?g|png|webp|gif)$/i);
  const match=file.name.match(/^(.+?)[_-](\d+)\.(jpe?g|png|webp|gif)$/i);
  let key,order;
  if(folder&&numbered){key=norm(folder[1]);order=Number(numbered[1])}
  else if(match){key=norm(match[1]);order=Number(match[2])}
  else{if(/\.(jpe?g|png|webp|gif)$/i.test(file.name))errors.push(file.name+": use SKU_1.webp or a numbered photo inside an FSN__Product name folder");continue}
  if(!Number.isSafeInteger(order)||order<1){errors.push(file.name+": invalid image number");continue}
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push({order,file});
 }
 for(const [key,items] of groups){
  items.sort((a,b)=>a.order-b.order);
  if(items.some((x,i)=>x.order!==i+1)){errors.push(key+": image numbers must be consecutive from 1");groups.delete(key)}
 }
 return {groups,errors};
}
export function parseGalleryCatalog(text,filename){
 const data=filename.toLowerCase().endsWith(".csv")?parseCSV(text):JSON.parse(text.replace(/^\uFEFF/,""));
 const list=Array.isArray(data)?data:data?.products;
 if(!Array.isArray(list))throw Error("Expected an array of products or a CSV file.");
 const groups=new Map(),errors=[];
 for(const [i,row] of list.entries()){
  try{
   if(!row||typeof row!=="object")throw Error("Invalid row");
   const r=Object.fromEntries(Object.entries(row).map(([k,v])=>[k.toLowerCase().replace(/[ _-]+/g,""),v]));
   const key=norm(r.sku||r.sellerskuid||r.fsn||r.pid||r.asin||r.id||r.flipkartserialnumber);
   if(!key)throw Error("SKU or FSN missing");
   const images=orderedGallery(r);
   if(!images.length)throw Error("No image URLs");
   if(groups.has(key))throw Error("Duplicate image record: "+key);
   if(images.join("").length>12*1024*1024)throw Error("Gallery too large");
   groups.set(key,images);
  }catch(e){errors.push("Row "+(i+1)+": "+e.message)}
 }
 return {groups,errors};
}
export async function originalDataURL(file){
 if(file.size>449000)throw Error(file.name+": original is too large for current Firebase rule; use a permitted HTTPS image URL instead.");
 const b=new Uint8Array(await file.arrayBuffer());
 const at=(...seq)=>seq.every((n,i)=>b[i]===n);
 let mime;
 if(at(255,216,255))mime="image/jpeg";
 else if(at(137,80,78,71,13,10,26,10))mime="image/png";
 else if(at(71,73,70,56))mime="image/gif";
 else if(at(82,73,70,70)&&b[8]===87&&b[9]===69&&b[10]===66&&b[11]===80)mime="image/webp";
 else throw Error(file.name+": unsupported image format.");
 let binary="";
 for(let i=0;i<b.length;i+=8192)binary+=String.fromCharCode(...b.subarray(i,i+8192));
 const url="data:"+mime+";base64,"+btoa(binary);
 if(url.length>600000)throw Error("Image exceeds current database rule.");
 return url;
}
