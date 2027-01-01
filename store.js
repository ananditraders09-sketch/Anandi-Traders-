import {marketplaceDestination} from "./purchase-routing.js?v=24";
import {thumbnailURL} from "./fast-media.js?v=15";
import {config,initializeApp,getDatabase,ref,get,set,push,onValue,getAuth,onAuthStateChanged,signInWithEmailAndPassword,createUserWithEmailAndPassword,signOut,sendEmailVerification,sendPasswordResetEmail,$,el,btn,obj,entries,money,photos,pic,safeImage,storage,saveLocal,pinRate,discount,statuses,defaultPhotos,printPage} from "./shared.js";
import {updateProfile,GoogleAuthProvider,signInWithPopup} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
// Order writes still use the customer's existing Firebase permissions.
async function submitOrderWithAlert(r,customer,order){
 let response;
 try{
  const jwt=await customer.getIdToken();
  response=await fetch("/api/create-order",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+jwt},body:JSON.stringify({orderId:r.key,order}),keepalive:true,signal:AbortSignal.timeout(30000)});
  if(response.ok){const result=await response.json();if(result.saved===true)return;}
 }catch{}
 if(response&&response.status>=400&&response.status<500&&response.status!==404&&response.status!==405){
  if((await get(r)).exists())return;
  throw Error("Order rejected");
 }
 // If the server is unavailable, retain ordering. This fallback cannot guarantee a push.
 if((await get(r)).exists())return;
 try{await set(r,order)}catch(e){if(!(await get(r)).exists())throw e;}
}

const app=initializeApp(config,"customer"),db=getDatabase(app),auth=getAuth(app);
let products={},extras={},settings={},configStore={},reviews={},social={},cats=[],category="",user=null,myOrders={},myRequests={},orderStops=[],bannerIndex=0,loaded=false,openedShared=false,extrasReady=false;
let cart=storage("anandi-cart",[]),wish=storage("anandi-wishlist",[]),recent=storage("anandi-recent",[]),comparisons=storage("anandi-compare",[]),coupon="",pin="",toastTimer,cartBusy=false;
if(!Array.isArray(cart))cart=[];cart=cart.filter(x=>typeof x?.id==="string"&&Number.isInteger(x.qty)&&x.qty>0&&x.qty<=99).slice(0,100);
for(const [key,val] of [["wish",wish],["recent",recent],["compare",comparisons]])if(!Array.isArray(val)){if(key==="wish")wish=[];else if(key==="recent")recent=[];else comparisons=[]}
const notify=t=>{$("toast").textContent=t;$("toast").hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$("toast").hidden=true,3500)};
function show(id,title){const d=$(id);d.replaceChildren();const h=el("div",undefined,"modal-head");h.append(el("h2",title),btn("×",()=>d.close(),"close"));d.append(h);if(!d.open)d.showModal();return d}
function field(label,type="text",value="",required=false){const w=el("label",label),e=el(type==="textarea"?"textarea":"input");if(type!=="textarea")e.type=type;e.className="field";e.value=value;e.required=required;w.append(e);return [w,e]}
function action(text,fn,cls="secondary"){return btn(text,fn,cls)}
function watch(path,callback){return onValue(ref(db,path),s=>callback(s.val()),()=>{if(path==="catalog")catalogReadFailed()})}
function getProduct(id){const p=Object.prototype.hasOwnProperty.call(products,id)?products[id]:null;return p?.name&&Number.isFinite(Number(p.price))&&Number(p.price)>=0&&extras[id]?.hidden!==true?{...p,id,price:Number(p.price)}:undefined}
function items(){return Object.keys(products).map(getProduct).filter(Boolean)}
const PAGE_SIZE=24;let pageLimit=PAGE_SIZE,filterKey="",renderFrame=0,searchTimer,catalogError=false;
function scheduleRender(){if(renderFrame)return;renderFrame=requestAnimationFrame(()=>{renderFrame=0;render()})}
function coverPhoto(p){for(const src of Object.values(obj(p.images)))if(safeImage(src))return src;return safeImage(p.image)||""}
function cardPhoto(src,name){const img=pic(thumbnailURL(src),name,"product-photo");img.decoding="async";img.width=320;img.height=205;return img}
let pendingCartAction=null,checkoutDraft={name:"",phone:"",address:""};
function requireLogin(next){if(user&&auth.currentUser?.uid===user.uid)return true;pendingCartAction=next;showAccount("login");notify("Please sign in to continue.");return false}
function finishLogin(){accountMode="login";const next=pendingCartAction;pendingCartAction=null;if(next&&user&&auth.currentUser?.uid===user.uid){$("account-dialog").close();if(next.kind==="cart")showCart();else add(next.id,next.variant,next.buy)}else showAccount()}

