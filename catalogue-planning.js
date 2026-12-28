import {wholeTeamPrice,marketerCeiling} from './console-supervisor-pricing.js';

const day=86400000;
export const normalize=s=>String(s||'').toLowerCase().replace(/[أإآ]/g,'ا').replace(/ة/g,'ه')
 .replace(/[ً-ٰٟـ]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const cents=value=>Math.round(Number(value)*100);
const add=(map,key,row)=>{if(!map.has(key))map.set(key,[]);map.get(key).push(row);};
export function marginPlan(p,s,team,rate,expense,profit,tiers){
 const base=p.offer?.admin_price??p.price;
 const override=team?.overrides?.[p.id];
 const r=team?(override?.rate??team.rate):rate;
 if(!(+base>0)||r==null||r===''||!Number.isFinite(+r)||+r<+s.min||+r>+s.max||override?.blocked)return null;
 const gross=wholeTeamPrice(base,+r);
 if(!gross)return null;
 const cap=marketerCeiling(gross,tiers);
 const share=v=>Number((BigInt(cents(base))*BigInt(cents(v))+5000n)/10000n);
 const manager=team&&!team.manager?0:share(team?.swap?s.deputy:s.manager);
 const deputy=team&&!team.deputy?0:share(team?.swap?s.manager:s.deputy);
 const extra=profit===''||profit==null?(cap===Infinity?null:cap):profit;
 const valid=cap!=null&&extra!=null&&+extra>=0&&+extra<=cap;
 const net=+p.cost>0&&expense!==''&&expense!=null&&Number.isFinite(+expense)&&+expense>=0
  ?(cents(base)-cents(p.cost)-manager-deputy-cents(expense))/100:null;
 return {base:+base,rate:+r,gross,supervisor:(cents(gross)-cents(base))/100,manager:manager/100,deputy:deputy/100,
  cap,customer:valid?gross+cents(extra)/100:null,net,safe:net==null?null:Math.max(0,net)};
}

export function forecast(p,m,s){
 const free=Math.max(0,+m.qty-Number(m.reserved||0));
 const age=date=>date?Math.floor((Date.parse(s.today)-Date.parse(date))/day):0;
 const observed=Math.min(30,age(m.first_sale));
 const usable=observed>=14&&m.orders>=3&&m.units>0;
 const daily=usable?m.units/observed:null;
 const days=daily==null?null:Math.floor(free/daily);
 const lead=Number(s.lead??0);
 const target=daily==null?null:Math.ceil((lead+7)*daily);
 return {...m,free,observed,daily,days,
  date:days==null||days>3650?null:new Date(Date.parse(s.today)+days*day).toISOString().slice(0,10),
  order:usable?Math.max(0,target-free):null,spare:usable?Math.max(0,free-target):0,
  quiet:free>0&&!+m.units&&age(p.published_at||p.created_at)>=30&&p.active&&p.app_published,
  urgent:days!=null&&days<=lead};
}
export function transfers(rows){
 const spare=rows.filter(m=>m.wid&&m.spare>0).map(m=>({...m})).sort((a,b)=>b.spare-a.spare);
 const proposals=[];
 for(const dest of rows.filter(m=>m.wid&&m.order>0).sort((a,b)=>a.days-b.days)){
  let need=dest.order;
  for(const src of spare){
   const qty=Math.min(src.spare,need);
   if(qty&&src.wid!==dest.wid){proposals.push({from:src.wid,to:dest.wid,qty});need-=qty;src.spare-=qty;}
   if(!need)break;
  }
 }
 return proposals;
}
function similarNames(products){
 const tokens=new Map(),index=new Map(),matches=new Map();
 for(const p of products){
  const words=new Set(normalize(p.name).split(' ').filter(Boolean));
  tokens.set(p.id,words);
  for(const w of words)add(index,w,p);
 }
 for(const p of products){
  const words=tokens.get(p.id),scores=new Map();
  for(const w of words)for(const other of index.get(w)){
   if(other.id===p.id||p.family_id&&p.family_id===other.family_id)continue;
   scores.set(other,(scores.get(other)||0)+1);
  }
  for(const [other,n] of scores){
   const ratio=n/(words.size+tokens.get(other.id).size-n);
   if(ratio===1||n>=2&&ratio>=.66)add(matches,p.id,other);
  }
 }
 return matches;
}
const volumes=s=>new Set(Array.from(normalize(s).matchAll(/([0-9٠-٩]+)\s*(مل(?:ل)?|ml|غرام|غ|غم|جم|جرام|g)\b(?=\s|$)|([0-9٠-٩]+)\s*(مل(?:ل)?|غرام|غ|غم|جم|جرام)(?=\s|$)/gu),
 m=>(m[1]||m[3]).replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d))+(/^(مل|ml)/.test(m[2]||m[4])?'ml':'g')));
