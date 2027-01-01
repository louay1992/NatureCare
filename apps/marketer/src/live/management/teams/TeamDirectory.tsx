import React, { useMemo, useRef, useState } from "react";
import { ScrollView, useWindowDimensions, View } from "react-native";
import { ArrowDown, ArrowUp, CalendarDays, ChartNoAxesCombined, ChevronDown, ChevronLeft, ClipboardList,
  Crown, Flower2, Leaf, List, MessageCircle, Network, PackageOpen, RefreshCw, SlidersHorizontal, X } from "lucide-react-native";
import { LinearGradient } from "expo-linear-gradient";
import { ScreenTransition } from "@naturecare/ui";
import { useCorners, useJasmine, usePalette } from "../../../design/Theme";
import { Txt } from "../../../design/kit";
import { ValuePulse } from "../../../design/ValuePulse";
import { JasmineIcon } from "../../../design/JasmineIcon";
import { motion } from "../../../design/tokens";
import type { SalesScope, ScopeTeam } from "../scopeData";
import { activity, ar, bands, countLabel, defaultFilter, inArea, insights, metrics, periodName, productOptions,
  ruleText, select, source, states, teamTitle, valueText, type Filter, type Result, type ViewMode } from "./directory";
import { Chip, Hint, Press, SearchBox, Separator, Tile, Tool, bold, center, dateRange, fill, line, split, wrap } from "./controls";
import { Filters, rangeNames, type FilterPage } from "./Filters";
import { MyLists, Report, Structure, Week } from "./Reports";
import { TeamOrders } from "./TeamOrders";
import { useWatch } from "./watch";
import { Support } from "../Support.web";

export type DirectoryProps={
  scope:SalesScope; hidden:boolean; mode?:ViewMode; initialTeamId?:string; initialOrder?:number;
  onPeriod?:(days:number)=>void; onOrders?:(teamId:string)=>void;
  onStatement?:(teamId:string)=>void; onChat?:(peerId:string,teamId:string)=>void;
  onRefresh?:()=>void; refreshing?:boolean; onPersonal?:()=>void; onInvite?:()=>void;
};
type Panel=FilterPage|"lists"|"weekly"|"owners"|"structure"|{id:string};
type Selection={ view:ViewMode; q:Filter; people:boolean };

