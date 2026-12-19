import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BackHandler, FlatList, Platform, View, useWindowDimensions } from "react-native";
import { ArrowRight, Eye, EyeOff, LayoutGrid, List, Moon, Search, Sun, X } from "lucide-react-native";
import { ActionPressable as Press } from "../../design/ActionPressable";
import { Banner, Button, Field, Skeleton, Txt } from "../../design/kit";
import { ThemeProvider, useAppearance, usePalette } from "../../design/Theme";
import { font, radius } from "../../design/tokens";
import { savedProfits, type SavedProfits } from "../account";
import { rpc } from "../api";
import { LiveBrandMark } from "../BrandLogo";
import type { Catalog } from "../model";
import { useWebBack } from "../web/history";
import { vault } from "../vault";
import { CategoryStrip } from "./CategoryStrip";
import { categoryRow } from "./productsHome";
import { fold } from "./catalogue";
import { IconButton, rtlRow, Sheet } from "./controls";
import { decimal, saleUnits, type Mode, type Template } from "./personalPricePlan";
import { priceGallery, readTemplate, tierAt, tierLabel, validBook, validPlan,
  type Choice, type Method, type PlanBook, type LocalPlan, type PriceRow } from "./galleryPlans";
import { PricingCard } from "./PricingCard";
import { PersonalAudit, PricingReview, type Review } from "./PricingReview";
import { ComparePicker, MethodSwitch, PanelTitle, PlanOptions, Templates, TierList, bold, headings, wrap } from "./PricingControls";

type Props = {
  mode: Mode; catalog: Catalog; category: string; owner: string; supervisor: boolean; offline: boolean;
  onTeam?: () => void; onSaved: (saved: SavedProfits) => void; onClose: () => void;
};
type Data = {book:PlanBook; saved:SavedProfits};
type Entry = LocalPlan | Template;
type Draft = { base: Choice; inputs: string[]; index:number };
type Popup = "tiers" | "compare" | "template";
function toggleId(ids:Set<string>, id:string) {
  const next = new Set(ids);
  if (next.has(id)) next.delete(id); else next.add(id);
  return next;
}

// The personal gallery takes the existing tab's viewport, never a modal over
// the catalogue. Only one virtual product list is mounted at any time.
export default function PersonalPricingSheet(props:Props) {
  const appearance = useAppearance();
  const [theme, setTheme] = useState(appearance.theme);
  const [retry, reload] = useState(0);
  const [data, ready] = useState<Data>();
  const [failed, fail] = useState(false);
  const close = props.onClose;
  const { offline } = props;
  useEffect(()=>{
    if (offline) return;
    let active=true;
    void Promise.all([rpc<PlanBook>("seller_pricing_plans"),savedProfits()]).then(([book,saved])=>{
      if (!validBook(book) || !saved) throw Error("pricing");
      if (active) ready({book,saved});
    }).catch(()=>{ if(active) fail(true); });
    return ()=>{active=false;};
  },[retry,offline]);
  useWebBack(Platform.OS==="web",close);
  useEffect(()=>{
    if(Platform.OS==="web") return;
    const sub=BackHandler.addEventListener("hardwareBackPress",()=>{close();return true;});
    return ()=>sub.remove();
  },[close]);
  const refresh=()=>{fail(false);ready(undefined);reload(v=>v+1);};
  if (!data) return <View style={{padding:15,gap:12}}>
    <Button title="العودة للمعرض" variant="ghost" onPress={close} />
    {failed || offline ? <>
      <Banner message={offline?"اتصلي بالإنترنت لتحديث الخطط والأسعار.":"تعذّر قراءة خطط التسعير أو الأرباح. لم تتغيّر الأسعار."}/>
      <Button title="إعادة المحاولة" disabled={offline} onPress={refresh} />
    </> : <><Txt>جارٍ تحميل الخطط والأسعار…</Txt><Skeleton/><Skeleton/><Skeleton/></>}
  </View>;
  return <ThemeProvider value={{...appearance,theme}}>
    <Gallery {...props} {...data} refresh={refresh} night={theme==="night"}
      toggleNight={()=>setTheme(theme==="night"?(appearance.theme==="night"?"nature":appearance.theme):"night")} />
  </ThemeProvider>;
}