export function sizeMismatch(a,b){
 const left=volumes(a),right=volumes(b);
 return left.size===1&&right.size===1&&!right.has([...left][0]);
}
export function reviewCatalogue(c,s){
 const products=c.products.filter(p=>!p.archived_at),similar=similarNames(products);
 const imported=new Set(s.imported),tier=new Set(c.marketer_tiers?.enabled?c.marketer_tiers.product_ids:[]);
 const metrics=new Map(),lots=new Map(),prices=new Map();
 for(const m of s.metrics)add(metrics,m.pid,m);
 for(const l of s.lots)if(l.qty>0)add(lots,l.product_id,l);
 for(const p of products)if(p.category_id&&+p.price>0)add(prices,p.category_id,+p.price);
 for(const values of prices.values())values.sort((a,b)=>a-b);
 return products.map(p=>{
  const note=s.notes[p.id]||'',dupes=similar.get(p.id)||[],issues=[];
  const flags=new Set(),rows=(metrics.get(p.id)||[]).map(m=>forecast(p,m,s));
  const batches=lots.get(p.id)||[],expiring=batches.filter(x=>Date.parse(x.expires)-Date.parse(s.today)<=30*day);
  const free=rows.reduce((n,r)=>n+(r.wid?r.free:0),0);
  const images=(p.media||[]).filter(m=>m.kind==='image'&&m.url);
  const cover=images.find(m=>m.gallery_cover?.state==='ready'&&m.gallery_cover.url);
  const first=cover||images.find(m=>m.role==='card')||images[0];
  const addIssue=(code,label,weight,tab='basics')=>{if(!flags.has(code))issues.push({code,label,weight,tab});flags.add(code);};
  if(imported.has(p.id))flags.add('imported');
  if(c.marketer_tiers?.scope==='all'||tier.has(p.id))flags.add('tiers');
  if(cover)flags.add('cover');
  if(p.app_published)flags.add('published');else flags.add('draft');
  if(!p.active)addIssue('paused','البيع موقوف',5,'publish');
  if(!p.name?.trim())addIssue('name','الاسم ناقص',15);
  if(!p.category_id)addIssue('category','التصنيف ناقص',10);
  if(!(+p.cost>0))addIssue('cost','تكلفة الشراء غير مثبتة',15,'pricing');
  if(!(+p.price>0)||+p.price<=+p.cost||+p.offer?.admin_price<=+p.cost)addIssue('price','السعر غير موجب أو لا يتجاوز التكلفة',15,'pricing');
  const group=prices.get(p.category_id)||[],median=group[Math.floor(group.length/2)];
  if(group.length>=8&&(+p.price>median*5||+p.price<median/5))addIssue('outlier','السعر بعيد عن وسيط الصنف',5,'pricing');
  if(!free)addIssue('stock','لا رصيد حرّ في المستودعات',15);
  if(!first)addIssue('media','لا صورة للمنتج',15,'media');
  else if(!first.width||!first.height||Math.min(first.width,first.height)<480)addIssue('media','الدقة منخفضة أو غير موثقة',6,'media');
  if(!p.summary?.trim()&&!p.description?.trim())addIssue('content','الوصف ناقص',10,'content');
  if(sizeMismatch(p.name,p.summary||p.description)||sizeMismatch(p.name,first?.alt))
   addIssue('mismatch','راجع حجم العبوة مع الوصف ونص الصورة',12,'content');
  if(dupes.length)addIssue('duplicate','أسماء متشابهة تستحق المقارنة',5);
  if(note)addIssue('note','ملاحظة داخلية للمراجعة',5,'content');
  if(/طبي|صحي|مختص|مكمل|علاج|جرع|دواء|تخسيس|تنحيف|كبسول|فيتامين|حامل|الرضاعة/.test([p.category,p.name,p.description,p.warnings,note].join(' ')))
   addIssue('health','مراجعة مختص قبل اعتماد الادعاءات الصحية',8,'content');
  if(expiring.length)addIssue('expiry','دفعات منتهية أو تنتهي خلال ٣٠ يوماً',10);
  if(rows.some(m=>m.quiet))flags.add('quiet');
  if(rows.some(m=>m.order>0))flags.add('reorder');
  if(rows.some(m=>m.daily!=null))flags.add('forecast');
  if(p.issues?.length)addIssue('validation','نواقص بحسب فحص النشر في الخادم',5,'publish');
  if(!issues.length)flags.add('ready');else flags.add('blocked');
  return {p,note,images,cover,first,dupes,rows,batches,expiring,free,issues,flags,score:Math.max(0,100-issues.reduce((n,i)=>n+i.weight,0))};
 });
}
