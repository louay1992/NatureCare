import React, { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, ScrollView, useWindowDimensions, View } from "react-native";
import { CalendarDays, ChevronDown, ChevronLeft, RefreshCw, SlidersHorizontal, Users } from "lucide-react-native";
import { Txt } from "../../../design/kit";
import { useCorners, usePalette } from "../../../design/Theme";
import { programmeDateOnly as formatDay } from "../../storefront/pointsHistory";
import { Sheet } from "../../storefront/controls";
import { orderStatusLabel } from "../../model";
import { useLoad } from "../../supervisor/useLoad";
import { loadSalesOrders, type SalesOrderQuery, type ScopeOrder } from "../scopeData";
import { Chip, Choice, Hint, Press, SearchBox, Separator, Tile, bold, center, dateRange, fill, line, split, stack, wrap, useFinishSheet } from "./controls";
import { ar, latin, matchesTeam, periodName, resolveOrderSearch, teamTitle, valueText } from "./directory";
import type { DirectoryProps } from "./TeamDirectory";

const states={all:"الكل",late:"متأخّرة الآن",open:"مفتوحة الآن",delivered:"مسلّمة",cancelled:"ملغيّة ومرتجعة"};
type State=keyof typeof states;
type OrderPanel="area"|"status"|{id:string};
export function TeamOrders({scope,hidden,initialTeamId,initialOrder,onPeriod}:DirectoryProps) {
  const c=usePalette(),r=useCorners();
  const narrow=useWindowDimensions().width<360;
  const [teamId,pick]=useState(initialTeamId),[state,choose]=useState<State>("all");
  const [text,edit]=useState(initialOrder?"طلب رقم "+initialOrder:""),[search,find]=useState(text);
  const [panel,open]=useState<OrderPanel>(),[match,query]=useState(""),[count,display]=useState(18);
  const [paging,pageOf]=useState<{page:string;failed:boolean}>();
  const {finish,sheet}=useFinishSheet(()=>{open(undefined);query("");display(18);});
  const team=scope.teams.find(t=>t.id===teamId);
  const permitted=!teamId||!!team;
  const days=scope.days;
  useEffect(()=>{
    const timer=setTimeout(()=>find(latin(text).trim()),250);
    return ()=>clearTimeout(timer);
  },[text]);
  const opts:SalesOrderQuery={days,state,...resolveOrderSearch(scope.teams,search,teamId)};
  const key=JSON.stringify([scope.userId,opts]);
  const pending=latin(text).trim()!==search;
  const read=useLoad(()=>loadSalesOrders(opts),key,0,permitted&&!pending);
  const page=read.page,data=permitted&&!pending?read.data:undefined;
  const access=useMemo(()=>new Map(scope.teams.map(t=>[t.id,t])),[scope.teams]);
  const rows=data?.rows.filter(x=>access.has(x.teamId))||[];
  const focused=typeof panel==="object"?rows.find(x=>x.id===panel.id):undefined;
  const active=page&&paging?.page===page?paging:undefined;
  const area=team?teamTitle(team):teamId?"خارج النطاق":"كل الفرق · "+ar(scope.teams.length);
  const available=scope.teams.filter(t=>matchesTeam(t,match));
  const all=team?[team]:scope.teams;
  const more=async()=>{
    if(!page||read.loading||!data?.next||(active&&!active.failed))return;
    pageOf({page,failed:false});
    try {
      const result=await loadSalesOrders({...opts,cursor:data.next});
      read.append(page,old=>{
        const ids=new Set(old.rows.map(x=>x.id));
        return {...old,next:result.next,rows:[...old.rows,...result.rows.filter(x=>!ids.has(x.id))]};
      });
      pageOf(previous=>previous?.page===page?undefined:previous);
    } catch { pageOf(previous=>previous?.page===page?{page,failed:true}:previous); }
  };
  return <ScrollView style={[fill,{direction:"ltr"}]} keyboardShouldPersistTaps="handled" testID="management-orders"
    contentContainerStyle={{padding:16,gap:12,paddingBottom:36}}>
    <View style={[split,{backgroundColor:c.brandSoft,borderRadius:r.md,paddingHorizontal:10}]}>
      <Press label={area} press={()=>open("area")} style={[line,fill,{justifyContent:"flex-start"}]}>
        <Users size={17} color={c.brand} aria-hidden/><Txt kind="small" style={[bold,{flexShrink:1}]} tone="brand">{area}</Txt>
        <ChevronDown size={15} color={c.brand} aria-hidden/>
      </Press>
      <Separator strong/>
      <Press label="فترة الطلبات" press={()=>open("area")} style={line}>
        <CalendarDays size={16} color={c.brand} aria-hidden/><Txt kind="small" tone="brand" style={bold}>{periodName(days)}</Txt><ChevronDown size={12} color={c.brand} aria-hidden/>
      </Press>
    </View>
    <View style={line}><SearchBox label="رقم الفريق أو الطلب، مسوّقة أو منتج" value={text} update={edit} id="management-order-search" short={narrow?"الفريق أو الطلب أو المنتج":undefined}/></View>
    <View style={[line,{gap:3,backgroundColor:c.brandSoft,borderRadius:r.lg,padding:4}]}>
      {(["all","late","open","more"] as const).map(k=>{
        const extra=k==="more";
        const selected=extra?(state==="delivered"||state==="cancelled"):state===k;
        const title=extra?(selected?states[state]:"المزيد"):states[k];
        const n=selected?data?.total:!text&&k!=="all"&&k!=="more"?all.reduce((v,t)=>v+t[k],0):undefined;
        return <Press key={k} label={title+(n!=null?" · "+n:"")} selected={selected} press={()=>extra?open("status"):choose(k)}
          style={[fill,{minHeight:52,borderRadius:r.md,backgroundColor:selected?c.brand:"transparent"}]}>
          <Txt kind={narrow?"caption":"small"} tone={selected?"onBrand":"brand"} style={[bold,center]}>{title}</Txt>
          {n!=null?<Txt kind="small" numeric tone={selected?"onBrand":"brand"} style={bold}>{n}</Txt>:extra?<SlidersHorizontal size={15} color={c.brand} aria-hidden/>:null}
        </Press>;
      })}
    </View>
    {!permitted?<Chip title="العودة إلى كل الفرق" press={()=>pick(undefined)}/>:!data&&!read.error?
      <ActivityIndicator color={c.brand} accessibilityLabel="جارٍ تحميل الطلبات"/>:null}
    {!!read.error&&<Chip title="تعذّر تحميل الطلبات · إعادة المحاولة" press={read.reload}/>}
    {data&&<>
      <View style={split}><View style={fill}><Txt style={bold}>{data.total} طلب</Txt>
        <Hint>{state==="open"||state==="late"?"الحالة الآن · التأخير بعد ٤٨ ساعة":dateRange(scope)}</Hint></View>
        <View><Hint>صافي المسلّم</Hint><Txt numeric tone="brand" style={bold}>{valueText("sales",data.sales,hidden)}</Txt></View>
      </View>
      {!!rows.length&&<Tile>{rows.map((x,i)=>{
        const t=access.get(x.teamId)!;
        const label="طلب "+x.number+(x.marketer?" · "+x.marketer:"");
        const delivered=x.status==="delivered",cancelled=["cancelled","returned"].includes(x.status);
        const status=x.late?"متأخّر":delivered?"مسلّم":orderStatusLabel(x.status);
        const money=valueText("sales",x.amount,hidden);
        return <Press key={x.id} label={[label,t.name,money,status].join("، ")} press={()=>open({id:x.id})}
          id={"management-order-"+x.id} style={[line,{paddingHorizontal:12,paddingVertical:10,borderTopWidth:i?1:0,borderColor:c.line}]}>
          <View style={fill}><Txt style={bold}>{label}</Txt><Hint>{teamTitle(t)} · {formatDay(x.createdAt)}</Hint></View>
          <View style={{maxWidth:"44%"}}><Txt numeric tone="brand" kind="small" style={bold}>{money}</Txt>
            <View style={{alignSelf:"flex-end",borderRadius:14,paddingHorizontal:7,backgroundColor:x.late?c.dangerSoft:delivered?c.surfaceAlt:cancelled?c.brandSoft:c.warningSoft}}>
              <Txt kind="caption" tone={x.late?"danger":delivered?"success":cancelled?"soft":"warning"}>{status}</Txt>
            </View></View>
          <ChevronLeft size={16} color={c.inkFaint} aria-hidden/>
        </Press>;
      })}</Tile>}
      {!rows.length&&<Hint>لا توجد طلبات ضمن هذا الاختيار.</Hint>}
      {data.next&&<Chip title={active?.failed?"إعادة المحاولة":active?"جارٍ التحميل…":"عرض المزيد"} press={()=>void more()} disabled={!!active&&!active.failed}/>}
      <Chip title="تحديث" icon={RefreshCw} press={read.reload} disabled={read.loading}/>
    </>}
    {panel==="area"&&<Sheet title="الفريق والفترة" {...sheet}><View style={stack}>
      {onPeriod&&<View style={wrap}>{[1,7,30,90].map(n=><Chip key={n} title={periodName(n)} active={n===days}
        press={()=>finish(()=>onPeriod(n))}/>)}</View>}
      <View style={line}><SearchBox label="رقم الفريق أو المشرفة" value={match} update={query}/></View>
      <Tile><Choice first title="كل الفرق" active={!teamId} press={()=>finish(()=>pick(undefined))}/>
        {available.slice(0,count).map(t=><Choice key={t.id} title={t.name} sub={t.supervisorName||undefined}
          active={teamId===t.id} press={()=>finish(()=>pick(t.id))}/>)}</Tile>
      {available.length>count&&<Chip title="المزيد" press={()=>display(v=>v+20)}/>}
    </View></Sheet>}
    {panel==="status"&&<Sheet title="حالة الطلب" {...sheet}><Tile>
      {(Object.keys(states) as State[]).map((k,i)=><Choice first={!i} key={k} title={states[k]} active={state===k}
        press={()=>finish(()=>choose(k))}/>)}
    </Tile></Sheet>}
    {typeof panel==="object"&&<Sheet title={focused?"طلب "+focused.number:"تفاصيل الطلب"} {...sheet}>
      {focused?<OrderDetail x={focused} hidden={hidden}/>:<Hint>لم يعد الطلب ضمن هذا النطاق.</Hint>}
    </Sheet>}
  </ScrollView>;
}
function OrderDetail({x,hidden}:{x:ScopeOrder;hidden:boolean}) {
  return <View style={stack}>
    <Txt style={bold}>{x.teamName}</Txt>
    <Hint>{x.marketer||"المسوّقة"} · {formatDay(x.createdAt)}</Hint>
    <View style={split}><Txt tone="brand">{orderStatusLabel(x.status)}</Txt><Txt style={bold}>{valueText("sales",x.amount,hidden)}</Txt></View>
    {x.deliveredAt&&<Hint>التسليم · {formatDay(x.deliveredAt)}</Hint>}
    <Tile style={{...stack,padding:12}}>{x.products.map((p,i)=><View key={p.id+i} style={line}>
      <Txt style={fill} kind="small">{p.name}</Txt><Txt kind="small" style={bold}>× {p.quantity}</Txt></View>)}</Tile>
  </View>;
}
