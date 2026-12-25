import {initializeApp} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import {getDatabase,ref,get,set,update,onValue,remove,push} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-database.js";
import {getAuth,onAuthStateChanged,signInWithEmailAndPassword,createUserWithEmailAndPassword,signOut,sendEmailVerification,sendPasswordResetEmail,setPersistence,browserSessionPersistence} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
const config={apiKey:"AIzaSyB1tLRHl8-PoQ6J0dPKPjH-3UTBsAmMz2Q",authDomain:"anandi-store.firebaseapp.com",databaseURL:"https://anandi-store-default-rtdb.firebaseio.com",projectId:"anandi-store",storageBucket:"anandi-store.firebasestorage.app",messagingSenderId:"425386150717",appId:"1:425386150717:web:b045c9ca40b82f79a1d354"};
export {config,initializeApp,getDatabase,ref,get,set,update,onValue,remove,push,getAuth,onAuthStateChanged,signInWithEmailAndPassword,createUserWithEmailAndPassword,signOut,sendEmailVerification,sendPasswordResetEmail,setPersistence,browserSessionPersistence};
export const $=id=>document.getElementById(id);
export const obj=v=>v&&typeof v==="object"?v:{};
export const entries=v=>Object.entries(obj(v));
export const money=v=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR"}).format(Number(v)||0);
export const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=String(text);if(cls)e.className=cls;return e};
export function btn(text,fn,cls="btn"){const b=el("button",text,cls);b.type="button";b.onclick=fn;return b}
export const safeImage=s=>typeof s==="string"&&(/^data:image\/(?:png|jpeg|webp|gif);base64,/i.test(s)||/^https:\/\//i.test(s)||/^assets\/[a-z0-9._-]+$/i.test(s))?s:"";
export const photos=p=>Object.values(obj(p.images)).filter(safeImage).concat(safeImage(p.image)?[p.image]:[]).filter((v,i,a)=>a.indexOf(v)===i);
export function pic(src,alt="",cls=""){const i=el("img",undefined,cls);i.alt=alt;i.loading="lazy";if(safeImage(src))i.src=src;return i}
export const storage=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}};
export const saveLocal=(key,v)=>{try{localStorage.setItem(key,JSON.stringify(v))}catch{}};
export const pinRate=(pin,cfg)=>/^[1-9]\d{5}$/.test(pin)?(Number.isFinite(Number(cfg?.pincodes?.[pin]))&&cfg?.pincodes?.[pin]!==undefined?Math.max(0,Number(cfg.pincodes[pin])):pin.startsWith("110")?Math.max(0,Number(cfg?.delhiRate??40)):Math.max(0,Number(cfg?.otherRate??80))):null;
export const discount=(code,subtotal,coupons)=>{const c=obj(obj(coupons)[String(code||"").trim().toUpperCase()]);if(c.active!==true||subtotal<Number(c.min||0)||c.expires&&Date.now()>Number(c.expires))return 0;const n=c.type==="fixed"?Number(c.amount):subtotal*Number(c.amount)/100;return Math.max(0,Math.min(subtotal,Number.isFinite(n)?Math.round(n*100)/100:0))};
export const statuses=["Requested","Confirmed","Packed","Shipped","Out for delivery","Delivered","Cancelled","Returned"];
export const defaultPhotos=["assets/car-charger.webp","assets/wireless-charger.webp","assets/otg.webp","assets/stylus.webp","assets/heart-earrings.webp"];
export function printPage(title,lines){const w=window.open("","_blank","width=800,height=700");if(!w)return alert("Allow pop-ups to print.");const d=w.document;d.title=title;const main=d.createElement("main");main.style.cssText="font:16px system-ui;padding:35px;white-space:pre-wrap";const h=d.createElement("h1");h.textContent=title;main.append(h);lines.forEach(line=>{const p=d.createElement("p");p.textContent=String(line);main.append(p)});d.body.append(main);w.print()}