export function TeamDirectory(props:DirectoryProps) {
  const {scope,hidden,mode="teams",onPeriod,onRefresh}=props;
  const c=usePalette(),jade=useJasmine(),r=useCorners();
  const watch=useWatch(scope.userId);
  const narrow=useWindowDimensions().width<360;
  const scroll=useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [directory,changeDirectory]=useState<Selection>();
  const [tracked,changeFollow]=useState<Selection>();
  const settings=mode==="follow"?tracked:directory;
  const change=mode==="follow"?changeFollow:changeDirectory;
  const [page,open]=useState<Panel>();
  const [support,plans]=useState<{team?:ScopeTeam}>();
  const [size,show]=useState(12);
  const [weeklyTarget,week]=useState(false);
  const close=()=>open(undefined);
  const people=settings?.view===mode?settings.people:mode==="people";
  const q=settings?.view===mode?settings.q:settings?{...settings.q,
    ...(settings.q.sort===(settings.people?"personal":"sales")?{sort:defaultFilter(people).sort}:{}),
  }:defaultFilter(people);
  const following=mode==="follow";
  const teams=useMemo(()=>scope.teams.filter(t=>(!people||!!t.supervisorId)&&(!following||watch.followed.includes(t.id))),
    [scope.teams,people,following,watch.followed]);
  const pool=teams.filter(t=>inArea(t,q));
  const rows=select(teams,q);
  const products=useMemo(()=>productOptions(teams),[teams]);
  const checked=q.products.map(id=>products.find(p=>p.id===id)?.name||"منتج خارج الفترة");
  const full=watch.expanded;
  const area=q.manager?pool[0]?.managerName||"خارج النطاق":rangeNames[q.area];
  const active=!!(q.activity||q.conditions.length||q.products.length||q.include||q.asc||q.sort!==defaultFilter(people).sort);
  const ordinary=!active&&!q.text;
  const manager=scope.role!=="supervisor";
  function apply(filter:Filter,who=people,days=scope.days,typing=false) {
    change({view:mode,q:filter,people:who});
    show(12);
    if(!typing)scroll.current?.scrollTo({y:0,animated:false});
    if(days!==scope.days)onPeriod?.(days);
  }
  const reset=()=>apply(defaultFilter(people));
  const update=(patch:Partial<Filter>)=>apply({...q,...patch});
  const showTeam=(id:string)=>open({id});
  const detail=typeof page==="object"?rows.find(x=>x.team.id===page.id):undefined;
  const selected=scope.teams.find(t=>t.id===(typeof page==="object"?page.id:undefined));
  const onChat=(t:ScopeTeam)=>{
    const peer=t.kind==="own"?t.managerId:t.supervisorId;
    const callback=props.onChat;
    return peer&&peer!==scope.userId&&callback?()=>callback(peer,t.id):undefined;
  };
  const weekly=page==="weekly"||(weeklyTarget&&scope.days===7);
  const label=people?"دليل المشرفات":"هيكل الفرق";
  const shared={scope,teams,people,hidden,q,close,apply};
  if (mode==="orders")return <TeamOrders {...props}/>;
  return <View style={[fill,{direction:"ltr"}]} testID="management-directory">
    <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
      contentContainerStyle={{paddingHorizontal:16,paddingTop:12,paddingBottom:36,gap:7}}>
      <View style={{...line,backgroundColor:c.brandSoft,borderRadius:r.md,paddingHorizontal:6,minHeight:45}}>
        <Press label={"نطاق الفرق · "+area} press={()=>open("range")} id="management-area" style={[line,fill,{justifyContent:"flex-start"}]}>
          <Network color={c.brand} size={16} aria-hidden/>
          <Txt kind="small" style={[bold,{flexShrink:1}]} tone="brand">{area} · {ar(pool.length)}</Txt>
          <ChevronDown color={c.brand} size={13} aria-hidden/>
        </Press>
        <Separator strong/>
        <Press label={"الفترة · "+periodName(scope.days)} press={()=>open("range")} style={line}>
          <CalendarDays color={c.brand} size={16} aria-hidden/><Txt kind="small" tone="brand" style={bold}>{periodName(scope.days)}</Txt>
        </Press>
        <Separator strong/>
        <Press label="مراجعة الأسبوع" press={()=>{
          if(scope.days!==7&&onPeriod){ week(true);onPeriod(7); } else open("weekly");
        }} style={[line,{paddingHorizontal:4}]}>
          <Leaf size={16} color={c.brand} aria-hidden/><Txt kind="small" tone="brand" style={bold}>{onPeriod?"أسبوعي":"مقارنة"}</Txt>
        </Press>
      </View>
      <View style={line}>
        <SearchBox label={people?"المشرفة أو الفريق أو المديرة":"رقم الفريق أو اسمه أو المشرفة"} value={q.text}
          id="management-search" short={narrow?"الفريق أو المشرفة":undefined} update={text=>apply({...q,text},people,scope.days,true)}/>
        <Chip title={full?"سريع":"تحليل"} icon={full?List:ChartNoAxesCombined} disabled={!watch.loaded}
          press={watch.toggleView} testID="management-expand"/>
      </View>
      {following&&<Chip title="خطط الدعم" icon={ClipboardList} press={()=>plans({})} testID="management-plans"/>}
      {following&&<Hint>الفرق التي اخترتِ متابعتها على هذا الجهاز. افتحي تفاصيل أي فريق لتعديل متابعته.</Hint>}
      {!!watch.error&&<Chip title={watch.error+" إعادة المحاولة"} press={watch.retry}/>}
      {ordinary&&<Pulse teams={teams.filter(t=>inArea(t,q))} full={full} people={people} apply={key=>update({activity:key})}/>}
      <View style={{...line,gap:0}}>
        <Tool id="management-filters" label="تصفية وترتيب" press={()=>open("filter")} icon={SlidersHorizontal} name="sliders"/>
        <Separator/>
        <Tool id="management-products" label="حسب المنتج" press={()=>open("products")} icon={PackageOpen} name="package"/>
        <Separator/>
        <Tool id="management-lists" label="قوائمي" press={()=>open("lists")} icon={ClipboardList} name="clipboard"/>
        <Separator/>
        <Tool id="management-ask" label="اسألي وردة" press={()=>open("ask")} icon={Flower2} name="petal"/>
      </View>
      {active&&<Tile style={{paddingHorizontal:10,gap:4}}>
        <View style={split}><Press label="شروط العرض" style={line} press={()=>open("filter")}>
          <SlidersHorizontal size={16} color={c.brand} aria-hidden/><Txt kind="small" tone="brand" style={bold}>شروط العرض</Txt></Press>
          <Press label="مسح الشروط" style={line} press={reset}><Txt kind="small" tone="brand">مسح</Txt><X size={15} color={c.brand} aria-hidden/></Press></View>
        <View style={wrap}>
          {q.activity&&<Chip title={states[q.activity]} icon={X} press={()=>update({activity:undefined})}/>}
          {q.conditions.map((rule,i)=><Chip key={i} title={ruleText(rule,hidden)} icon={X} press={()=>update({conditions:q.conditions.filter((_,j)=>i!==j)})}/>)}
          {!!checked.length&&<Chip title={checked.join("، ")} icon={PackageOpen} press={()=>open("products")}/>}
          {q.include&&<Chip title="يشمل البيع الخاص" icon={X} press={()=>update({include:false})}/>}
        </View>
        <View style={split}><Press label="حفظ القائمة" press={()=>open("lists")}><Txt tone="brand" kind="small" style={bold}>حفظ القائمة</Txt></Press>
          {manager&&<Press label="تغيير العرض" press={()=>apply(q,!people)}><Txt tone="brand" kind="small" style={bold}>{people?"عرض الفرق":"عرض المشرفات"}</Txt></Press>}</View>
      </Tile>}
      <View style={[line,{backgroundColor:c.surfaceAlt,borderRadius:r.md,paddingHorizontal:4,gap:4}]}>
        <Press label={label} press={()=>open("structure")} style={[line,{flexGrow:1,flexShrink:1}]}>
          <Network size={17} color={c.brand} aria-hidden/><Txt style={[bold,{flexShrink:1}]} kind="small" tone="brand">{label}</Txt>
        </Press>
        {teams.some(t=>t.kind==="via")&&<Press label="أداء المديرات" press={()=>open("owners")} style={[line,{flexGrow:1,flexShrink:1}]}>
          <Crown size={17} color={c.brand} aria-hidden/><Txt style={[bold,{flexShrink:1}]} kind="small" tone="brand">أداء المديرات</Txt>
        </Press>}
        <Press label="كل الاختصارات" press={()=>open("more")} style={[line,{flexGrow:1}]}>
          <SlidersHorizontal size={15} color={c.brand} aria-hidden/><Txt style={bold} kind="small" tone="brand">المزيد</Txt>
        </Press>
      </View>
      <View style={[split,{marginVertical:-7}]}>
        <ValuePulse value={rows.length}><Txt kind="small" style={bold} accessibilityLiveRegion="polite">{countLabel(rows.length,people)}</Txt></ValuePulse>
        <Press label={"عكس ترتيب "+metrics[q.sort]} press={()=>update({asc:!q.asc})} style={line} id="management-sort">
          <Txt kind="small" tone="brand" style={bold}>{metrics[q.sort]}</Txt>
          <View style={{borderRadius:14,padding:3,backgroundColor:c.brandSoft}}>
            {q.asc?<ArrowUp size={16} color={c.brand} aria-hidden/>:<ArrowDown size={16} color={c.brand} aria-hidden/>}
          </View>
        </Press>
      </View>
      {(!ordinary||full)&&<Hint>{q.asc?"من الأقل إلى الأعلى":"من الأعلى إلى الأقل"} · {dateRange(scope)}</Hint>}
      <ScreenTransition kind="fade" transitionKey={String(full)+String(people)} duration={jade?motion.base:motion.fast} initial={false} fill={false}>
        {rows.length?<Tile>
          {rows.slice(0,size).map((row,i)=><Rank key={row.team.id} row={row} rank={i+1} people={people} full={full} hidden={hidden} q={q}
            inspect={()=>showTeam(row.team.id)} chat={onChat(row.team)}/>)}
          {rows.length>size&&<Press label="عرض المزيد" press={()=>show(n=>n+20)} style={line}>
            <Txt tone="brand" kind="small" style={bold}>عرض {ar(Math.min(rows.length-size,20))} أخرى</Txt><ChevronDown color={c.brand} size={16} aria-hidden/>
          </Press>}
        </Tile>:<Tile style={{padding:14,gap:8}}>
          <Txt style={bold}>{following&&!teams.length?"لا فرق في المتابعة بعد":"لا نتائج بهذه الشروط"}</Txt>
          <Hint>{following&&!teams.length?"اختاري «متابعة الفريق» من تفاصيله في فرقي.":"وسّعي النطاق أو أزيلي أحد الشروط."}</Hint>
          {(!ordinary||q.area!=="all")&&<Chip title="إعادة ضبط العرض" press={reset}/>}
        </Tile>}
      </ScreenTransition>
      {onRefresh&&<Chip title={props.refreshing?"جارٍ التحديث…":"تحديث البيانات"} press={onRefresh} disabled={props.refreshing} icon={RefreshCw}/>}
    </ScrollView>
    {typeof page==="string"&&page!=="lists"&&page!=="structure"&&page!=="weekly"&&page!=="owners"&&
      <Filters {...shared} page={page} period={!!onPeriod} onPersonal={props.onPersonal}
        onInvite={props.onInvite} onRefresh={onRefresh} onSupport={()=>plans({})}/>}
    {page==="lists"&&<MyLists {...shared} rows={rows} watch={watch}/>}
    {(page==="owners"||page==="structure")&&<Structure {...shared} rows={rows} owners={page==="owners"} inspect={showTeam}/>}
    {weekly&&<Week {...shared} rows={rows} close={()=>{week(false);close();}} inspect={showTeam}/>}
    {typeof page==="object"&&<Report {...shared} row={detail} watch={watch} chat={selected&&onChat(selected)}
      orders={props.onOrders} statement={props.onStatement} support={team=>plans({team})}/>}
    {support&&<Support scope={scope} hidden={hidden} team={support.team} close={()=>plans(undefined)}
      productIds={q.products} sort={q.sort} onChat={props.onChat}/>}
  </View>;
}

