import {checkPhotoURL} from './internet-image-search.js?v=12';
export function incomingShare(params=new URLSearchParams(location.search)) {
 return [params.get('share_url'),params.get('share_text'),params.get('share_title')].filter(Boolean).join('\n').slice(0,10000);
}
export async function importSharedGallery(link,user) {
 if(!user)throw Error('Sign in as an administrator.');
 const token=await user.getIdToken();
 const r=await fetch('/api/import-shared-gallery',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({link,authorized:true}),signal:AbortSignal.timeout(65000)});
 let data;try{data=await r.json()}catch{throw Error('Share import API unavailable. Check Vercel deployment.')}
 if(!r.ok)throw Error(data.error||'Gallery import failed.');
 if(!Array.isArray(data.images)||data.images.length!==data.count||!data.count||data.images.some(x=>typeof x!=='string'||!/^https:\/\//i.test(x)))throw Error('Gallery is incomplete or invalid. Nothing changed.');
 // Do not save some images and silently miss the rest.
 const checks=await Promise.all(data.images.map(checkPhotoURL));
 if(checks.some(ok=>!ok))throw Error('Only '+checks.filter(Boolean).length+' of '+data.count+' gallery URLs load. No partial gallery was saved.');
 return data;
}
