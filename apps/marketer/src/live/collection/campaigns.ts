import type { Catalog } from "../model.ts";
import { fold } from "../storefront/catalogue.ts";
import { fullImage, homeBanner, type HomeBanner } from "../storefront/productsHome.ts";
import { productFree } from "../storefront/freeOffers.ts";

export type Campaign = HomeBanner & { art?: "honey" | "snail" | "toner" };

// Approved artwork is product-specific. Never attach a gift, promotion
// or product to a different SKU when the server withdraws a campaign.
export function campaigns(catalog: Catalog, now = Date.now()): Campaign[] {
  const first = homeBanner(catalog);
  const out: Campaign[] = first?.kind === "collection" ? [first] : [];
  const names = catalog.products.filter(p=>/cosrx/i.test(p.name)).map(p=>({p,name:fold(p.name)}));
  for (const [art, match, title] of [
    ["honey", /(?=.*تونر)(?=.*عسل)/, "تونر العسل من COSRX"],
    ["snail", /(?=.*حلزون)(?=.*(?:بكج|مجموعه|روتين))/, "روتين الحلزون الكوري"],
    ["toner", /(?=.*تونر)(?=.*aha)(?=.*bha)/, "تونر التقشير اللطيف"],
  ] as const) {
    const p = names.find(v=>match.test(v.name))?.p;
    if (!p) continue;
    const free = productFree(p, now);
    out.push({kind:"product",id:p.id,art,title,eyebrow:free?.title || (art === "snail" && /[٤4] قطع/.test(p.name) ? "مجموعة من ٤ قطع" : art==="toner" ? "COSRX · AHA/BHA" : "COSRX"),
      action:free ? "اكتشفي الهدية" : art==="snail"?"شاهدي المجموعة":"تفاصيل المنتج"});
  }
  if (!out.length && first) out.push(first);
  for (const p of catalog.products) {
    if (out.length >= 3) break;
    if (!p.popular_rank && !p.fresh) continue;
    const image=fullImage(p);
    if (!image || out.some(b=>b.id===p.id)) continue;
    out.push({kind:"product",id:p.id,title:p.name,eyebrow:p.popular_rank?"الأكثر طلباً":"وصل حديثاً",action:"تفاصيل المنتج",image});
  }
  return out.slice(0,3);
}

export function catalogueDesktop(width:number) {
  const edge = Math.min(40, Math.round(width*.038));
  const span = Math.min(width-2*edge,1290);
  const aside = width>=1130 ? 232 : 218;
  const gap = width>=1130 ? 42 : 34;
  return {edge,span,aside,gap,grid:span-aside-gap};
}

export function collectionLayout(width:number,height:number,scale:number, desktop = false) {
  const short = width < 500 && height <= 660 && scale <= 1;
  const gutter = desktop?0:Math.max(13,width*.038);
  const columns = width < 300 || (scale > 1.15 && width < 375) ? 1 : desktop && width >= 820 || width >= 960 ? 4 : width >= 640 ? 3 : 2;
  const banner = desktop?Math.round(Math.min(205,width*.235)):short ? 74 : width >= 640 ? 176 : Math.min(205, Math.round(Math.min(width*.33, Math.max(110,height*(width>=420 ? .153 : width<375 ? .144 : .1445)))));
  const circle = short ? 39 : Math.max(47,Math.min(64,Math.round(width*.128)));
  return {short, gutter, columns, banner, circle};
}
