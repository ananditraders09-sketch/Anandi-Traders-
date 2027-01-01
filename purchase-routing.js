// Marketplace purchase settings are distinct from image import source metadata.
export const PLATFORM_NAMES = Object.freeze({flipkart:"Flipkart",shopsy:"Shopsy"});
export function validMarketplaceLink(value, platform) {
 if (!Object.hasOwn(PLATFORM_NAMES,platform) || typeof value!=="string") return "";
 try {
  const url=new URL(value.trim());
  const host=url.hostname.toLowerCase();
  const allowed=platform==="flipkart"?["flipkart.com","www.flipkart.com","dl.flipkart.com"]:["shopsy.in","www.shopsy.in","dl.shopsy.in"];
  if(url.protocol!=="https:"||url.username||url.password||url.port||!allowed.includes(host))return "";
  // Direct listing or official share short link; not a seller dashboard/search page.
  if(!/\/p\/itm[a-z0-9]+(?:\/|$)/i.test(url.pathname)&&!(/^\/s\/[a-z0-9_-]+\/?$/i.test(url.pathname)&&host.startsWith("dl.")))return "";
  return url.href;
 }catch{return ""}
}
export function purchaseSettings(extra={}, importURL="") {
 const current=extra?.marketplacePurchase||{};
 const platform=Object.hasOwn(PLATFORM_NAMES,current.platform)?current.platform:"flipkart";
 return {
  enabled:current.enabled===true,
  platform,
  flipkartUrl:validMarketplaceLink(current.flipkartUrl,"flipkart")||validMarketplaceLink(extra?.marketplaceUrl,"flipkart")||validMarketplaceLink(importURL,"flipkart"),
  shopsyUrl:validMarketplaceLink(current.shopsyUrl,"shopsy")||validMarketplaceLink(extra?.marketplaceUrl,"shopsy")||validMarketplaceLink(importURL,"shopsy")
 };
}
export function marketplaceDestination(extra={}) {
 const s=purchaseSettings(extra);
 return s.enabled?{platform:s.platform,name:PLATFORM_NAMES[s.platform],url:s[s.platform+"Url"]}:null;
}
export function validatePurchaseSettings(value) {
 const s={enabled:value.enabled===true,platform:value.platform,flipkartUrl:validMarketplaceLink(value.flipkartUrl,"flipkart"),shopsyUrl:validMarketplaceLink(value.shopsyUrl,"shopsy")};
 if(!Object.hasOwn(PLATFORM_NAMES,s.platform))throw Error("Choose Flipkart or Shopsy.");
 if(String(value.flipkartUrl||"").trim()&&!s.flipkartUrl)throw Error("Enter a valid Flipkart product/share link.");
 if(String(value.shopsyUrl||"").trim()&&!s.shopsyUrl)throw Error("Enter a valid Shopsy product/share link.");
 if(s.enabled&&!s[s.platform+"Url"])throw Error("Add the exact "+PLATFORM_NAMES[s.platform]+" product link before enabling marketplace purchase.");
 return s;
}
export function listingPID(link){
 try{const p=new URL(link).searchParams.get("pid")||"";return /^[A-Z0-9]{8,32}$/i.test(p)?p.toUpperCase():""}catch{return ""}
}
export function exactFSN(product, extra, mapping){
 const sku=String(product?.sku||"").trim().toUpperCase();
 const mapped=Object.hasOwn(mapping,sku)?mapping[sku]:"";
 const key=/^flipkart:([A-Z0-9]{8,32})$/i.exec(extra?.marketplaceKey||"")?.[1]?.toUpperCase()||"";
 const link=listingPID(validMarketplaceLink(extra?.marketplaceUrl,"flipkart"));
 const known=[...new Set([mapped,key,link].filter(Boolean))];return known.length===1?known[0]:"";
}
export function directFlipkartLink(fsn){
 return /^[A-Z0-9]{8,32}$/.test(fsn)?("https://www.flipkart.com/product/p/itme?pid="+encodeURIComponent(fsn)):"";
}
