import {getFirebaseProjectConfig} from "../server/photo-project-config.mjs";
import {createHash} from "node:crypto";
let configPromise=null;
function dbConfig(){if(!configPromise)configPromise=getFirebaseProjectConfig().catch(e=>{configPromise=null;throw e});return configPromise}
export function decodeStoredImage(data){
 if(typeof data!=="string"||data.length>5400000)throw Error("Invalid media record");
 const match=/^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/]+={0,2})$/i.exec(data);
 if(!match)throw Error("Invalid media record");
 const body=Buffer.from(match[2],"base64"),type=match[1].toLowerCase();
 if(!body.length||body.length>4000000)throw Error("Invalid media size");
 const valid=(type==="image/jpeg"&&body[0]===255&&body[1]===216&&body[2]===255)||(type==="image/png"&&body.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))||(type==="image/webp"&&body.toString("ascii",0,4)==="RIFF"&&body.toString("ascii",8,12)==="WEBP")||(type==="image/gif"&&/^GIF8[79]a/.test(body.toString("ascii",0,6)));
 if(!valid)throw Error("Invalid image format");
 return {body,type};
}
export default async function handler(req,res){
 res.setHeader("Cache-Control","no-store");
 res.setHeader("X-Content-Type-Options","nosniff");
 if(req.method!=="GET"&&req.method!=="HEAD"){res.setHeader("Allow","GET, HEAD");return res.status(405).end()}
 const key=req.query?.key,size=req.query?.size;
 if(typeof key!=="string"||!/^[a-f0-9]{64}$/.test(key)||(size!==undefined&&size!=="thumb"))return res.status(400).end("Invalid photo");
 try{
  const {db}=await dbConfig();
  async function read(part){const url=new URL("/productMedia/"+key+"/"+part+".json",db.origin);const r=await fetch(url,{redirect:"error",signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error("Media unavailable");return r.json()}
  let data=size==="thumb"?await read("thumb"):null,original=!data;
  if(original)data=await read("original");
  if(!data)return res.status(404).end("Photo not found");
  const {body,type}=decodeStoredImage(data);
  if(original&&createHash("sha256").update(body).digest("hex")!==key)throw Error("Media integrity check failed");
  res.setHeader("Content-Type",type);res.setHeader("Content-Length",String(body.length));res.setHeader("Cache-Control","public, max-age=86400, s-maxage=2592000, stale-while-revalidate=86400");
  res.setHeader("ETag",'"'+createHash("sha256").update(body).digest("hex")+'"');
  return res.status(200).end(req.method==="HEAD"?undefined:body);
 }catch{return res.status(503).end("Photo service temporarily unavailable")}
}
