import { defaultFilter, normalized, type Condition, type Filter, type Metric } from "./directory.ts";

export type Interpretation = { filter:Filter; people:boolean; product:string } | { error:string };
const common=/^(?:من|اللي|يلي|في|ما|مع|و|عن|اكثر|اقل|اكتر|مبيعا|الخاص|فقط|فرق|الفرق|فريق|منتج|المنتج|قطعه|قطع|مل|دون|مشرفات|المشرفات|باعوا|باعو|باعت|تجاوزت|اعلي|مبيعات|بدون|بلا)$/;
const pack=/(\d+)(ملل?|ملي|غرام|غ|كغ|لتر)/;
const clean=(s:string)=>normalized(s).replace(/ملي|ملل/g,"مل").replace(/غرام/g,"غ");

// The on-device interpreter produces a proposed filter only. In particular, do not silently
// turn a missing package into an unfiltered search for every variant of a product.
export function interpret(text:string,base:Filter,peopleHint:boolean,products:{id:string; name:string}[]):Interpretation {
  const phrase=clean(text), people=phrase.includes("مشرف")?true:/فرق/.test(phrase)?false:peopleHint;
  const filter:Filter={...defaultFilter(people),area:base.area,manager:base.manager};
  const matchesPack=phrase.match(pack)?.[0];
  const terms=text.split(/\s+/).map(clean).filter(x=>x.length>=3&&!/^\d/.test(x)&&!common.test(x));
  const candidates=products.filter(p=>terms.some(token=>clean(p.name).includes(token)));
  const wantsProduct=!!(matchesPack||candidates.length||/منتج|عبوه|قطع/.test(phrase));
  const privateSale=people&&!/(?:الفريقفقط|دونالخاص|بدونالخاص|فريقهافقط)/.test(phrase);
  const compare=phrase.match(/(اكترمن|اكثرمن|اعليمن|تجاوزت|اقلمن|عليالاقل|عليالاكثر|يساوي)(\d+)/);
  const no=/بدون|منغير|بلا|لمتبع|ماباعت|ماباع/.test(phrase)&&!/دونفريق|بدونفريق|بدونالخاص/.test(phrase);
  const desc=!/الاقل|الادني|الاضعف|اقلمبيع/.test(phrase);
  const rule=(metric:Metric,op:Condition["op"],value:number)=>filter.conditions.push({metric,op,value});
  let product="";
  if (wantsProduct) {
    const found=matchesPack?candidates.filter(p=>clean(p.name).match(pack)?.[0]===matchesPack):candidates;
    if (!found.length) return { error:"حدّدي منتجاً وعبوة من مبيعات الفترة أو الفترة السابقة، ثم أعيدي السؤال." };
    if (found.length!==1) return { error:"توجد أكثر من عبوة أو منتج مطابق. اكتبي الاسم والعبوة بدقّة." };
    product=found[0].name;
    filter.products=[found[0].id];
    filter.sort=privateSale?"personalQuantity":"quantity";
    if(!compare) rule(filter.sort,no?"eq":"gt",0);
    if(/دونفريق|بدونفريق/.test(phrase)&&privateSale)rule("quantity","eq",0);
  } else if (/مسابق|تحدي/.test(phrase))filter.sort="contests";
  else if (/مسوق|عضوات/.test(phrase))filter.sort="members";
  else if (/متاخر/.test(phrase))filter.sort="late";
  else if (/مفتوح/.test(phrase))filter.sort="open";
  else if (/طلبات|طلب/.test(phrase))filter.sort="orders";
  else if (/بائعات|نشاط/.test(phrase))filter.sort="active";
  else if (/مبيعات|مبيعا|بيع|باعت|باع|تسليم|تبع/.test(phrase))filter.sort=privateSale?"personal":"sales";
  else return {error:"جرّبي سؤالاً عن المبيعات أو المسوّقات أو المسابقات أو الطلبات."};
  if (compare)rule(filter.sort,compare[1]==="اقلمن"?"lt":compare[1]==="عليالاقل"?"gte":compare[1]==="عليالاكثر"?"lte":compare[1]==="يساوي"?"eq":"gt",Number(compare[2]));
  else if (!wantsProduct&&no)rule(filter.sort,"eq",0);
  else if (["late","open"].includes(filter.sort))rule(filter.sort,"gt",0);
  filter.asc=!desc;
  return {filter,people,product};
}
