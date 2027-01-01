import React, { useState } from "react";
import { TextInput, View } from "react-native";
import { ArrowDown, ArrowUp, Check, ClipboardList, Link, RefreshCw, Users, X } from "lucide-react-native";
import { usePalette } from "../../../design/Theme";
import { Txt } from "../../../design/kit";
import { font } from "../../../design/tokens";
import { Sheet } from "../../storefront/controls";
import type { SalesScope, ScopeTeam } from "../scopeData";
import { Chip, Choice, Hint, Tile, SearchBox, bold, fill, line, stack, wrap, useFinishSheet } from "./controls";
import { ar, bands, defaultFilter, latin, metrics, moneyMetrics, normalized, ops, periodName, productMetrics,
  productOptions, ruleText, select, states, type Condition, type Filter, type Metric } from "./directory";
import { interpret } from "./questions";

export type FilterPage="range"|"filter"|"products"|"ask"|"more";
type Props={
  page:FilterPage; scope:SalesScope; teams:ScopeTeam[]; people:boolean; q:Filter; hidden:boolean;
  close:()=>void; apply:(q:Filter,people:boolean,days:number)=>void;
  period:boolean; onSupport:()=>void; onPersonal?:()=>void; onInvite?:()=>void; onRefresh?:()=>void;
};
const headings={ range:"النطاق والفترة",filter:"تصفية وترتيب",products:"حسب المنتج",ask:"اسألي وردة",more:"اختصارات الأداء" };
export const rangeNames={all:"كل الفرق",direct:"إدارة مباشرة",via:"عبر النائبات",own:"فريق إشرافي"};
const keys=Object.keys(metrics) as Metric[];
type Preset=[string,Metric,Condition[],boolean?];
const presets:Preset[]=[
  ["الأعلى بيعاً","sales",[]],["الأقل بيعاً","sales",[],true],["بلا مسوّقات","members",[{metric:"members",op:"eq",value:0}]],
  ["بلا طلبات","members",[{metric:"orders",op:"eq",value:0},{metric:"members",op:"gt",value:0}]],
  ["تراجع صافي البيع","growth",[{metric:"growth",op:"lt",value:0}],true],
  ["نمو المبيعات","growth",[{metric:"growth",op:"gt",value:0}]],
  ["بائعات أكثر","gain",[{metric:"gain",op:"gt",value:0}]],
  ["متأخّرة الآن","late",[{metric:"late",op:"gt",value:0}]],
  ["الأكثر مسابقات","contests",[]],["بلا مسابقات","contests",[{metric:"contests",op:"eq",value:0}]],
  ["البيع الخاص للمشرفات","personal",[]],["مشرفات بلا بيع خاص","sales",[{metric:"personal",op:"eq",value:0}]],
];
export function Filters({page,scope,teams,people,q,hidden,close,apply,period,onPersonal,onInvite,onRefresh,onSupport}:Props) {
  const [draft,set]=useState(()=>page==="products"&&!productMetrics.includes(q.sort)?{...q,sort:(people?"personalQuantity":"quantity") as Metric}:q),[search,find]=useState(""),[days,choose]=useState(scope.days);
  const [op,compare]=useState<Condition["op"]>("gt"),[text,edit]=useState("");
  const patch=(next:Partial<Filter>)=>set(v=>({...v,...next}));
  const colors=usePalette();
  const products=productOptions(teams);
  const options=products.filter(p=>normalized(p.name).includes(normalized(search)));
  const [limit,show]=useState(24);
  const amount=latin(text.trim()).replace(/[,٬]/g,"");
  const valid=/^-?\d{1,12}(?:\.\d{1,2})?$/.test(amount);
  const block=moneyMetrics.includes(draft.sort)&&hidden;
  const result=page==="ask"&&search.trim()?interpret(search,draft,people,products):null;
  const interpreted=result&&"filter" in result?result:null;
  const selected=interpreted?.filter||draft;
  const canSubmit=(page!=="ask"||!!interpreted)&&!(page==="filter"&&text.trim());
  const {sheet,finish}=useFinishSheet(close);
  const submit=()=>finish(()=>apply(selected,interpreted?.people??people,days));
  const count=select(teams,selected).length;
  const withArea=(pref:Partial<Filter>):Filter=>({...defaultFilter(people),area:q.area,manager:q.manager,...pref});
  const toggle=(id:string)=>{
    const ids=draft.products.includes(id)?draft.products.filter(i=>i!==id):[...draft.products,id];
    patch({products:ids,sort:productMetrics.includes(draft.sort)?draft.sort:people?"personalQuantity":"quantity"});
  };
  const chooseMetric=(values:Metric[])=><View style={wrap}>{values.map(m=>
    <Chip key={m} title={metrics[m]} active={draft.sort===m} press={()=>patch({sort:m})}/>)}</View>;
  return <Sheet title={headings[page]} {...sheet} footer={page==="more"?undefined:
    <Chip title={days!==scope.days?"عرض "+periodName(days):"عرض النتائج · "+ar(count)}
      press={submit} active disabled={!canSubmit} testID="management-apply"/>}>
    <View style={stack}>
    {page==="range"&&<>
      {period&&<View style={wrap}>{[1,7,30,90].map(n=><Chip key={n} title={periodName(n)} active={n===days} wide press={()=>choose(n)}/>)}</View>}
      <Tile>{(Object.keys(rangeNames) as Filter["area"][]).map(area=>{
        const n=teams.filter(t=>area==="all"||t.kind===area).length;
        return (n||area==="all")?<Choice first={area==="all"} key={area} title={rangeNames[area]} value={ar(n)}
          active={!draft.manager&&draft.area===area} press={()=>patch({area,manager:undefined})}/>:null;
      })}</Tile>
      {teams.some(t=>t.kind==="via")&&<><Hint>فرق كل نائبة ضمن صلاحياتكِ الحالية</Hint><Tile>
        {Array.from(new Set(teams.flatMap(t=>t.kind==="via"&&t.managerId?[t.managerId]:[]))).map((id,i)=>{
          const group=teams.filter(t=>t.kind==="via"&&t.managerId===id);
          return <Choice key={id} title={group[0].managerName||"نائبة"} value={ar(group.length)}
            first={!i} active={draft.manager===id} press={()=>patch({area:"via",manager:id})}/>;
        })}
      </Tile></>}
    </>}
    {page==="filter"&&<>
      <Txt style={bold}>الترتيب حسب</Txt>
      {chooseMetric(keys)}
      <View style={wrap}><Chip icon={ArrowDown} title="الأعلى أولاً" wide press={()=>patch({asc:false})} active={!draft.asc}/>
        <Chip icon={ArrowUp} title="الأقل أولاً" wide press={()=>patch({asc:true})} active={draft.asc}/></View>
      <Hint>نضمّ البيع الخاص مرة واحدة في صافي المبيعات وتغيّره فقط. تبقى مؤشرات الفريق والمنتجات مستقلة.</Hint>
      <Chip title="ضمّ بيع المشرفة الخاص" icon={draft.include?Check:undefined} active={draft.include} press={()=>patch({include:!draft.include})}/>
      <Txt style={bold}>شروط إضافية · {metrics[draft.sort]}</Txt>
      <View style={wrap}>{bands[people?1:0].map(a=><Chip key={a} title={states[a]} active={draft.activity===a}
        press={()=>patch({activity:draft.activity===a?undefined:a})}/>)}</View>
      {draft.conditions.map((c,i)=><Chip key={i} title={ruleText(c,hidden)} label={"حذف شرط "+ruleText(c,hidden)}
        icon={X} press={()=>patch({conditions:draft.conditions.filter((_,j)=>j!==i)})}/>)}
      {block?<Hint>أظهري المبالغ لإدخال شرط مالي.</Hint>:<>
        <View style={wrap}>{(Object.keys(ops) as Condition["op"][]).map(k=><Chip key={k} title={ops[k]} active={op===k} press={()=>compare(k)}/>)}</View>
        <View style={line}>
          <TextInput accessibilityLabel="قيمة الشرط" inputMode="decimal" maxLength={18} value={text} onChangeText={edit} placeholder="قيمة الشرط"
            placeholderTextColor={colors.inkFaint} style={[fill,{minHeight:46,borderRadius:14,borderWidth:1,borderColor:colors.fieldLine,
              fontFamily:font.regular,color:colors.ink,fontSize:16,textAlign:"right",paddingHorizontal:12}]}/>
          <Chip title="إضافة الشرط" disabled={!valid||draft.conditions.length>=8} press={()=>{
            patch({conditions:[...draft.conditions,{metric:draft.sort,op,value:Number(amount)}]});edit("");
          }}/>
        </View>
        {!!text&&<Hint>{valid?"أضيفي الشرط لتطبيقه أو امسحي القيمة.":"أدخلي قيمة رقمية صحيحة."}</Hint>}
      </>}
      <Chip title="إعادة الضبط" press={()=>{set(withArea({})); edit("");}}/>
    </>}
    {page==="products"&&<>
      <View style={line}><SearchBox label="اسم المنتج أو العبوة" value={search} update={v=>{find(v);show(24);}}/></View>
      {chooseMetric(productMetrics)}
      <Hint>تظهر المنتجات التي سُجّلت في هذه الفترة أو السابقة. يُحسب المنتج المختار بمعزل عن إجمالي المبيعات.</Hint>
      <Tile><Choice first title="كل المنتجات" active={!draft.products.length} press={()=>patch({products:[]})}/>
        {options.slice(0,limit).map(p=><Choice key={p.id} title={p.name} active={draft.products.includes(p.id)} press={()=>toggle(p.id)}/>)}
      </Tile>
      {options.length>limit&&<Chip title="عرض المزيد" press={()=>show(i=>i+24)}/>}
      {!options.length&&<Hint>لا يوجد منتج مطابق.</Hint>}
    </>}
    {page==="ask"&&<>
      <View style={line}><SearchBox label="اكتبي سؤالكِ عن الأداء" value={search} update={find}/></View>
      <Hint>تفسير محلي للأسئلة عن الفترة المختارة. راجعي الشروط قبل تطبيقها.</Hint>
      {["الفرق بدون مسوّقات","المشرفات الأكثر بيعاً خاص","الفرق الأكثر مسابقات"].map(v=><Chip key={v} title={v} press={()=>find(v)}/>)}
      {result&&("error" in result?<Hint>{result.error}</Hint>:<Tile style={{...stack,padding:12}}>
        <Txt style={bold}>{result.people?"المشرفات":"الفرق"} · {metrics[result.filter.sort]}</Txt>
        <Hint>{periodName(days)} · {result.filter.asc?"الأقل أولاً":"الأعلى أولاً"}</Hint>
        {!!result.product&&<Txt>{result.product}</Txt>}
        {result.filter.conditions.map((c,i)=><Hint key={i}>{ruleText(c,hidden)}</Hint>)}
      </Tile>)}
    </>}
    {page==="more"&&<View style={wrap}>
      <Chip title="خطط الدعم" icon={ClipboardList} press={()=>finish(onSupport)}/>
      {onPersonal&&<Chip title="فريقي كمشرفة" icon={Users} press={()=>finish(onPersonal)}/>}
      {onInvite&&<Chip title="رمز الإحالة" icon={Link} press={()=>finish(onInvite)}/>}
      {onRefresh&&<Chip title="تحديث" icon={RefreshCw} press={()=>finish(onRefresh)}/>}
    </View>}
    {page==="more"&&<Tile>{presets.map(([title,sort,conditions,asc=false],i)=>{
      const proposal=withArea({sort,conditions,asc});
      return <Choice first={!i} key={title} title={title} value={ar(select(teams,proposal).length)}
        press={()=>finish(()=>apply(proposal,title.includes("مشرف")||people,days))}/>;
    })}</Tile>}
    </View>
  </Sheet>;
}
