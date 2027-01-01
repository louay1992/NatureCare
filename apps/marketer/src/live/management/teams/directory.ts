import type { ScopePeriod, ScopeTeam } from "../scopeData";
import { formatAmount, formatMoney } from "../../../design/format.ts";

export const metrics = {
  sales: "صافي المبيعات", personal: "صافي البيع الخاص", contests: "المسابقات",
  orders: "طلبات الفترة", delivered: "المسلّمة", active: "البائعات", members: "المسوّقات",
  growth: "تغيّر المبيعات", gain: "تغيّر البائعات", rate: "نسبة النشاط",
  open: "مفتوحة الآن", late: "متأخّرة الآن", quantity: "قطع الفريق", personalQuantity: "قطع المشرفة",
  productSales: "صافي المنتج للفريق", personalSales: "صافي المنتج للمشرفة",
};
export type Metric = keyof typeof metrics;
export const productMetrics: Metric[] = ["quantity","personalQuantity","productSales","personalSales"];
export const moneyMetrics: Metric[] = ["sales","personal","growth","productSales","personalSales"];
export const states = {
  sold:"باعت", waiting:"بانتظار التسليم", quiet:"بلا طلبات", empty:"بلا عضوات",
  both:"مع الفريق", teamOnly:"الفريق فقط", ownOnly:"خاص فقط", neither:"بلا تسليم",
};
export type Activity = keyof typeof states;
export const bands: Activity[][] = [["sold","waiting","quiet","empty"],["both","teamOnly","ownOnly","neither"]];
export const ops = { gt:"أكثر من", gte:"على الأقل", lt:"أقل من", lte:"على الأكثر", eq:"يساوي" };
export type Condition = { metric: Metric; op: keyof typeof ops; value: number };
export type ViewMode = "teams"|"people"|"follow"|"orders";
export type Filter = {
  text:string; sort:Metric; asc:boolean; area:"all"|"own"|"direct"|"via"; manager?:string;
  activity?:Activity; products:string[]; conditions:Condition[]; include:boolean;
};
export const defaultFilter = (people=false): Filter => ({
  text:"", sort:people?"personal":"sales", asc:false, area:"all", products:[], conditions:[], include:false,
});
export const ar = (n:number) => String(n).replace(/[0-9]/g,d=>"٠١٢٣٤٥٦٧٨٩"[Number(d)]);
export const latin = (s:string) => s.replace(/[٠-٩۰-۹]/g,d=>String(d.charCodeAt(0)%16));
export function normalized(value:string) {
  return latin(value.normalize("NFKC")).toLowerCase().replace(/[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06edـ]/g,"")
    .replace(/[أإآٱ]/g,"ا").replace(/ى/g,"ي").replace(/ة/g,"ه")
    .replace(/[\s.,،/\\#·ـ\u200B-\u200F\u202A-\u202E\u2060-\u2069\-_]+/g,"")
    .replace(/ما?ئه|مايه|ميه/g,"مئه").replace(/(ثلاث|اربع|خمس|ست|سبع|ثمان|تسع)ه?مئه/g,"$1مئه")
    .replace(/(ثلاث|اربع|خمس|ست|سبع|ثمان|تسع)هو/g,"$1و")
    .replace(/(عشر|ثلاث|اربع|خمس|ست|سبع|ثمان|تسع)ين$/,"$1ون");
}
export const teamTitle = (t:ScopeTeam) => t.number>0 ? "الفريق "+ar(t.number) : t.name;
export const source = (t:ScopeTeam) => t.kind==="own"?"فريق إشرافي":t.kind==="direct"?"إدارة مباشرة":"عبر "+(t.managerName||"نائبة");
export const countLabel = (n:number,people:boolean) => !n?"لا نتائج":n===1?(people?"مشرفة واحدة":"فريق واحد"):n===2?(people?"مشرفتان":"فريقان"):
  ar(n)+" "+(people?n<=10?"مشرفات":"مشرفة":n<=10?"فرق":"فريق");
export const periodName = (days:number) => days===1 ? "اليوم" : ar(days)+(days<=10?" أيام":" يوماً");

export const valueText = (key:Metric,value:number|null,hidden:boolean) => value==null?"—":moneyMetrics.includes(key)
  ? hidden?"••••":formatMoney(value) : formatAmount(value)+(key==="rate"?"٪":"");
export const ruleText = (c:Condition,hidden:boolean) => metrics[c.metric]+" "+ops[c.op]+" "+valueText(c.metric,c.value,hidden);
export function productOptions(teams:ScopeTeam[]) {
  const names = new Map<string,string>();
  for (const t of teams) for (const p of [...t.previous.products,...t.current.products]) names.set(p.id,p.name);
  return Array.from(names,([id,name])=>({id,name})).sort((a,b)=>a.name.localeCompare(b.name,"ar")||a.id.localeCompare(b.id));
}
function values(period:ScopePeriod, q:Filter) {
  const choice = { quantity:0, personalQuantity:0, productSales:0, personalSales:0 };
  for (const p of period.products) if (!q.products.length||q.products.includes(p.id)) {
    choice.quantity+=p.quantity;
    choice.personalQuantity+=p.personalQuantity;
    choice.productSales+=p.sales;
    choice.personalSales+=p.personalSales;
  }
  return { ...choice, sales:period.sales+(q.include?period.personal:0), personal:period.personal, active:period.active,
    orders:period.orders, delivered:period.delivered, contests:period.contests };
}
export function measure(t:ScopeTeam,q:Filter) {
  const current=values(t.current,q), previous=values(t.previous,q);
  const data:Record<Metric,number|null> = {
    ...current, members:t.members, open:t.open, late:t.late, rate:t.members?Math.round(100*current.active/t.members):null,
    growth:current.sales-previous.sales, gain:current.active-previous.active,
  };
  return { team:t,data,current,previous };
}
export type Result = ReturnType<typeof measure>;
export const activity = (t:ScopeTeam,people:boolean): Activity => {
  const d=t.current.delivered>0;
  if (people) return t.current.privateDelivered>0 ? d?"both":"ownOnly" : d?"teamOnly":"neither";
  return !t.members?"empty":d?"sold":t.current.orders?"waiting":"quiet";
};
export function matchesTeam(t:ScopeTeam,text:string) {
  const key=normalized(text).replace(/^(?:رقم)?(?:الفريق|فريق|فرق)(?:رقم)?|^رقم/,"");
  if (!key) return true;
  if (/^\d+$/.test(key)) return String(t.number)===key || (!t.number&&normalized(t.name).replace(/^ال?فريق/,"")===key);
  return [t.name,t.supervisorName,t.managerName].some(x=>x&&normalized(x).includes(key));
}
export function conditionMatches(data:Result["data"],c:Condition) {
  const n=data[c.metric];
  if (n==null) return false;
  switch(c.op) {
    case "gt": return n>c.value;
    case "lt": return n<c.value;
    case "gte": return n>=c.value;
    case "lte": return n<=c.value;
    case "eq": return n===c.value;
  }
}
export function inArea(t:ScopeTeam,q:Filter) {
  return (q.area==="all"||q.area===t.kind) && (!q.manager||t.managerId===q.manager);
}
export function select(teams:ScopeTeam[],q:Filter):Result[] {
  const out:Result[]=[];
  const band=q.activity;
  for (const t of teams) {
    if (!inArea(t,q)||!matchesTeam(t,q.text)||(band&&activity(t,bands[1].includes(band))!==band)) continue;
    const row=measure(t,q);
    if (q.conditions.every(c=>conditionMatches(row.data,c))) out.push(row);
  }
  return out.sort((a,b)=>{
    const x=a.data[q.sort],y=b.data[q.sort];
    if (x!==y) return x==null?1:y==null?-1:q.asc?x-y:y-x;
    return a.team.number-b.team.number||a.team.id.localeCompare(b.team.id);
  });
}
export function deltas(teams:ScopeTeam[],rows:Result[],before:string[]) {
  const old=new Set(before), now=new Set(rows.map(x=>x.team.id));
  return {
    entered:rows.filter(x=>!old.has(x.team.id)).map(x=>x.team),
    left:teams.filter(t=>old.has(t.id)&&!now.has(t.id)),
  };
}
export function insights(row:Result,q:Filter) {
  const t=row.team;
  if (q.products.length||productMetrics.includes(q.sort)) return "قطع الفريق "+row.current.quantity+" · الخاص "+row.current.personalQuantity;
  if (!t.members) return "لا توجد مسوّقات في الفريق";
  if (q.sort==="contests") return "الفترة السابقة "+row.previous.contests+" · الحالية "+row.current.contests;
  if (!t.current.orders&&!t.current.delivered) return (t.previous.sales?"باعت سابقاً":"بلا طلبات")+" · العضوات "+t.members;
  if (!t.current.delivered) return "لم يُسلّم أي طلب · المفتوحة الآن "+t.open;
  return t.current.active+" من "+t.members+" بعن · "+t.current.delivered+" تسليم";
}

// A selected team is a boundary, even if the text names another team. An explicitly named order
// wins over a team with the same number. A long written name resolves locally without LIKE wildcards.
export function resolveOrderSearch(teams:ScopeTeam[],raw:string,teamId?:string) {
  const text=latin(raw.trim()), key=normalized(text);
  if(!key || /^(?:رقم)?(?:ال)?طلب(?:رقم)?\d+$/.test(key)) return {teamId,search:text};
  const digits=key.replace(/^(?:رقم)?(?:الفريق|فريق)(?:رقم)?|^رقم/,"");
  const team=teams.find(t=>(!teamId||t.id===teamId)&&
    (String(t.number)===digits||normalized(t.name)===key));
  return team?{teamId:team.id,search:""}:{teamId,search:text};
}