function Gallery({mode,catalog,category,owner,book,saved,onTeam,onClose,onSaved,offline,night,toggleNight,refresh}:
  Props & Data & {night:boolean;toggleNight:()=>void;refresh:()=>void}) {
  const c=usePalette();
  const size=useWindowDimensions();
  const [width,measure]=useState(Math.min(size.width,640));
  const [tool,openTool]=useState(mode);
  const [method,changeMethod]=useState<Method>("percent");
  const [slots,setSlots]=useState({percent:1,amount:1});
  const slot=slots[method];
  const [hidden,mask]=useState(false);
  const [grid,setGrid]=useState(false);
  const [scrolled,compact]=useState(false);
  const [quick,quickChange]=useState(false);
  const [pop,popup]=useState<Popup>();
  const [review,show]=useState<Review>();
  const [receipt,complete]=useState<string>();
  const [previous,remember]=useState<Choice>();
  const [group,setGroup]=useState(category);
  const [query,find]=useState("");
  const [search,searching]=useState(false);
  const [selection,select]=useState<Set<string>|null>(null);
  const [draft,pick]=useState<Set<string>>();
  const selected=draft??selection;
  const [unlocked,unlock]=useState(new Set<string>());
  const [onlySelected,isolate]=useState(false);
  const [focus,focusOn]=useState<string>();
  const [entries,list]=useState<Entry[]>();
  const [template,apply]=useState<LocalPlan>();
  const [name,rename]=useState("");
  const [error,warn]=useState("");
  const [saving,wait]=useState(false);
  const locked=useRef(false);
  const listRef=useRef<FlatList<PriceRow>>(null);
  const top=useCallback(()=>{listRef.current?.scrollToOffset({offset:0,animated:false});quickChange(false);},[]);
  const key="personal-prices."+owner;
  useEffect(()=>{
    let active=true;
    void vault.get<Entry[]>(key).then(items=>{
      if(active) list(Array.isArray(items)?items:[]);
    }).catch(()=>{if(active) warn("تعذّر فتح القوالب المحفوظة على هذا الجهاز.");});
    return ()=>{active=false;};
  },[key]);
  const templates=useMemo(()=>entries?.map(readTemplate).filter((t):t is LocalPlan=>!!t),[entries]);
  const units=useMemo(()=>saleUnits(catalog.products),[catalog.products]);
  const names=useMemo(()=>units.map(p=>fold(p.name)),[units]);
  const categories=useMemo(()=>[{id:"",name:"الكل",count:units.length},...categoryRow(catalog).items],[catalog,units]);
  const [drafts,setDrafts]=useState<Partial<Record<Method,Draft>>>({});
  const active=useMemo<Choice>(()=>({method,plan:book[method][slot]}),[book,method,slot]);
  const manual=useMemo(()=>{
    const base=active;
    const p=units.find(u=>(!group || u.category_id===group) && !u.offer && saved[u.id]==null);
    return drafts[method]??{base,inputs:base.plan.values.map(String),index:tierAt(base.plan,p?.price??0)};
  },[active,units,group,drafts,method,saved]);
  const edited=useMemo<Choice>(()=>({method,plan:{...manual.base.plan,name:"شرائحي",values:manual.inputs.map(decimal)}}),[method,manual]);
  const choice=tool==="manual"?edited:tool==="templates"?template:active;
  const valid=validPlan(choice?.plan);
  const scope=useMemo(()=>({category:group,query,selected}),[group,query,selected]);
  const data=useMemo(()=>priceGallery(units,names,scope,saved,valid?choice:undefined,unlocked,focus,
    tool==="manual"?manual.index:undefined),[units,names,scope,saved,valid,choice,unlocked,focus,tool,manual.index]);
  const visible=useMemo(()=>onlySelected && selection && !draft ? data.list.filter(row=>selection.has(row.product.id)) : data.list,
    [data.list,onlySelected,selection,draft]);
  const help=tool==="help";
  const example=data.example;
  const isManual=tool==="manual";
  const currentTemplateName=name.trim();
  const duplicate=entries?.some(t=>t?.name===currentTemplateName);
  async function store(next:Entry[], savedNew=false) {
    if(locked.current) return;
    locked.current=true;wait(true);warn("");
    try {
      await vault.set(key,next);list(next);
      if(savedNew){rename("");popup(undefined);openTool("templates");apply(undefined);top();}
    } catch {warn("تعذّر حفظ القوالب على الجهاز.");}
    finally {wait(false);locked.current=false;}
  }
  function startCopy(){
    if(!choice || !valid)return;
    setDrafts(d=>({...d,[choice.method]:{base:choice,inputs:choice.plan.values.map(String),
      index:tierAt(choice.plan,example?.price??0)}}));
    changeMethod(choice.method);openTool("manual");popup(undefined);top();
  }
  function edit(next:Draft) {setDrafts(d=>({...d,[method]:next}));}
  function change(next:Method) {
    if(method===next)return;
    if(valid)remember(choice);
    changeMethod(next);
  }
  function choose(i:number){
    if(slot===i)return;
    remember(choice);setSlots(s=>({...s,[method]:i}));
  }
  const selectOne=useCallback((id:string)=>pick(s=>toggleId(s??new Set(),id)),[]);
  const changeProtection=useCallback((id:string)=>unlock(s=>toggleId(s,id)),[]);
  const compare=useCallback((id:string)=>{focusOn(id);popup(undefined);top();},[top]);
  function reviewNow(exceptions:boolean){
    if(!choice || !valid || draft || hidden || data.missing)return;
    const scopeTitle=selection?"تحديدكِ":(categories.find(t=>t.id===group)?.name??"المنتجات")+(query.trim()?" · "+query.trim():"");
    show({data,choice,scopeTitle,revision:book.revision,slot:help?slot:undefined,exceptions});
  }
  const options=(compact?:boolean)=><PlanOptions choice={active} book={book} slot={slot} choose={choose} example={example}
    width={width} hidden={hidden} compact={compact} pick={()=>{if(hidden)mask(false);popup("compare");}} />;
  const switcher=<MethodSwitch method={method} change={change} />;
  const invalid=isManual && !valid;
  const restrictions=invalid || !valid || !!data.missing || hidden;
  const tools=<View style={{backgroundColor:c.surface,borderBottomLeftRadius:radius.lg,borderBottomRightRadius:radius.lg,
    paddingHorizontal:14,paddingBottom:10,paddingTop:6,gap:5,borderBottomColor:c.line,borderBottomWidth:1}}>
    {tool==="templates" && !template ? <Templates items={templates} choose={t=>{apply(t);changeMethod(t.method);}}
      remove={t=>void store((entries??[]).filter(item=>item?.name!==t.name))} /> : <>
      <PanelTitle help={help} text={tool==="templates"?template!.name:headings[tool]} open={()=>{if(hidden)mask(false);popup("tiers");}} />
      {tool==="templates" ? <Button title="تغيير القالب" small variant="ghost" onPress={()=>apply(undefined)} />:switcher}
      {help && options()}
      {isManual && !hidden && <>
        <Button small variant="secondary" title={"شريحة "+(manual.index+1)+" · "+tierLabel(edited.plan,manual.index)+" ل.س"}
          onPress={()=>popup("tiers")} />
        <Field testID="personal-value" label={method==="percent"?"نسبة ربح هذه الشريحة فقط ٪":"ربح كل قطعة في هذه الشريحة بالليرة"}
          ltr keyboardType="decimal-pad" value={manual.inputs[manual.index]} maxLength={12}
          onChangeText={v=>edit({...manual,inputs:manual.inputs.map((x,i)=>i===manual.index?v:x)})}/>
        <Txt kind="caption" tone={invalid?"danger":"soft"}>{invalid?"أدخلي قيماً صحيحة ومختلفة للشرائح، بمنزلتين عشريّتين كحد أقصى.":"نقدّم منتجات هذه الشريحة. تبقى بقية الشرائح بقيمها حتى تعدّليها."}</Txt>
      </>}
    </>}
    {!!error && <Txt tone="danger">{error}</Txt>}
    {hidden && <Txt kind="small" tone="soft">الأسعار مخفية. أظهريها للمقارنة والمراجعة.</Txt>}
  </View>;
  const header=<View style={{gap:6}}>
    {tools}
    <CategoryStrip items={categories} width={width} selected={group} choose={id=>{isolate(false);setGroup(id);}} size={48} gutter={8} here={false}/>
    <View style={{paddingHorizontal:12,paddingBottom:6,gap:5}}>
      <View style={[wrap,{justifyContent:"space-between"}]}>
        <Txt kind="heading">المنتجات <Txt kind="small" tone="brand" style={bold}>{visible.length}</Txt> <Txt kind="caption" tone="soft">ل.س</Txt></Txt>
        <View style={rtlRow}>
          <Button title={draft?"إلغاء":selection?"تعديل التحديد":"تحديد"} testID="select-prices" small variant="ghost"
            onPress={()=>{isolate(false);pick(draft?undefined:new Set(selection??[]));}} />
          <IconButton icon={search?X:Search} label={search?"إغلاق البحث":"بحث في المنتجات"} onPress={()=>{searching(!search);find("");}} />
          <IconButton icon={grid?List:LayoutGrid} label={grid?"عرض القائمة":"عرض الشبكة"} onPress={()=>{setGrid(!grid);compact(false);quickChange(false);}} />
        </View>
      </View>
      {search && <Field autoFocus label="اسم المنتج" testID="pricing-search" value={query} onChangeText={find}/>}
      {draft && <View style={wrap}>
        <Button small variant="secondary" title="تحديد الظاهر" onPress={()=>pick(new Set([...draft,...data.list.map(r=>r.product.id)]))} />
        <Button small variant="ghost" title="مسح التحديد" onPress={()=>pick(new Set())} />
      </View>}
      {selected && <View style={wrap}>
        <Txt kind="small" tone="brand">محدّد {selected.size} · خارج العرض {data.offscreen}</Txt>
        {!draft && <Button small variant="ghost" title={onlySelected?"عرض الجميع":"إظهار المحدّد"} onPress={()=>{setGroup("");find("");searching(false);isolate(!onlySelected);}} />}
        {!draft && <Button small variant="ghost" title="إلغاء التحديد" onPress={()=>{select(null);isolate(false);unlock(new Set());}} />}
      </View>}
      {data.changes.length>2000 && <Txt kind="small" tone="warning">للحفظ في دفعة واحدة، اختاري تصنيفاً أو حدّدي حتى 2,000 قطعة.</Txt>}
      {!!data.missing && <Banner message="لم تعد بعض المنتجات المحدّدة متاحة. أعيدي التحديد قبل المراجعة."/>}
    </View>
  </View>;
  const render=useCallback(({item:row}:{item:PriceRow})=><PricingCard row={row} choice={valid?choice:undefined} previous={previous}
    hidden={hidden} grid={grid} width={width} focus={row.product.id===example?.id} selecting={!!draft}
    selected={!!selected?.has(row.product.id)} replace={changeProtection} toggle={selectOne} compare={help?compare:undefined}/>,
    [choice,valid,previous,hidden,grid,width,example?.id,draft,selected,changeProtection,selectOne,compare,help]);

  return <View testID="pricing-gallery" style={{flex:1,backgroundColor:c.ivory}} onLayout={e=>{
    const w=Math.floor(e.nativeEvent.layout.width);if(w>0)measure(w);
  }}>
    <View style={[rtlRow,{backgroundColor:c.heroTo,paddingHorizontal:8,minHeight:52,justifyContent:"space-between"}]}>
      <Press accessibilityRole="button" accessibilityLabel="الرجوع للمعرض" onPress={onClose}
        style={[rtlRow,{minHeight:46,minWidth:48,gap:4}]}>
        <ArrowRight color={c.onHero} size={20}/>{width>=370 && <Txt kind="small" tone="onHero" style={bold}>المعرض</Txt>}
      </Press>
      {scrolled ? <Press accessibilityRole="button" testID="change-plan" onPress={()=>help?quickChange(!quick):top()}
        style={[rtlRow,{minHeight:46,flexShrink:1,gap:6}]}>
        <Txt tone="onHero" kind="small" numberOfLines={1} style={[bold,{flexShrink:1}]}>{choice?.plan.name??headings[tool]} · تغيير</Txt>
      </Press> : <View style={[rtlRow,{gap:5}]}>
        <LiveBrandMark size={29} animated={false}/>
        {width>=320 && <Txt tone="onHero" style={{fontFamily:font.wordmark,fontSize:19}}>NatureCare</Txt>}
      </View>}
      <View style={rtlRow}>
        <IconButton dark icon={hidden?EyeOff:Eye} label={hidden?"إظهار الأسعار":"إخفاء الأسعار"} onPress={()=>mask(!hidden)}/>
        <IconButton dark icon={night?Sun:Moon} label={night?"المظهر النهاري":"المظهر الليلي"} onPress={toggleNight}/>
      </View>
    </View>
    {scrolled && quick && help && <View style={{backgroundColor:c.surface,padding:8,gap:6}}>{switcher}{options(true)}</View>}
    <FlatList key={grid?"grid":"list"} ref={listRef} data={visible} ListHeaderComponent={header}
      keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" style={{flex:1}} keyExtractor={item=>item.product.id}
      renderItem={render} numColumns={grid?2:1} columnWrapperStyle={grid?{flexDirection:"row-reverse",gap:10,paddingHorizontal:12}:undefined}
      initialNumToRender={6} maxToRenderPerBatch={6} windowSize={5}
      CellRendererComponent={grid?undefined:RowWrapper}
      onScroll={e=>{const y=e.nativeEvent.contentOffset.y;if(!scrolled && y>270)compact(true);
        else if(scrolled && y<210){compact(false);quickChange(false);}}} scrollEventThrottle={90}
      ListEmptyComponent={<View style={{padding:16}}><Txt>لا توجد منتجات مطابقة. جرّبي تصنيفاً آخر أو امسحي البحث.</Txt></View>} />
    <View style={[rtlRow,{gap:8,padding:10,backgroundColor:c.surface,borderTopWidth:1,borderTopColor:c.line}]}>
      {hidden ? <View style={{flex:1}}><Button title="إظهار الأسعار" onPress={()=>mask(false)}/></View> : draft ? <>
        <View style={{flex:1}}><Button title={"تثبيت التحديد · "+draft.size} disabled={!draft.size} onPress={()=>{select(draft);pick(undefined);}}/></View>
        <Button title="إلغاء" variant="ghost" onPress={()=>pick(undefined)} />
      </> : <>
        <View style={{flex:1}}><Button title={"مراجعة الأسعار · "+data.changes.length} testID="personal-review"
          disabled={restrictions || !(data.changes.length+data.skipped.length)} onPress={()=>reviewNow(false)}/></View>
        {!!data.skipped.length && <Button title={data.skipped.length+" بلا تغيير"} testID="pricing-skipped" small variant="ghost"
          disabled={restrictions} onPress={()=>reviewNow(true)} />}
      </>}
    </View>
    {tool==="audit" && <PersonalAudit stored={saved} units={units} onTeam={onTeam} onClose={onClose} pick={ids=>{
      select(ids);setGroup("");find("");openTool("help");top();
    }}/>}
    {pop==="compare" && <ComparePicker items={data.examples} choose={compare} close={()=>popup(undefined)} />}
    {pop==="tiers" && choice && <TierList choice={choice} example={isManual?data.list.find(r=>r.quote?.index===manual.index)?.product:example}
      tier={isManual?manual.index:undefined} edit={isManual?index=>{edit({...manual,index});popup(undefined);}:undefined}
      copy={startCopy} close={()=>popup(undefined)} save={()=>{if(valid)popup("template");else popup(undefined);}} />}
    {pop==="template" && choice && <Sheet title="حفظ الشرائح على الجهاز" busy={saving} onClose={()=>popup(undefined)}>
      <Field label="اسم القالب" maxLength={40} value={name} onChangeText={rename} error={duplicate?"الاسم مستخدم، اختاري اسماً آخر.":undefined}/>
      {!!error && <Txt tone="danger">{error}</Txt>}
      <Button title="حفظ كقالب" loading={saving} disabled={!entries || !currentTemplateName || duplicate || !valid}
        onPress={()=>void store([...(entries??[]),{...choice,name:currentTemplateName,plan:{...choice.plan,name:currentTemplateName}}],true)} />
    </Sheet>}
    {review && <PricingReview review={review} offline={offline} onClose={()=>show(undefined)} refresh={refresh}
      onSaved={(v,ticket)=>{show(undefined);onSaved(v);complete(ticket);}} />}
    {receipt && <Receipt ticket={receipt} offline={offline} close={onClose} onSaved={onSaved}/>}
  </View>;
}