function Pulse({teams,people,full,apply}:{teams:ScopeTeam[];people:boolean;full:boolean;apply:(key:NonNullable<Filter["activity"]>)=>void}) {
  const c=usePalette(),r=useCorners(),jade=useJasmine();
  const groups=bands[people?1:0].map(key=>({key,n:teams.filter(t=>activity(t,people)===key).length}));
  return <LinearGradient colors={jade?[c.heroFrom,c.heroTo]:["#063d2d","#0c674c"]} start={{x:0,y:0.75}} end={{x:1,y:0.15}}
    style={{borderRadius:r.lg,padding:6,borderWidth:jade?1:0,borderColor:c.gold,overflow:"hidden"}}>
    {jade&&<LinearGradient colors={[c.heroAccent+"38",c.heroAccent+"00"]} start={{x:0.9,y:0}} end={{x:0.75,y:0.8}}
      pointerEvents="none" style={{position:"absolute",top:0,bottom:0,left:0,right:0}}/>}
    {full&&<><Press label="الفرق التي باعت" press={()=>apply(groups[0].key)} style={[split,{padding:8}]}>
      <View style={fill}><Txt kind="small" tone="onHero">{people?"تسليمات خاصة وللفريق":"فرق باعت خلال الفترة"}</Txt>
        <Txt kind="title" tone="onHero">{ar(groups[0].n)} من {ar(teams.length)}</Txt></View>
      {jade?<JasmineIcon name={people?"petal":"jasmine"} size={70}/>:<ChartNoAxesCombined color={c.heroAccent} size={46} aria-hidden/>}
    </Press>
    <View style={{...line,gap:1,margin:6}}>{groups.map(({key,n},i)=>n?
      <View key={key} style={{height:5,flex:n,backgroundColor:[c.heroMuted,c.gold,c.warningSoft,c.inkFaint][i],borderRadius:4}}/>:null)}</View>
    </>}
    <View style={{...line,gap:0}}>{groups.slice(full?1:0).map(({key,n},i)=>
      <Press key={key} label={states[key]+" · "+ar(n)} press={()=>apply(key)} style={[fill,{minHeight:50}]}>
        {i>0&&<View aria-hidden style={{position:"absolute",right:0,height:32,width:1,backgroundColor:c.heroMuted+"44"}}/>}
        <Txt kind="heading" tone="onHero" numeric style={i?{color:c.heroAccent}:undefined}>{ar(n)}</Txt>
        <Txt kind="caption" tone="onHero" style={center}>{states[key]}</Txt>
      </Press>)}</View>
  </LinearGradient>;
}
function Rank({row,people,rank,full,q,hidden,inspect,chat}:{
  row:Result;people:boolean;rank:number;full:boolean;q:Filter;hidden:boolean;inspect:()=>void;chat?:(()=>void)|null;
}) {
  const c=usePalette(),t=row.team;
  const leader=t.supervisorName||"بلا مشرفة",name=teamTitle(t);
  const main=people?leader:name, sub=(people?name:leader)+(full?" · "+source(t):"");
  const value=valueText(q.sort,row.data[q.sort],hidden);
  const medal=rank<=3&&!q.asc&&row.data[q.sort]!=null&&["sales","personal","active","quantity","personalQuantity","contests","growth","gain"].includes(q.sort);
  return <View style={[line,{gap:2,borderTopWidth:rank===1?0:1,borderColor:c.line,paddingLeft:6,paddingRight:8}]}>
    <Press label={[ar(rank),t.name,leader,metrics[q.sort],value,full?insights(row,q):""].filter(Boolean).join("، ")}
      id={"management-team-"+t.id} press={inspect} style={[fill,{alignItems:"stretch",minHeight:68,paddingVertical:7,paddingLeft:5}]}>
      <View style={line}>
        <View style={{borderRadius:18,backgroundColor:medal?c.goldSoft:c.brandSoft,paddingHorizontal:4,minWidth:25,minHeight:25,justifyContent:"center"}}>
          <Txt kind="small" tone={medal?"gold":"brand"} style={[bold,center]}>{ar(rank)}</Txt>
        </View>
        <View style={fill}><Txt style={bold}>{main}</Txt><Hint>{sub}</Hint></View>
        <Txt numeric kind="small" tone="brand" style={[bold,{maxWidth:"46%",textAlign:"left"}]}>{value}</Txt>
      </View>
      {full&&<View style={[split,{paddingRight:31}]}><View style={fill}><Hint>{insights(row,q)}</Hint></View>
        <ChevronLeft color={c.brand} size={15} aria-hidden/></View>}
    </Press>
    {chat&&<Press label={"محادثة "+(t.kind==="own"?t.managerName:leader)+" · "+name}
      id={"management-chat-"+t.id} press={chat} style={{width:44,borderRadius:24,backgroundColor:c.brandSoft}}>
      <MessageCircle size={19} color={c.brand} aria-hidden/>
    </Press>}
  </View>;
}
