import type { Catalog, Product } from "../model.ts";
import { fold } from "./catalogue.ts";
import { expiredDiscount } from "./offers.ts";
import { familyOptions, optionAvailable } from "./options.ts";
import { familyLabel, inProvince, type AvailabilityCatalogue, type ProvinceAvailability } from "./availability.ts";

const subjects: Record<string, RegExp> = {
  skin: /بشره|وجه|غسول|سيروم|تونر|واقي شمس|مرطب/,
  hair: /شعر|شامبو|بلسم|فروه/,
  body: /جسم|لوشن|استحمام/,
  sun: /واقي|شمس|spf/,
  cleanser: /غسول|منظف|تنظيف/,
  moisture: /ترطيب|مرطب|مرطبه/,
  fragrance: /عطر|عطور|معطر|مسك/,
  makeup: /مكياج|ميك اب|ماسكار|احمر شفاه/,
};
export function needRequest(raw: string, catalog: Pick<Catalog, "provinces">, hint = "") {
  const q = fold(raw).replace(/(\d)[٬,](?=\d{3})/g, "$1");
  const places = [...catalog.provinces].sort((a,b) => b.name.length-a.name.length);
  const province = places.find(p => q.includes(fold(p.name).replace(/^محافظه /, "")));
  const budget = q.match(/(?:بحدود|ميزاني(?:تي|ه)?|لحد|تحت|اقل من|بحد اقصي|ما (?:يتجاوز|يزيد عن))\s*([\d]+(?:[.٫]\d+)?)/)
    ?? q.match(/(\d+(?:[.٫]\d+)?)\s*(?:ليره|ل\.س)/);
  const topic = Object.keys(subjects).find(k => subjects[k].test(q)) || (Object.hasOwn(subjects,hint) ? hint : "");
  const routine = /روتين|مجموعه عنايه/.test(q);
  const profitable = /ربح|مربح/.test(q);
  const cheap = /ارخص|اكثر توفير/.test(q);
  const locationRequired = /متوفر|متاح|بمحافظه|محافظه /.test(q);
  const specifics = ["دهنيه","جافه","حساسه","مختلطه","تالف","مصبوغ","مجعد","قشره","بدون عطر"].filter(v=>q.includes(v));
  return { topic, province, locationRequired, routine, profitable, cheap, specifics,
    budget: budget ? Number(budget[1].replace("٫",".")) : undefined };
}
export type Need = ReturnType<typeof needRequest>;

export function sellable(p: Product, now: number | undefined, labels?: AvailabilityCatalogue | null, province?: ProvinceAvailability | null) {
  const options = familyOptions(p);
  const ids = options.filter(optionAvailable).map(v=>v.id);
  if (!(p.price>0) || expiredDiscount(p,now) || (options.length && !ids.length)) return false;
  if (province) return !!inProvince(province,p.id,ids);
  const label = labels && familyLabel(labels.products,p.id,ids);
  return !label || label.state==="available" || label.state==="provinces";
}
export function needResults(found: Product[], need: Need, catalog: Catalog, now: number | undefined,
  availability: AvailabilityCatalogue | null | undefined, province: ProvinceAvailability | null) {
  if (need.province && need.province.id!==province?.province_id || need.locationRequired && !province) return [];
  const categories=new Map(catalog.categories.map(c=>[c.id,c.name]));
  const topic=subjects[need.topic];
  const text=(p:Product)=>fold([p.name,categories.get(p.category_id),p.summary,p.description,...(p.tags||[])].join(" "));
  const matches=found.filter(p=>{
    if (!sellable(p,now,availability,province) || (need.budget!=null && p.price>need.budget) || (need.profitable && !(p.max_profit>0))) return false;
    const value=text(p);
    return (!topic || topic.test(value)) && need.specifics.every(w=>value.includes(w));
  });
  if (need.profitable) matches.sort((a,b)=>b.max_profit-a.max_profit || a.price-b.price);
  else if (need.cheap || need.routine) matches.sort((a,b)=>a.price-b.price);
  if (!need.routine) return matches;
  const steps=need.topic==="hair"?[/شامبو/,/بلسم/,/ماسك|زيت|سيروم/]:[/غسول|منظف/,/مرطب|ترطيب/,/واقي|spf/];
  const selected: Product[]=[];
  let left=need.budget==null ? Infinity : Math.round(need.budget*100);
  for(const step of steps){
    const p=matches.find(v=>!selected.includes(v)&&step.test(fold(v.name+" "+(categories.get(v.category_id)||"")))&&Math.round(v.price*100)<=left);
    if(p){selected.push(p);left-=Math.round(p.price*100);}
  }
  return selected;
}
export function suggestedProfit(p: Product) {
  return Math.floor(Math.max(0,p.max_profit)*50)/100;
}
export function sellingCopy(p:Product,field:string,price:string) {
  const fact=field==="name"?"":(field==="usage"?p.usage:field==="description"?p.description:p.summary||p.description)?.trim()||"";
  const warning=p.warnings?.trim();
  const post=[p.name,fact,warning,price,"للطلب والاستفسار عن التوفّر في منطقتك، تواصلي معي."].filter(Boolean).join("\n");
  const whatsapp=["أهلاً فيكِ، هاي تفاصيل "+p.name,price,p.summary?.trim(),warning,"خبريني بمنطقتك حتى أتأكد من التوفّر وأجرة التوصيل."].filter(Boolean).join("\n");
  const faq=[["شو طريقة الاستخدام؟",p.usage],["شو المكوّنات؟",p.ingredients],["في تحذيرات؟",p.warnings]];
  return {post,whatsapp,faq};
}