function RowWrapper({children,style,onLayout,onFocusCapture}:React.ComponentProps<typeof View>) {
  return <View style={[style,{paddingHorizontal:12}]} onLayout={onLayout} onFocusCapture={onFocusCapture}>{children}</View>;
}

function Receipt({ticket,offline,close,onSaved}:{
  ticket:string; offline:boolean; close:()=>void; onSaved:(saved:SavedProfits)=>void;
}) {
  const [state,change]=useState<"saved"|"confirm"|"busy"|"restored"|"error">("saved");
  const started=useRef(false);
  async function undo(){
    if (offline || state!=="confirm" || started.current) return;
    started.current=true;change("busy");
    try {
      const data=await rpc<SavedProfits>("seller_undo_pricing_plan",{p_ticket:ticket});
      onSaved(data);change("restored");
    } catch {change("error");}
  }
  const confirming=state==="confirm" || state==="busy";
  return <Sheet title={state==="restored"?"استُعيدت الأرباح السابقة":"حُفظت أسعار زبائنكِ"} busy={state==="busy"} onClose={close}>
    {state==="saved" && <>
      <Txt>تظهر الأسعار الجديدة في معرضكِ. تبقى السلة والطلبات السابقة وأسعار الفريق كما هي.</Txt>
      <Txt kind="small" tone="soft">يمكنكِ التراجع من هنا خلال 10 دقائق، ما دامت الأسعار والأرباح لم تتغيّر.</Txt>
      <Button title="تراجع عن هذه الدفعة" variant="secondary" onPress={()=>change("confirm")} />
    </>}
    {confirming && <>
      <Txt>سنستعيد الأرباح السابقة ونزيل الأرباح التي أُضيفت لأول مرة في هذه الدفعة.</Txt>
      <Button title="تأكيد التراجع" disabled={offline} loading={state==="busy"} onPress={()=>void undo()} />
      <Button title="إلغاء" variant="ghost" disabled={state==="busy"} onPress={()=>change("saved")} />
    </>}
    {state==="error" && <Banner message="تعذّر تأكيد التراجع. أعيدي فتح مراجعة أسعاركِ للتحقّق من الأرباح الحالية."/>}
    {!confirming && <Button title="العودة للمعرض" onPress={close} />}
  </Sheet>;
}
