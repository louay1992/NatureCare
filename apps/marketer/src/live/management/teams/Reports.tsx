import React, { useState } from "react";
import { View } from "react-native";
import { Bookmark, Check, ClipboardList, ListChecks, MessageCircle, Star, Wallet } from "lucide-react-native";
import { programmeDateOnly } from "../../storefront/pointsHistory";
import { Txt } from "../../../design/kit";
import { usePalette } from "../../../design/Theme";
import { Sheet } from "../../storefront/controls";
import type { SalesScope, ScopeTeam } from "../scopeData";
import { Chip, Choice, Hint, Press, SearchBox, Tile, bold, dateRange, fill, line, split, stack, wrap, useFinishSheet } from "./controls";
import { ar, countLabel, deltas, insights, matchesTeam, metrics, normalized, periodName, ruleText, select, source,
  teamTitle, valueText, type Metric, type Filter, type Result } from "./directory";
import type { Watch } from "./watch";

type Common={ scope:SalesScope; q:Filter; people:boolean; hidden:boolean; close:()=>void };
type Group=Common&{ rows:Result[]; inspect:(id:string)=>void };
type Apply={ apply:(filter:Filter,people:boolean,days:number)=>void };
export function Report({scope,q,hidden,close,row,orders,statement,chat,watch,support}:Common&{
  row?:Result; support:(team:ScopeTeam)=>void; orders?:(id:string)=>void; statement?:(id:string)=>void; chat?:(()=>void)|null; watch:Watch;
}) {
  const {sheet,finish}=useFinishSheet(close);
  const [limit,more]=useState(8);
  if (!row) return <Sheet title="تفاصيل الفريق" {...sheet}><Hint>لم يعد الفريق ضمن النطاق الحالي.</Hint></Sheet>;
  const t=row.team,followed=watch.followed.includes(t.id);
  const products=t.current.products.filter(p=>!q.products.length||q.products.includes(p.id));
  return <Sheet title={teamTitle(t)} {...sheet}>
    <View style={stack}>
      <Txt style={bold}>{t.name}</Txt>
      <Hint>{t.supervisorName||"بلا مشرفة"} · {source(t)}</Hint>
      <View style={wrap}>
        {chat&&<Chip title="محادثة" press={()=>finish(chat)} icon={MessageCircle}/>}
        <Chip title={followed?"إلغاء المتابعة":"متابعة الفريق"} active={followed} icon={followed?Check:Bookmark}
          testID={"management-follow-"+t.id} press={()=>watch.follow(t.id)} disabled={!watch.loaded}/>
        <Chip title="خطط الدعم" press={()=>finish(()=>support(t))} icon={ListChecks} testID={"management-plan-"+t.id}/>
        {orders&&<Chip title="الطلبات" press={()=>finish(()=>orders(t.id))} icon={ClipboardList}/>}
        {statement&&<Chip title="حصّتي من الفريق" press={()=>finish(()=>statement(t.id))} icon={Wallet}/>}
      </View>
      {!!watch.error&&<Hint>{watch.error}</Hint>}
      <Tile style={{padding:12,gap:5}}>
        <View style={split}><Txt kind="small" style={bold}>{metrics[q.sort]}</Txt>
          <Txt tone="brand" style={bold}>{valueText(q.sort,row.data[q.sort],hidden)}</Txt></View>
        <Hint>{insights(row,q)}</Hint>
        <Hint>{ar(t.members)} مسوّقة · {ar(t.open)} مفتوحة الآن · {ar(t.late)} متأخّرة الآن</Hint>
        {t.lastDelivery&&<Hint>آخر تسليم · {programmeDateOnly(t.lastDelivery)}</Hint>}
      </Tile>
      <Comparisons rows={[row]} scope={scope} hidden={hidden} q={q}/>
      <Txt style={bold}>المنتجات · {ar(products.length)}</Txt>
      <Hint>عدد القطع المسلّمة في الفترة، مع فصل البيع الخاص.</Hint>
      {products.slice(0,limit).map(p=><Tile key={p.id} style={{padding:12}}>
        <Txt kind="small" style={bold}>{p.name}</Txt>
        <View style={split}><Hint>الفريق · {p.quantity} قطعة</Hint><Hint>{valueText("sales",p.sales,hidden)}</Hint></View>
        <View style={split}><Hint>المشرفة · {p.personalQuantity} قطعة</Hint><Hint>{valueText("personal",p.personalSales,hidden)}</Hint></View>
      </Tile>)}
      {products.length>limit&&<Chip title="عرض منتجات أخرى" press={()=>more(n=>n+12)}/>}
    </View>
  </Sheet>;
}
function Comparisons({rows,scope,hidden,q}:{rows:Result[];scope:SalesScope;hidden:boolean;q:Filter}) {
  const c=usePalette();
  const fields:(keyof Result["current"])[]=["sales","personal","delivered","orders","contests","active"];
  if(q.products.length||["quantity","personalQuantity","productSales","personalSales"].includes(q.sort))fields.push("quantity","personalQuantity","productSales","personalSales");
  return <View style={stack}>
    <Txt style={bold}>مقارنة مع {periodName(scope.days)} سابقة</Txt>
    <Hint>{dateRange(scope)} · {q.include?"يشمل الصافي البيع الخاص":"البيع الخاص مستقل عن صافي الفريق"}</Hint>
    {!!q.products.length&&<Hint>المنتجات المحددة · {ar(q.products.length)}</Hint>}
    <Tile>
      <View style={[line,{backgroundColor:c.brandSoft,padding:10}]}>
        {["المؤشّر","الآن","سابقاً"].map(x=><Txt kind="small" key={x} style={[fill,bold]}>{x}</Txt>)}
      </View>
      {fields.map(k=><View key={k} style={{...line,padding:10,borderTopWidth:1,borderColor:c.line}}>
        <Txt kind="small" style={fill}>{metrics[k]}</Txt>
        {(["current","previous"] as const).map(slot=>
          <Txt kind="small" numeric key={slot} tone={slot==="current"?"brand":"soft"} style={[fill,slot==="current"&&bold]}>
            {valueText(k,rows.reduce((v,x)=>v+x[slot][k],0),hidden)}
          </Txt>)}
      </View>)}
    </Tile>
  </View>;
}
export function Week({rows,scope,q,hidden,close,inspect}:Group) {
  const {sheet,finish}=useFinishSheet(close);
  const down=rows.filter(x=>x.current.sales<x.previous.sales);
  const [limit,more]=useState(10);
  return <Sheet title={scope.days===7?"مراجعة الأسبوع":"مقارنة الأداء"} {...sheet}>
    <View style={stack}>
      <Txt style={bold}>ضمن النتائج · {countLabel(rows.length,false)}</Txt>
      <Comparisons rows={rows} scope={scope} hidden={hidden} q={q}/>
      <Txt style={bold}>تراجع صافي البيع · {ar(down.length)}</Txt>
      {!!down.length&&<Tile>{down.slice(0,limit).map((row,i)=><Choice key={row.team.id} first={!i} title={teamTitle(row.team)}
        sub={row.team.supervisorName||undefined} value={valueText("growth",row.data.growth,hidden)}
        press={()=>finish(()=>inspect(row.team.id))}/>)}</Tile>}
      {limit<down.length&&<Chip title="المزيد" press={()=>more(n=>n+15)}/>}
    </View>
  </Sheet>;
}
export function Structure({rows,scope,people,hidden,q,owners,close,inspect,apply}:Group&Apply&{owners:boolean}) {
  const {sheet,finish}=useFinishSheet(close);
  const [text,find]=useState(""),[limit,more]=useState(20);
  const matching=rows.filter(x=>matchesTeam(x.team,text)).sort((a,b)=>a.team.number-b.team.number);
  const groups=new Map<string,Result[]>();
  for(const x of rows){
    const id=x.team.kind==="via"?x.team.managerId:x.team.kind;
    if(id) groups.set(id,[...(groups.get(id)??[]),x]);
  }
  const key:Metric=q.products.length?(people?"personalSales":"productSales"):(people?"personal":"sales");
  return <Sheet title={owners?"أداء المديرات":people?"دليل المشرفات":"هيكل الفرق"} {...sheet}>
    <View style={stack}>
      <Hint>{periodName(scope.days)} · {countLabel(rows.length,people)} · ضمن الشروط الحالية</Hint>
      {owners?<><Txt style={bold}>{metrics[key]}</Txt><Tile>
        {Array.from(groups,([id,items],i)=>{
          const t=items[0].team;
          return <Choice key={id} first={!i} title={source(t)} sub={countLabel(items.length,false)}
            value={valueText(key,items.reduce((v,x)=>v+(x.data[key]??0),0),hidden)}
            press={()=>finish(()=>apply({...q,area:t.kind,manager:t.kind==="via"?id:undefined},people,scope.days))}/>;
        })}
      </Tile></>:<>
        <View style={line}><SearchBox label="رقم الفريق أو المشرفة" value={text} update={find}/></View>
        {!!matching.length&&<Tile>{matching.slice(0,limit).map(({team:t},i)=><Choice key={t.id} first={!i}
          title={people?t.supervisorName||"بلا مشرفة":t.name}
          sub={(people?t.name:t.supervisorName||"بلا مشرفة")+" · "+source(t)}
          press={()=>finish(()=>inspect(t.id))}/>)}</Tile>}
        {matching.length>limit&&<Chip title="عرض المزيد" press={()=>more(n=>n+20)}/>}
        {!matching.length&&<Hint>لا توجد نتائج.</Hint>}
      </>}
    </View>
  </Sheet>;
}
export function MyLists({scope,teams,people,hidden,q,rows,watch,apply,close}:Common&Apply&{teams:ScopeTeam[];rows:Result[];watch:Watch}) {
  const {sheet,finish}=useFinishSheet(close);
  const [title,edit]=useState(""),[confirm,ask]=useState("");
  const name=title.trim();
  const duplicate=!!name&&watch.lists.some(x=>normalized(x.title)===normalized(name));
  return <Sheet title="قوائمي" {...sheet}>
    <View style={stack}>
      <Hint>تُحفظ شروط العرض على هذا الجهاز، ويُعاد حساب النتائج ضمن صلاحياتكِ عند الفتح.</Hint>
      <View style={line}><SearchBox label="اسم القائمة" value={title} update={edit}/></View>
      {duplicate&&<Hint>اختاري اسماً مختلفاً.</Hint>}
      <Chip title={"حفظ القائمة · "+ar(rows.length)} active icon={Star} disabled={!watch.loaded||!normalized(name)||duplicate}
        press={()=>{watch.save({title:name,filter:q,days:scope.days,people,ids:rows.map(x=>x.team.id)});edit("");}}/>
      {!!watch.error&&<Hint>{watch.error}</Hint>}
      {watch.lists.map(s=>{
        const same=s.days===scope.days;
        const result=select(teams.filter(t=>!s.people||t.supervisorId),s.filter);
        const d=deltas(teams,result,s.ids);
        return <Tile key={s.title}>
          <Choice first title={s.title} sub={(s.people?"المشرفات":"فرقي")+" · "+periodName(s.days)+" · "+metrics[s.filter.sort]}
            value={same?ar(result.length):undefined} press={()=>finish(()=>apply(s.filter,s.people,s.days))}/>
          <View style={{paddingHorizontal:12}}>
            {s.filter.conditions.map((x,i)=><Hint key={i}>{ruleText(x,hidden)}</Hint>)}
            {same&&<Hint>منذ الحفظ · دخلت {ar(d.entered.length)} · خرجت {ar(d.left.length)}</Hint>}
            {same&&d.entered.length>0&&<Hint>دخلت · {d.entered.map(teamTitle).join("، ")}</Hint>}
            {same&&d.left.length>0&&<Hint>خرجت · {d.left.map(teamTitle).join("، ")}</Hint>}
            <View style={wrap}>
              <Press label="حذف القائمة" press={()=>{if(confirm===s.title){watch.remove(s.title);ask("");}else ask(s.title);}}>
                <Txt tone="danger" kind="small">{confirm===s.title?"تأكيد الحذف":"حذف القائمة"}</Txt>
              </Press>
              {confirm===s.title&&<Chip title="إلغاء" press={()=>ask("")}/>}
            </View>
          </View>
        </Tile>;
      })}
    </View>
  </Sheet>;
}