function score(id){const r=Object.values(obj(reviews[id])).filter(x=>Number.isInteger(x?.rating)&&x.rating>=1&&x.rating<=5);return {n:r.length,avg:r.length?r.reduce((s,x)=>s+x.rating,0)/r.length:0}}
const ratingText=id=>{const r=score(id);return r.n?r.avg.toFixed(1)+" ★ ("+r.n+" reviews)":"No reviews yet"};
function price(p){const x=el("div",undefined,"price-line");x.append(el("span",money(p.price),"price"),el("span","+ Shipping extra, based on location","shipping"));return x}
function variants(id){return Object.values(obj(extras[id]?.variants)).filter(v=>typeof v==="string"&&v.trim()&&v.length<=150).slice(0,50)}
function stock(p){return p.stock===undefined||p.stock===null?Infinity:Math.max(0,Number(p.stock)||0)}
function save(){saveLocal("anandi-cart",cart);saveLocal("anandi-wishlist",wish);saveLocal("anandi-recent",recent);saveLocal("anandi-compare",comparisons);$("cart").textContent="Cart "+cart.reduce((n,x)=>n+x.qty,0);$("wishlist").textContent="♥ "+wish.length;$("compare").textContent="Compare "+comparisons.length}
function toggleWish(id){if(!getProduct(id))return notify("Product unavailable.");wish=wish.includes(id)?wish.filter(x=>x!==id):[id,...wish].slice(0,100);save();render();if($("list-dialog").open)showWishlist();notify(wish.includes(id)?"Added to wishlist":"Removed from wishlist")}
function toggleCompare(id){if(!getProduct(id))return notify("Product unavailable.");if(comparisons.includes(id))comparisons=comparisons.filter(x=>x!==id);else if(comparisons.length<3)comparisons.push(id);else return notify("Compare up to three products.");save();render();notify("Comparison updated")}
function destination(id){return marketplaceDestination(extras[id])}
function routeMarketplace(id){
 if(!extrasReady){notify("Loading purchase options. Please try again.");return true}
 const dest=destination(id);if(!dest)return false;
 if(!dest.url){notify("Marketplace listing is not available. Please contact the store.");return true}
 location.assign(dest.url);return true;
}
function pruneMarketplaceCart(){
 if(!extrasReady)return;
 const old=cart.length;cart=cart.filter(x=>!destination(x.id));
 if(old!==cart.length){save();if($("cart-dialog")?.open){$("cart-dialog").close();notify("Items now sold on a marketplace were removed from checkout.")}}
}
function openSharedProduct(){
 if(!loaded||!extrasReady||openedShared)return;
 const id=new URLSearchParams(location.search).get("product");
 if(id){openedShared=true;if(getProduct(id))openProduct(id);else notify("This product is no longer available.")}
}
function add(id,variant="",buy=false){const p=getProduct(id);if(!p)return notify("Product unavailable.");if(routeMarketplace(id))return;if(!requireLogin({kind:"add",id,variant,buy}))return;if(variants(id).length&&!variants(id).includes(variant))return openProduct(id);const line=cart.find(x=>x.id===id&&(x.variant||"")===variant);const quantity=cart.filter(x=>x.id===id).reduce((n,x)=>n+x.qty,0);if(quantity>=stock(p)||quantity>=99)return notify("Stock or quantity limit reached.");if(line)line.qty++;else cart.push({id,variant,qty:1});save();if(buy){$("detail").close();showCart()}else notify("Added to cart")}
function productCard(p,compact=false){const dest=destination(p.id),a=el("article",undefined,"card"),b=btn("",()=>openProduct(p.id),"photo-btn");if(dest){a.style.cursor="pointer";a.addEventListener("click",e=>{if(!e.target.closest("button,a,input,select"))openProduct(p.id)})}b.append(cardPhoto(coverPhoto(p),p.name));a.append(b,btn(wish.includes(p.id)?"♥":"♡",()=>toggleWish(p.id),"heart"));const info=el("div",undefined,"info");info.append(el("div",p.cat||"Product","small"),el("h3",p.name),el("div",ratingText(p.id),"rating"),dest?el("div",money(p.price),"price"):price(p));if(!dest&&Number(p.mrp)>p.price)info.append(el("span",money(p.mrp),"mrp"),el("span","  "+Math.round(100*(1-p.price/p.mrp))+"% OFF","stock"));if(dest){const actions=el("div",undefined,"actions"),open=btn("Buy on "+dest.name,()=>openProduct(p.id));actions.append(open);if(!dest.url)open.disabled=true;info.append(el("p","Price and availability on "+dest.name,"small"),actions);if(!compact)info.append(action("Share",()=>shareProduct(p),"ghost"))}else if(!compact){info.append(el("p",stock(p)>0?"In stock":"Out of stock","small"));const actions=el("div",undefined,"actions"),addBtn=action("Add to Cart",()=>add(p.id));addBtn.disabled=stock(p)<=0;actions.append(addBtn,btn("Buy Now",()=>add(p.id,"",true)));actions.lastChild.disabled=stock(p)<=0;info.append(actions);const more=el("div",undefined,"actions");more.append(action(comparisons.includes(p.id)?"✓ Compare":"Compare",()=>toggleCompare(p.id),"ghost"),action("Share",()=>shareProduct(p),"ghost"));info.append(more)}a.append(info);return a}
function renderBanner(){const custom=Object.values(obj(configStore.banners)).filter(b=>b?.active!==false&&safeImage(b?.image));const slides=[{photos:defaultPhotos},...custom.filter(b=>!b.category).map(b=>({photos:[b.image]}))];bannerIndex=(bannerIndex+slides.length)%slides.length;const a=$("hero-photos");a.replaceChildren();a.classList.toggle("five",slides[bannerIndex].photos.length===5);a.style.gridTemplateColumns=slides[bannerIndex].photos.length===1?"1fr":"";slides[bannerIndex].photos.forEach((src,i)=>{const im=pic(src,["Car charger","Wireless charger","3-in-1 OTG","Stylus pen","Pink heart-shaped stud earrings box"][i]||"Store offer");if(slides[bannerIndex].photos.length===1){im.style.height="250px";im.style.transform="none"}a.append(im)});$("hero-controls").hidden=slides.length<2}
function shelf(title,arr,limit=8){if(!arr.length)return null;const section=el("section"),row=el("div",undefined,"shelf");section.append(el("h2",title,"section-title"),row);arr.slice(0,limit).forEach(p=>row.append(productCard(p,true)));return section}
function trendingProducts(list,metadata){return list.filter(p=>metadata[p.id]?.trending===true)}
function renderTrending(list,filtered){
 const box=$("trending-products");if(!box)return;
 box.replaceChildren();
 const products=filtered?[]:trendingProducts(list,extras);
 box.hidden=!products.length;
 if(products.length){const section=shelf("Trending Products",products,24);box.append(section);let shown=Math.min(24,products.length);if(shown<products.length){const more=btn("More trending products",()=>{const row=section.querySelector(".shelf");products.slice(shown,shown+24).forEach(p=>row.append(productCard(p,true)));shown+=24;more.hidden=shown>=products.length},"ghost");box.append(more)}}
}
// A category search is a temporary category selection, not a permanent filter.
const searchNorm = value => String(value ?? "").toLowerCase().trim().replace(/\s+/g," ");
function categoryForQuery(query, listCats){
 const q=searchNorm(query);if(!q)return "";
 const named=listCats.filter(Boolean);
 const exact=named.find(c=>searchNorm(c)===q);if(exact)return exact;
 const prefixes=q.length>=3?named.filter(c=>searchNorm(c).startsWith(q)):[];
 return prefixes.length===1?prefixes[0]:"";
}
let lastFilterCategory=null;
function render(){
 const all=items();
 const listCats=["",...new Set(cats.concat(all.map(p=>p.cat).filter(Boolean)))];
 if(!listCats.includes(category))category="";
 const q=searchNorm($("search").value), searchedCategory=categoryForQuery(q,listCats);
 const activeCategory=searchedCategory||category;
 $("categories").replaceChildren(...listCats.map(c=>btn(c||"All Products",()=>{
   category=c;$("search").value="";$("subcat").value="";render();
 },"chip"+(c===activeCategory?" active":""))));
 const old=lastFilterCategory===activeCategory?$("subcat").value:"";
 lastFilterCategory=activeCategory;
 $("subcat").replaceChildren(new Option("All subcategories",""),...[...new Set(all.filter(p=>!activeCategory||p.cat===activeCategory).map(p=>p.subCat).filter(Boolean))].map(s=>new Option(s,s)));
 if([...$("subcat").options].some(x=>x.value===old))$("subcat").value=old;
 const subcat=$("subcat").value;
 const filtered=Boolean(activeCategory||q||subcat);
 let list=all.filter(p=>(!activeCategory||p.cat===activeCategory)&&(!subcat||p.subCat===subcat)&&
   (searchedCategory||!q||searchNorm([p.name,p.desc,p.cat,p.subCat,p.sku].join(" ")).includes(q)));
 const sort=$("sort").value;
 list.sort((a,b)=>sort==="low"?a.price-b.price:sort==="high"?b.price-a.price:sort==="name"?a.name.localeCompare(b.name):sort==="rating"?score(b.id).avg-score(a.id).avg:(b.createdAt||0)-(a.createdAt||0));
 renderTrending(list,filtered);
 $("catalog-title").textContent=activeCategory||subcat||(q?"Search results":"All Products");
 const key=JSON.stringify([activeCategory,subcat,q,sort]);if(key!==filterKey){filterKey=key;pageLimit=PAGE_SIZE}
$("count").textContent=catalogError?"Could not load catalogue. Refresh to retry.":loaded?list.length+" products":"Loading products…";
const grid=$("products"),page=list.slice(0,pageLimit);const fragment=document.createDocumentFragment();page.forEach((p,i)=>{const card=productCard(p);if(i<4){const img=card.querySelector(".product-photo");if(img){img.loading="eager";img.fetchPriority="high"}}fragment.append(card)});grid.replaceChildren(fragment);
if(!list.length)grid.append(el("p",catalogError?"The catalogue is temporarily unavailable.":loaded?"No matching products.":"Loading products…","empty"));
const more=$("load-more");more.hidden=page.length>=list.length;more.textContent="Load more products ("+page.length+" of "+list.length+")";more.onclick=()=>{const next=list.slice(pageLimit,pageLimit+PAGE_SIZE);pageLimit+=PAGE_SIZE;const f=document.createDocumentFragment();next.forEach(p=>f.append(productCard(p)));grid.append(f);more.hidden=pageLimit>=list.length;more.textContent="Load more products ("+Math.min(pageLimit,list.length)+" of "+list.length+")"};
const cb=$("category-banner");cb.replaceChildren();cb.hidden=!activeCategory;if(activeCategory){const b=el("div",undefined,"category-banner");b.append(el("h2",activeCategory));const custom=Object.values(obj(configStore.banners)).find(x=>x.category===activeCategory&&x.active!==false);const src=custom?.image||coverPhoto(list[0]||{});if(safeImage(src))b.append(pic(thumbnailURL(src),activeCategory));cb.append(b)}const shelves=$("shelves");shelves.replaceChildren();if(!filtered){const blocks=[shelf("New Arrivals",[...all].sort((a,b)=>(b.createdAt||0)-(a.createdAt||0))),shelf("Best Sellers",all.filter(p=>extras[p.id]?.bestSeller)),shelf("Deal of the Day",all.filter(p=>extras[p.id]?.deal&&(!extras[p.id].dealUntil||extras[p.id].dealUntil>Date.now()))),shelf("Recently Viewed",recent.map(getProduct).filter(Boolean))];blocks.filter(Boolean).forEach(n=>shelves.append(n))}save()}
function shareProduct(p){const url=new URL("./",location.href);url.searchParams.set("product",p.id);const d=show("list-dialog","Share product");const input=el("input");input.className="field";input.value=url.href;input.readOnly=true;d.append(el("p",p.name),input,btn("Copy link",async()=>{try{await navigator.clipboard.writeText(url.href);notify("Link copied")}catch{input.select()}}),action("Share to apps",async()=>{if(navigator.share)try{await navigator.share({title:p.name,url:url.href})}catch{}else notify("Copy the link to share.")}),action("WhatsApp",()=>window.open("https://wa.me/?text="+encodeURIComponent(p.name+" "+url.href),"_blank","noopener,noreferrer")),action("Facebook",()=>window.open("https://www.facebook.com/sharer/sharer.php?u="+encodeURIComponent(url.href),"_blank","noopener,noreferrer")))}
function openProduct(id){const p=getProduct(id);if(!p)return;if(routeMarketplace(id))return;recent=[id,...recent.filter(x=>x!==id)].slice(0,12);save();const d=show("detail","Product Details");d.dataset.productId=id;const layout=el("div",undefined,"detail"),media=el("div"),list=photos(p),main=pic(list[0],p.name,"detail-main");main.onclick=()=>{const z=show("zoom","Image zoom");const img=pic(main.getAttribute("src"),p.name,"zoom-img");z.append(img)};media.append(main);const thumbs=el("div",undefined,"thumbs");list.forEach(s=>{const b=btn("",()=>main.src=s,"ghost");b.append(pic(thumbnailURL(s),p.name));thumbs.append(b)});media.append(thumbs);if(/^https:\/\/(www\.)?(youtube\.com|youtu\.be)\//.test(p.video||"")){const a=el("a","Watch product video");a.href=p.video;a.target="_blank";a.rel="noopener noreferrer";media.append(a)}const info=el("div");info.append(el("div",p.cat||"","small"),el("h2",p.name),el("div",ratingText(id),"rating"),price(p));if(Number(p.mrp)>p.price)info.append(el("p",money(p.mrp),"mrp"),el("p",Math.round(100*(1-p.price/p.mrp))+"% OFF","stock"));info.append(el("p",stock(p)>0?"● In stock":"Out of stock","stock"),el("p",p.desc||""));const v=el("select");v.className="field";const opts=variants(id);if(opts.length){v.append(new Option("Choose variant",""),...opts.map(x=>new Option(x,x)));info.append(el("label","Variant"),v)}const row=el("div",undefined,"inline"),pinInput=el("input");pinInput.placeholder="6-digit PIN code";pinInput.maxLength=6;pinInput.inputMode="numeric";pinInput.value=pin;const result=el("p","","small");row.append(pinInput,btn("Check",()=>{const rate=pinRate(pinInput.value.trim(),configStore);if(rate===null)return result.textContent="Enter a valid 6-digit PIN code.";pin=pinInput.value.trim();result.textContent="Estimated delivery: "+money(rate)+" · serviceability and final charge confirmed by store."}));info.append(el("label","Delivery estimate"),row,result);const actions=el("div",undefined,"actions");const buy=btn("Buy Now",()=>{if(opts.length&&!v.value)return notify("Choose a variant");add(id,v.value,true)}),ac=action("Add to Cart",()=>{if(opts.length&&!v.value)return notify("Choose a variant");add(id,v.value)});ac.disabled=buy.disabled=stock(p)<=0;actions.append(ac,buy,action(wish.includes(id)?"♥ Saved":"♡ Wishlist",()=>toggleWish(id)),action("Share",()=>shareProduct(p)));info.append(actions);layout.append(media,info);d.append(layout);const rv=el("section",undefined,"panel");renderReviews(rv,p);d.append(rv);const related=shelf("Related Products",items().filter(x=>x.id!==id&&x.cat===p.cat));if(related)d.append(related)}
function renderReviews(container,p){container.replaceChildren(el("h3","Ratings & Reviews"),el("p",ratingText(p.id),"rating"));Object.values(obj(reviews[p.id])).slice(0,50).forEach(r=>{const x=el("div",undefined,"review");x.append(el("strong",r.rating+" / 5 ★"),el("p",r.text||""));container.append(x)});if(!user?.emailVerified){container.append(btn("Sign in / verify email to review",showAccount,"secondary"));return}const rating=el("select");for(let i=5;i>=1;i--)rating.append(new Option(i+" stars",i));const text=el("textarea");text.placeholder="Review the product (no personal details)";text.maxLength=500;container.append(rating,text,btn("Submit review for approval",async()=>{if(!text.value.trim())return notify("Write a review.");try{await set(ref(db,"reviewSubmissions/"+p.id+"/"+user.uid),{rating:Number(rating.value),text:text.value.trim(),createdAt:Date.now()});notify("Review submitted for moderation.");text.value=""}catch{notify("Review could not be submitted. Check rules and email verification.")}}))}
function showWishlist(){const d=show("list-dialog","Your Wishlist");const grid=el("div",undefined,"grid");wish.map(getProduct).filter(Boolean).forEach(p=>grid.append(productCard(p)));d.append(grid);if(!grid.children.length)d.append(el("p","Your wishlist is empty.","empty"))}
function showCompare(){const d=show("list-dialog","Compare products"),list=comparisons.map(getProduct).filter(Boolean);if(!list.length)return d.append(el("p","Use Compare on product cards.","empty"));const box=el("div",undefined,"scroll"),table=el("table",undefined,"compare-table");for(const [label,extract] of [["Product",p=>p.name],["Image",p=>pic(photos(p)[0],p.name)],["Price",p=>money(p.price)],["MRP",p=>money(p.mrp)],["Rating",p=>ratingText(p.id)],["Stock",p=>stock(p)>0?"Available":"Out of stock"],["Description",p=>p.desc||"—"],["Action",p=>btn("Remove",()=>{toggleCompare(p.id);showCompare()},"ghost")]]){const tr=el("tr");tr.append(el("th",label));list.forEach(p=>{const td=el("td"),v=extract(p);if(v instanceof Node)td.append(v);else td.textContent=v;tr.append(td)});table.append(tr)}box.append(table);d.append(box)}
function orderLines(){return cart.map(x=>({...x,p:getProduct(x.id)})).filter(x=>x.p&&!destination(x.id))}
function showCart(){if(!extrasReady)return notify("Loading purchase options. Please try again.");pruneMarketplaceCart();if(!requireLogin({kind:"cart"}))return;const d=show("cart-dialog","Shopping Cart & Checkout"),lines=orderLines();if(!lines.length)return d.append(el("p","Cart is empty.","empty"));for(const x of lines){const row=el("div",undefined,"item"),info=el("div",undefined,"grow");info.append(el("strong",x.p.name),el("div",x.variant||""),el("div",money(x.p.price*x.qty)));row.append(pic(thumbnailURL(photos(x.p)[0]),x.p.name),info,action("−",()=>{if(!requireLogin({kind:"cart"})){d.close();return}const z=cart.find(z=>z.id===x.id&&z.variant===x.variant);if(--z.qty<=0)cart=cart.filter(a=>a!==z);save();showCart()}),el("span",x.qty),action("+",()=>{add(x.id,x.variant);showCart()}));d.append(row)}const subtotal=lines.reduce((s,x)=>s+x.p.price*x.qty,0);const [pl,pi]=field("Delivery PIN code","text",pin,true);pi.pattern="[1-9][0-9]{5}";pi.maxLength=6;pi.inputMode="numeric";pi.autocomplete="postal-code";pi.placeholder="Enter 6-digit PIN code";const [cl,ci]=field("Coupon code","text",coupon);const [nl,ni]=field("Full name","text",checkoutDraft.name||user?.displayName||"",true),[tl,ti]=field("Phone number","tel",checkoutDraft.phone,true),[al,ai]=field("Delivery address","textarea",checkoutDraft.address,true);ni.autocomplete="name";ti.autocomplete="tel-national";ai.autocomplete="street-address";ni.oninput=ti.oninput=ai.oninput=()=>{checkoutDraft={name:ni.value,phone:ti.value,address:ai.value}};ti.pattern="[0-9]{10}";ni.maxLength=100;ti.maxLength=10;ai.maxLength=500;const summary=el("div",undefined,"panel");const f=el("form");f.append(el("h3","Delivery details"),pl,nl,tl,al,cl,summary);function totals(){pin=pi.value.trim();coupon=ci.value.trim().toUpperCase();const rate=pinRate(pin,configStore),off=discount(coupon,subtotal,configStore.coupons);summary.replaceChildren(el("p","Subtotal: "+money(subtotal)),el("p","Coupon discount: "+money(off)+(coupon&&!off?" (not applicable)":"")),el("p","Estimated delivery: "+(rate===null?"Enter PIN":money(rate))),el("strong",rate===null?"Enter PIN code to calculate total":"Estimated total: "+money(subtotal-off+rate)),el("p","Final price and serviceability are confirmed by the store.","small"))}pi.oninput=()=>{pi.value=pi.value.replace(/[^0-9]/g,"").slice(0,6);totals()};ci.oninput=totals;totals();const submit=el("button","Request Order","btn");submit.type="submit";f.append(submit,action("Request on WhatsApp",()=>{if(!user||auth.currentUser?.uid!==user.uid){d.close();requireLogin({kind:"cart"});return}if(!extrasReady||lines.some(x=>destination(x.id))){pruneMarketplaceCart();return notify("Purchase options changed. Reopen your cart.")}if(!f.reportValidity())return;const rate=pinRate(pi.value,configStore);if(rate===null)return notify("Enter a valid PIN code.");const msg=["Order request",...lines.map(x=>x.p.name+" "+(x.variant||"")+" × "+x.qty), "PIN: "+pin,"Estimated delivery: "+money(rate),"Estimated total: "+money(subtotal-discount(coupon,subtotal,configStore.coupons)+(rate||0)),"Name: "+ni.value,"Phone: "+ti.value,"Address: "+ai.value].join("\n");sendWA(msg)}));f.onsubmit=async e=>{e.preventDefault();if(cartBusy)return;if(!user||auth.currentUser?.uid!==user.uid){d.close();requireLogin({kind:"cart"});return}if(!user.emailVerified)return showAccount();if(!extrasReady||lines.some(x=>destination(x.id))){pruneMarketplaceCart();return notify("Purchase options changed. Reopen your cart.")}if(lines.some(x=>!getProduct(x.id)||cart.filter(z=>z.id===x.id).reduce((n,z)=>n+z.qty,0)>stock(getProduct(x.id))))return notify("Not enough stock.");if(pinRate(pi.value,configStore)===null)return notify("Invalid PIN.");cartBusy=true;submit.disabled=true;try{const r=push(ref(db,"customerOrders/"+user.uid));await submitOrderWithAlert(r,user,{customer:ni.value.trim(),phone:ti.value.trim(),address:ai.value.trim(),pin:pi.value.trim(),coupon:coupon.slice(0,30),items:lines.map(x=>({id:x.id,variant:x.variant||"",qty:x.qty})),status:"Requested",createdAt:Date.now()});cart=[];checkoutDraft={name:"",phone:"",address:""};save();d.close();notify("Order request "+r.key+" received. Await store confirmation.");showAccount()}catch{notify("Order request failed. Check Firebase rules.")}finally{cartBusy=false;submit.disabled=false}};d.append(f)}
function sendWA(text){let n=String(settings.wa||social.whatsapp||"").replace(/\D/g,"");if(n.length===10)n="91"+n;if(!/^[1-9]\d{10,14}$/.test(n))return notify("Store WhatsApp not configured.");window.open("https://wa.me/"+n+"?text="+encodeURIComponent(text),"_blank","noopener,noreferrer")}
function authError(e){
 const code=String(e?.code||"");
 if(code.includes("too-many"))return "Too many attempts. Please try again later.";
 if(code.includes("unauthorized-domain"))return "This website domain is not authorised in Firebase.";
 if(code.includes("popup-blocked"))return "Allow pop-ups and try Google sign-in again.";
 if(code.includes("popup-closed"))return "Google sign-in was cancelled.";
 if(code.includes("account-exists-with-different-credential"))return "Use your existing login method for this email.";
 if(code.includes("weak-password"))return "Choose a stronger password.";
 if(code.includes("invalid-email"))return "Enter a valid email address.";
 if(code.includes("network-request-failed"))return "Connection failed. Check your internet and try again.";
 if(code.includes("operation-not-allowed"))return "This sign-in method is not enabled for this store.";
 return "Account request unsuccessful. Check your details or use Reset password.";
}
let accountMode="login",accountBusy=false;
async function googleLogin(button,message){
 if(accountBusy)return;
 accountBusy=true;button.disabled=true;message.textContent="";
 try{
  const provider=new GoogleAuthProvider();
  provider.setCustomParameters({prompt:"select_account"});
  const result=await signInWithPopup(auth,provider);
  user=result.user;finishLogin();
 }catch(e){message.textContent=authError(e)}
 finally{accountBusy=false;button.disabled=false}
}
function passwordField(label,autocomplete){
 const [wrap,input]=field(label,"password","",true);
 input.minLength=6;input.autocomplete=autocomplete;
 const toggle=btn("Show password",()=>{
  const shown=input.type==="text";
  input.type=shown?"password":"text";
  toggle.textContent=shown?"Show password":"Hide password";
 },"ghost");
 toggle.style.cssText="font-size:12px;padding:5px 9px;margin:-4px 0 10px";
 toggle.setAttribute("aria-label","Toggle "+label.toLowerCase()+" visibility");
 wrap.append(toggle);
 return [wrap,input];
}
function showAccount(mode){
 if(typeof mode==="string"&&["login","signup","reset"].includes(mode))accountMode=mode;
 const d=show("account-dialog",user?"My Account":accountMode==="signup"?"Create your account":accountMode==="reset"?"Reset password":"Welcome back");
 if(!user){
  if(pendingCartAction)d.append(el("p","Sign in or create an account to continue shopping.","notice"));
  const tabs=el("div",undefined,"actions");
  tabs.style.marginBottom="18px";
  tabs.append(btn("Login",()=>showAccount("login"),accountMode==="login"?"btn":"ghost"),btn("Create account",()=>showAccount("signup"),accountMode==="signup"?"btn":"ghost"));
  d.append(tabs);
  if(accountMode!=="reset"){
   const message=el("p","","small");message.setAttribute("role","alert");
   const google=btn("Continue with Google",()=>googleLogin(google,message),"ghost");
   google.style.cssText="width:100%;margin-bottom:8px";
   d.append(google,message,el("p","OR CONTINUE WITH EMAIL","small"));
  }
  const form=el("form"),message=el("p","","small");
  message.setAttribute("role","alert");message.style.color="var(--accent)";
  const [emailWrap,email]=field("Email address","email","",true);
  email.autocomplete="email";email.maxLength=254;email.placeholder="you@example.com";
  const button=el("button",accountMode==="signup"?"Create Account":accountMode==="reset"?"Send reset link":"Login","btn");
  button.type="submit";button.style.width="100%";
  let fullName,password,confirmation;
  if(accountMode==="signup"){
   const [nWrap,n]=field("Full name","text","",true);fullName=n;n.autocomplete="name";n.maxLength=100;n.placeholder="Enter your name";
   const [pw,p]=passwordField("Create password","new-password");password=p;p.placeholder="At least 6 characters";
   const [cw,c]=passwordField("Confirm password","new-password");confirmation=c;c.placeholder="Re-enter password";
   const clear=()=>{c.setCustomValidity("");message.textContent=""};p.oninput=c.oninput=clear;
   form.append(nWrap,emailWrap,pw,cw);
  }else if(accountMode==="reset"){
   form.append(el("p","Enter your account email. If an account exists, password reset instructions will be sent.","small"),emailWrap);
  }else{
   const [pw,p]=passwordField("Password","current-password");password=p;
   form.append(emailWrap,pw,btn("Forgot password?",()=>showAccount("reset"),"ghost"));
  }
  const submittedMode=accountMode;
  form.append(message,button);
  if(submittedMode==="signup")form.append(el("p","We will send a verification link to your email.","small"));
  if(submittedMode==="reset")form.append(btn("Back to Login",()=>showAccount("login"),"ghost"));
  form.onsubmit=async ev=>{
   ev.preventDefault();if(accountBusy)return;
   message.textContent="";
   if(submittedMode==="signup"){
    if(!fullName.value.trim()){message.textContent="Enter your full name.";fullName.focus();return}
    if(password.value!==confirmation.value){confirmation.setCustomValidity("Passwords do not match.");confirmation.reportValidity();message.textContent="Passwords do not match.";return}
   }
   if(!form.reportValidity())return;
   accountBusy=true;button.disabled=true;const original=button.textContent;button.textContent="Please wait…";
   try{
    if(submittedMode==="signup"){
     const credential=await createUserWithEmailAndPassword(auth,email.value.trim(),password.value);
     user=credential.user;
     try{await updateProfile(credential.user,{displayName:fullName.value.trim()})}catch{notify("Account created. Name could not be saved.")}
     try{await sendEmailVerification(credential.user);notify("Account created! Check your email for the verification link.")}
     catch{notify("Account created. Use Resend verification to try again.")}
     finishLogin();
    }else if(submittedMode==="reset"){
     await sendPasswordResetEmail(auth,email.value.trim());
     message.textContent="If the account exists, a reset link has been sent. Check your inbox and spam folder.";
    }else{
     const credential=await signInWithEmailAndPassword(auth,email.value.trim(),password.value);
     user=credential.user;finishLogin();
    }
   }catch(e){
    message.textContent=authError(e);
   }finally{accountBusy=false;button.disabled=false;button.textContent=original;}
  };
  d.append(form);return;
 }
 d.append(el("p",user.displayName?"Hello, "+user.displayName:"Signed in"),action("Log out",()=>{accountMode="login";pendingCartAction=null;checkoutDraft={name:"",phone:"",address:""};pin="";coupon="";cart=[];save();return signOut(auth)}));if(!user.emailVerified){d.append(el("p","Verify your email to place orders and review products."),btn("Resend verification",async()=>{try{await sendEmailVerification(user);notify("Verification sent")}catch{notify("Please wait before trying again")}}),action("I've verified my email",async()=>{try{await user.reload();await user.getIdToken(true);user=auth.currentUser;showAccount();if(!user?.emailVerified)notify("Email not verified yet. Open the verification link first.")}catch{notify("Unable to refresh verification. Try again.")}}));return}d.append(el("h3","Your Orders"));if(!Object.keys(myOrders).length)d.append(el("p","No orders yet.","small"));entries(myOrders).sort((a,b)=>(b[1].createdAt||0)-(a[1].createdAt||0)).forEach(([id,o])=>{const x=el("div",undefined,"panel");x.append(el("strong","Order "+id),el("p",o.status,"status"),el("p",new Date(o.createdAt||0).toLocaleDateString()),el("p",o.tracking||"Tracking not assigned yet."));if(o.total!==undefined)x.append(el("p","Confirmed total: "+money(o.total)));const stages=statuses.slice(0,6),i=stages.indexOf(o.status);if(i>=0)x.append(el("p",stages.map((s,j)=>(j<=i?"✓ ":"○ ")+s).join("  →  "),"small"));if(o.status==="Delivered"||o.status==="Confirmed"||o.status==="Packed"||o.status==="Shipped"||o.status==="Out for delivery")x.append(action("Print order summary",()=>printPage("Anandi Traders — Order "+id,[o.customer,...Object.values(obj(o.confirmedItems)).map(i=>i.name+" × "+i.qty+" "+money(i.price*i.qty)),"Total: "+money(o.total),"Status: "+o.status])));if(!["Cancelled","Returned"].includes(o.status))x.append(action(o.status==="Delivered"?"Request return":"Request cancellation",async()=>{if(!confirm("Submit this request to the store?"))return;try{await set(ref(db,"orderRequests/"+user.uid+"/"+id),{type:o.status==="Delivered"?"Return":"Cancel",createdAt:Date.now()});notify("Request sent for review.");}catch{notify("Unable to submit request.")}}));if(myRequests[id])x.append(el("p","Request: "+myRequests[id].type+" — "+(myRequests[id].decision||"Pending"),"small"));d.append(x)})}
onAuthStateChanged(auth,u=>{orderStops.forEach(s=>s());orderStops=[];user=u;myOrders={};myRequests={};$("account").textContent=u?"My Account":"Account";if(u){orderStops=[watch("customerOrders/"+u.uid,x=>{const old=myOrders;myOrders=obj(x);for(const [id,o] of entries(myOrders))if(old[id]&&old[id].status!==o.status)notify("Order "+id+" · "+o.status);if($("account-dialog").open)showAccount()}),watch("orderRequests/"+u.uid,x=>{myRequests=obj(x);if($("account-dialog").open)showAccount()})]}if($("account-dialog").open)showAccount()});
$("quote").onclick=()=>{const d=show("quote-dialog","Request a Quote"),[n,ni]=field("Name","text","",true),[r,ri]=field("Requirements","textarea","",true),f=el("form"),b=el("button","Send request on WhatsApp","btn");f.append(n,r,b);f.onsubmit=e=>{e.preventDefault();sendWA("Quote request\n"+ni.value+"\n"+ri.value)};d.append(f)};
function policyLinks(){const box=$("policies");box.replaceChildren();for(const [key,title] of [["privacy","Privacy Policy"],["returns","Return & Refund Policy"],["shipping","Shipping Policy"]])box.append(btn(title,()=>{const d=show("policy-dialog",title);d.append(el("p",configStore.policies?.[key]||"Please contact Anandi Traders for the current policy."))},"ghost"))}
$("year").textContent=new Date().getFullYear();$("theme").onclick=()=>{const dark=document.documentElement.dataset.theme!=="dark";document.documentElement.dataset.theme=dark?"dark":"light";saveLocal("anandi-theme",dark?"dark":"light");$("theme").textContent=dark?"Light mode":"Dark mode"};document.documentElement.dataset.theme=storage("anandi-theme","light")==="dark"?"dark":"light";$("theme").textContent=document.documentElement.dataset.theme==="dark"?"Light mode":"Dark mode";$("account").onclick=showAccount;$("cart").onclick=showCart;$("wishlist").onclick=showWishlist;$("compare").onclick=showCompare;$("explore").onclick=()=>$("shop").scrollIntoView({behavior:"smooth"});$("search").oninput=()=>{clearTimeout(searchTimer);searchTimer=setTimeout(scheduleRender,120)};$("sort").onchange=$("subcat").onchange=scheduleRender;$("prev-banner").onclick=()=>{bannerIndex--;renderBanner()};$("next-banner").onclick=()=>{bannerIndex++;renderBanner()};
let installPrompt;window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();installPrompt=e;$("install").hidden=false});$("install").onclick=()=>{if(installPrompt){installPrompt.prompt();installPrompt=null;$("install").hidden=true}};if("serviceWorker"in navigator)navigator.serviceWorker.register("./sw.js").catch(()=>{});
watch("publicSettings",v=>{settings=obj(v);$("brand").textContent=$("title").textContent=$("footer-name").textContent=settings.name||"Anandi Traders";$("description").textContent=settings.desc||"Explore our catalogue.";$("about").textContent=settings.about||"";$("contact").textContent=[settings.wa,settings.email,settings.addr].filter(Boolean).join("\n");if(safeImage(settings.logo)){$("logo").src=settings.logo;$("logo").hidden=false;$("favicon").href=settings.logo}document.title=(settings.name||"Anandi Traders")+" | Online Store"});
watch("socialLinks",v=>{social=obj(v);const b=$("social");b.replaceChildren();for(const [k,url] of [["instagram","https://www.instagram.com/"],["facebook","https://www.facebook.com/"]]){const value=String(social[k]||"");if(/^[A-Za-z0-9._]+$/.test(value)){const a=el("a",k==="instagram"?"Instagram":"Facebook","secondary");a.href=url+value;a.target="_blank";a.rel="noopener noreferrer";b.append(a)}}if(social.whatsapp||settings.wa)b.append(action("WhatsApp",()=>sendWA("Hello Anandi Traders")))});watch("categories",v=>{cats=Object.values(obj(v)).filter(x=>typeof x==="string");scheduleRender()});watch("productExtras",v=>{extras=obj(v);extrasReady=true;pruneMarketplaceCart();const d=$("detail");if(d?.open&&destination(d.dataset.productId)){if($("zoom").open)$("zoom").close();d.close();notify("This product is now sold on "+destination(d.dataset.productId).name+". Open it again to continue.")}scheduleRender();openSharedProduct()});watch("reviews",v=>{reviews=obj(v);scheduleRender()});watch("storefront",v=>{configStore=obj(v);renderBanner();policyLinks();scheduleRender()});let catalogStop=null,catalogWatchVersion=0;
$("account-dialog").addEventListener("close",()=>{if(!user)pendingCartAction=null});
function closeCatalogDialogs(){
 for(const id of ["zoom","detail","list-dialog","cart-dialog"]){const d=$(id);if(d?.open)d.close()}
}
function catalogReadFailed(){
 catalogError=true;loaded=false;products={};closeCatalogDialogs();render();
 $("count").textContent="Could not load catalogue. Refresh to retry.";
 $("products").replaceChildren(el("p","The catalogue is temporarily unavailable.","empty"));
 notify("Database access failed.");
}
function applyCatalogSnapshot(v){
 const next=obj(v);
 const removed=Object.keys(products).filter(id=>!Object.prototype.hasOwnProperty.call(next,id));
 const valid=id=>Object.prototype.hasOwnProperty.call(next,id);
 const cartChanged=cart.some(x=>!valid(x.id));
 const listChanged=wish.some(id=>!valid(id))||comparisons.some(id=>!valid(id));
 products=next;loaded=true;catalogError=false;
 cart=cart.filter(x=>valid(x.id));
 wish=wish.filter(valid);recent=recent.filter(valid);comparisons=comparisons.filter(valid);
 const detail=$("detail");
 if(detail?.open&&!valid(detail.dataset.productId)){
  if($("zoom").open)$("zoom").close();detail.close();notify("This product is no longer available.");
 }
 if((removed.length||listChanged)&&$("list-dialog").open)$("list-dialog").close();
 if(cartChanged&&$("cart-dialog").open){$("cart-dialog").close();notify("Unavailable products were removed from your cart.")}
 scheduleRender();
 openSharedProduct();
}
function subscribeCatalog(){
 if(catalogStop)return;
 const version=++catalogWatchVersion;
 catalogStop=onValue(ref(db,"catalog"),snap=>{if(version===catalogWatchVersion)applyCatalogSnapshot(snap.val())},()=>{if(version===catalogWatchVersion){catalogStop=null;catalogReadFailed()}});
}
function refreshCatalogWhenVisible(){if(document.visibilityState==="visible")subscribeCatalog()}
document.addEventListener("visibilitychange",refreshCatalogWhenVisible);
window.addEventListener("pageshow",event=>{if(event.persisted)subscribeCatalog()});
window.addEventListener("online",refreshCatalogWhenVisible);
subscribeCatalog();render();renderBanner();policyLinks();
