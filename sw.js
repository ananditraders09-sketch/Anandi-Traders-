const CACHE="anandi-shell-v17";
const STATIC=["./store.js?v=17","./admin.js?v=15","./fast-media.js?v=15","./assets/car-charger.webp","./assets/wireless-charger.webp","./assets/otg.webp","./assets/stylus.webp","./assets/heart-earrings.webp","./assets/icon-192.png","./assets/icon-512.png"];
const FRESH=["./","./index.html","./style.css","./shared.js","./manifest.webmanifest"];
self.addEventListener("install",event=>event.waitUntil((async()=>{const c=await caches.open(CACHE);await Promise.allSettled([...STATIC,...FRESH].map(url=>c.add(new Request(url,{cache:"reload"}))));await self.skipWaiting()})()));
self.addEventListener("activate",event=>event.waitUntil((async()=>{await Promise.all((await caches.keys()).filter(k=>k.startsWith("anandi-shell-")&&k!==CACHE).map(k=>caches.delete(k)));await self.clients.claim()})()));
const exact=list=>new Set(list.map(x=>new URL(x,self.registration.scope).href));
const staticURLs=exact(STATIC),freshURLs=exact(FRESH);
self.addEventListener("fetch",event=>{const r=event.request;if(r.method!=="GET"||new URL(r.url).origin!==location.origin)return;
if(staticURLs.has(r.url)){event.respondWith((async()=>{const c=await caches.open(CACHE),hit=await c.match(r);if(hit)return hit;const response=await fetch(r);if(response.ok)await c.put(r,response.clone());return response})());return}
if(freshURLs.has(r.url))event.respondWith((async()=>{const c=await caches.open(CACHE);try{const response=await fetch(r,{cache:"no-cache"});if(response.ok)await c.put(r,response.clone());return response}catch{return await c.match(r)||Response.error()}})());
});
