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

// The latest seller export is authoritative for exact SKU matches. Never guess from similarity.
const normalizeListingText=value=>String(value??"").normalize("NFKC").replace(/[\u200B-\u200D\uFEFF]/g,"").trim().replace(/\s+/g," ").toUpperCase();
const compactSKU=value=>normalizeListingText(value).replace(/[\s_.-]/g,"");
export function resolveListing(product={},extra={},records=[]){
 product=product||{};extra=extra||{};
 const sku=normalizeListingText(product.sku||product.sellerSku||product.sellerSKU||product.skuId||extra.sku||extra.sellerSku);
 const title=normalizeListingText(product.name||product.title);
 const fromSKU=records.filter(r=>normalizeListingText(r.sku)===sku&&sku);
 if(fromSKU.length===1)return {record:fromSKU[0],source:"Exact SKU"};
 if(fromSKU.length>1)return {reason:"Duplicate SKU in listing file"};
 const ids=[product.fsn,product.pid,product.listingId,extra.fsn,extra.pid,extra.listingId, /^flipkart:([A-Z0-9]+)$/i.exec(extra.marketplaceKey||"")?.[1],listingPID(extra.marketplaceUrl),listingPID(extra.marketplacePurchase?.flipkartUrl),listingPID(extra.marketplacePurchase?.shopsyUrl)].map(normalizeListingText).filter(Boolean);
 const matches=records.filter(r=>ids.includes(r.fsn)||ids.includes(r.lid)||sku===r.fsn||sku===r.lid);
 if(matches.length===1)return {record:matches[0],source:"Exact FSN / Listing ID"};
 if(matches.length>1)return {reason:"Conflicting listing IDs"};
 const normalized=records.filter(r=>sku&&compactSKU(r.sku)===compactSKU(sku));
 if(normalized.length===1){if(ids.length&&!ids.every(x=>x===normalized[0].fsn||x===normalized[0].lid))return {reason:"SKU format match conflicts with stored listing ID"};return {record:normalized[0],source:"SKU format normalized"};}
 if(normalized.length>1)return {reason:"Ambiguous SKU format"};
 const titles=records.filter(r=>title&&normalizeListingText(r.title)===title);
 if(titles.length===1){if(ids.length&&!ids.every(x=>x===titles[0].fsn||x===titles[0].lid))return {reason:"Exact title conflicts with stored listing ID"};if(sku)return {reason:"Exact title found but SKU differs; verify the SKU or enter a link manually"};return {record:titles[0],source:"Unique exact title (SKU absent)"};}
 if(titles.length>1)return {reason:"Multiple listings have the same title"};
 const fallback=exactFSN(product,extra,{});if(fallback)return {record:{fsn:fallback},source:"Previously saved FSN (not in export)"};
 return {reason:sku?"SKU not found in latest listing export":"No SKU or unique exact title found"};
}
export function exportFlipkartLink(record){
 const url=directFlipkartLink(record?.fsn||"");if(!url)return "";
 const lid=String(record?.lid||"");return lid.startsWith("LST"+record.fsn)&&/^LST[A-Z0-9]+$/.test(lid)?url+"&lid="+encodeURIComponent(lid):url;
}
