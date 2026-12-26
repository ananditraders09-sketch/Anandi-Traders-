import {readFile} from 'node:fs/promises';

// The web config is already public in the site's own shared.js. Never accept
// it from a browser request, and never evaluate JavaScript or read credentials
// from another project's origin.
const PRODUCTION_CONFIG_URL='https://anandi-traders-zeta.vercel.app/shared.js';
function readLiteral(source,name){
 const expression=new RegExp('(?:^|[,\\{\\s])(?:'+name+'|["\\\']'+name+'["\\\'])\\s*:\\s*(["\\\'])([^"\\\'\\r\\n]+)\\1');
 return expression.exec(source)?.[2]?.trim()||'';
}
function validate(key,base){
 if(typeof key!=='string'||!/^[A-Za-z0-9_-]{10,200}$/.test(key))throw Error('Missing or invalid public Firebase web API key');
 const db=new URL(base);
 if(db.protocol!=='https:'||db.username||db.password||db.port||db.search||db.hash||!['','/'].includes(db.pathname)||!/(?:\.firebaseio\.com|\.firebasedatabase\.app)$/.test(db.hostname))
  throw Error('Missing or invalid Firebase realtime database URL');
 return {key,db};
}
export function parseFirebaseConfig(source){
 return validate(readLiteral(source,'apiKey'),readLiteral(source,'databaseURL'));
}
export async function getFirebaseProjectConfig({read=()=>readFile(new URL('../shared.js',import.meta.url),'utf8'),fetcher=fetch,env=process.env}={}){
 // Prefer the shared.js from THIS deployment, if Vercel packages it.
 try{return parseFirebaseConfig(await read())}catch{}
 // If static files are not packaged into the function, use the known
 // Anandi Traders production origin (not Host headers or user-supplied URLs).
 try{
  const r=await fetcher(PRODUCTION_CONFIG_URL,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(7000)});
  if(!r.ok)throw Error('Production shared.js unavailable');
  const source=await r.text();
  if(source.length>250000)throw Error('Unexpected config file size');
  return parseFirebaseConfig(source);
 }catch{}
 // Existing environment variables are still supported as a fallback.
 try{return validate(env.FIREBASE_WEB_API_KEY,env.FIREBASE_DATABASE_URL)}catch{}
 throw Object.assign(Error('Could not read the current Firebase config from shared.js. Check that shared.js has apiKey and databaseURL. No inventory changes occurred.'),{status:503});
}
