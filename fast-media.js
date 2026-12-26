// Content-addressed originals and optional small covers. Never changes source bytes.
export const MEDIA_PATH="productMedia";
export const isEmbedded=s=>typeof s==="string"&&/^data:image\/(?:jpeg|png|webp|gif);base64,/i.test(s);
const photoPath="/api/product-photo";
export function thumbnailURL(value,origin=globalThis.location?.origin){
 if(typeof value!=="string")return value;
 try{const u=new URL(value);if(u.origin===origin&&u.pathname===photoPath&&/^[a-f0-9]{64}$/.test(u.searchParams.get("key")||"")){u.searchParams.set("size","thumb");return u.href}}catch{}
 return value;
}
export function mediaURL(hash,origin=location.origin){const u=new URL(photoPath,origin);u.searchParams.set("key",hash);return u.href}
export function decodeImage(value){
 if(!isEmbedded(value)||value.length>5400000)throw Error("Unsupported or oversized embedded photo (left unchanged).");
 const split=value.indexOf(","),mime=value.slice(5,split).split(";")[0].toLowerCase();
 const data=atob(value.slice(split+1)),bytes=Uint8Array.from(data,c=>c.charCodeAt(0));
 if(bytes.length===0||bytes.length>4000000)throw Error("Image exceeds 4 MB (left unchanged).");
 const head=Array.from(bytes.slice(0,12));
 const ascii=String.fromCharCode(...head);
 const valid=(mime==="image/jpeg"&&head[0]===255&&head[1]===216&&head[2]===255)||(mime==="image/png"&&head.slice(0,8).join(",")==="137,80,78,71,13,10,26,10")||(mime==="image/webp"&&ascii.startsWith("RIFF")&&ascii.slice(8,12)==="WEBP")||(mime==="image/gif"&&/^GIF8[79]a/.test(ascii));
 if(!valid)throw Error("Embedded image format is invalid (left unchanged).");return {mime,bytes};
}
export async function hashImage(bytes){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("")}
async function thumbnail(value){
 const img=new Image();img.src=value;
 try{await img.decode();const size=Math.min(1,360/Math.max(img.naturalWidth,img.naturalHeight));const c=document.createElement("canvas");c.width=Math.max(1,Math.round(img.naturalWidth*size));c.height=Math.max(1,Math.round(img.naturalHeight*size));const context=c.getContext("2d",{alpha:false});context.fillStyle="#fff";context.fillRect(0,0,c.width,c.height);context.drawImage(img,0,0,c.width,c.height);let result=c.toDataURL("image/webp",.76);if(result.length>130000)result=c.toDataURL("image/jpeg",.65);return isEmbedded(result)&&result.length<=130000?result:null}catch{return null}
}
export async function publishEmbeddedImages(images,{write,verify=false,origin=location.origin,cache=new Map()}){
 const output=[];
 for(const value of images){
  if(!isEmbedded(value)){output.push(value);continue}
  const {bytes}=decodeImage(value),hash=await hashImage(bytes),url=mediaURL(hash,origin);
  if(!cache.has(hash)){
   const thumb=await thumbnail(value);
   await write(hash,{original:value,...(thumb?{thumb}:{})});
   if(verify){
    const r=await fetch(url,{cache:"no-store",signal:AbortSignal.timeout(25000)});if(!r.ok)throw Error("Image endpoint returned "+r.status+". Check deployment and Firebase rules. Catalog not modified.");
    const served=new Uint8Array(await r.arrayBuffer());if(await hashImage(served)!==hash)throw Error("Image endpoint byte verification failed. Catalog not modified.");
   }
   cache.set(hash,url);
  }
  output.push(url);
 }
 return output;
}
