import { AnimatedLogo as SmallLogo } from "./AnimatedLogo";
import { sortStock, stockOrder, collectPages, type ExtraFilters, finerHistory, localHistory, type StockOrder } from "../domain/stockTools";
import { FamilyArt } from "./FieldKit";
import { useAuditEnabled, mayCount, verifyCount, savedCount, rememberCount, countScope } from "../services/quickCount";
import { useLiveRevision } from "../services/liveBus";
// Captain stock (hundreds of products): one screen for finding a product and seeing what is free to sell.
// Journey: entry (content-shaped rows) → search by name or code / scan a barcode / state filter / category → the list
// swaps → more pages → tap → detail sheet with the product's movements → restock → back.
// The server pages, searches and counts (captain_stock_page); offline, or on a server without it, the same screen
// reads the saved snapshot, read-only. Numbers belong to each product (store-wide totals add unlike products).
// NatureCare identity, RTL, card densities from the preferences; every motion has a still alternative.
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Modal, Animated, useWindowDimensions, Easing, FlatList, Image, Platform, Pressable, ScrollView, TextInput, View, type StyleProp, type ViewStyle } from "react-native";
import * as Haptics from "expo-haptics";
import { Pull, Stagger, type Refresh } from "./motion";
import { Button, FlexSwitch, Icon, RollingNumber, Sheet, StatusBadge, Text, UiContext, useMotion, useTheme } from "./primitives";
import { useAnimatedValue } from "./animation";
import { SkeletonBlock } from "./Loading";
import { BarcodeScanner, type ScanOutcome } from "./BarcodeScanner";
import { api, NetworkError } from "../services/api";
import { digits, invoiceStatusLabels, type StockInvoiceDetails } from "../domain/inventory";
import { damascusDay, shiftDay, when } from "../domain/operations34";
import {
  validPeriod, type HistoryFilter, type ProductInvoice, STOCK_PAGE, categoryKey, rowFromStock, localStockPage, narrowRows, movementIcon, movementNote, movementReference, movementTitle, movementTone, signedQty,
  type MovementPage, type StockFilter, type StockFilters, type StockPage, type StockRow, type StockState,
} from "../domain/stock";
import type { Snapshot } from "../domain/types";
import { packDone, packPairs, pairRow, type PackAction, type PackState } from "../domain/packs";
import { landRun, useToast, type PackFlow } from "@naturecare/ui";
import { PackCard, PackSheet } from "./Packs";

const native = Platform.OS !== "web";
const NONE = "بدون تصنيف";
const message = (e: unknown) => (e instanceof Error && e.message ? e.message : "تعذّر الاتصال بالخادم");

// What the captain last chose survives a trip to another tab (design reference §6: filters are kept). The server
// check is remembered too, so an older server is asked once per account and app run.
const memory: { owner: string; category: string | null; grouped: boolean; collapsed: string[]; server: boolean | null } =
  { owner: "", category: null, grouped: false, collapsed: [], server: null };

function useHaptic() {
  const { prefs } = React.useContext(UiContext);
  return useCallback(() => {
    if (prefs.haptics && native) void Haptics.selectionAsync().catch(() => {});
  }, [prefs.haptics]);
}

/** Press feedback (Motion UI 1): dips to `depth` while held and springs back. */
function Tap({ children, onPress, depth = 0.97, style, outer, ...a11y }: {
  children: React.ReactNode;
  onPress: () => void;
  depth?: number;
  outer?:StyleProp<ViewStyle>;
  style?: StyleProp<ViewStyle>;
  accessibilityRole?: "button" | "radio" | "switch";
  accessibilityLabel?: string;
  accessibilityState?: { checked?: boolean; selected?: boolean };
  testID?: string;
}) {
  const motion = useMotion();
  const v = useAnimatedValue(1);
  const to = (x: number) => {
    if (motion) Animated.spring(v, { toValue: x, useNativeDriver: native, speed: 40, bounciness: x === 1 ? 8 : 0 }).start();
  };
  return (
    <Pressable style={outer} onPressIn={() => to(depth)} onPressOut={() => to(1)} onPress={onPress} {...a11y}>
      <Animated.View style={[{ transform: [{ scale: v }] }, style]}>{children}</Animated.View>
    </Pressable>
  );
}

/** Fades and rises when the list's identity (state filter, category, grouping) changes; not on first mount. */
function SwapIn({ identity, children }: { identity: string; children: React.ReactNode }) {
  const motion = useMotion();
  const v = useAnimatedValue(1);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (!motion) { v.setValue(1); return; }
    v.setValue(0);
    return landRun(Animated.timing(v, { toValue: 1, duration: 240, easing: Easing.out(Easing.cubic), useNativeDriver: native }), () => v.setValue(1), 240);
  }, [identity, motion, v]);
  return <Animated.View style={{ opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }}>{children}</Animated.View>;
}

/** A bar that fills from the start edge (the right, in Arabic) once, when it appears. */
function Fill({ ratio, color, height, animate = true, track }: { ratio: number; color: string; height: number; animate?: boolean; track: string }) {
  const motion = useMotion();
  const run = motion && animate;
  const v = useAnimatedValue(run ? 0 : 1);
  useEffect(() => {
    if (!run) return;
    Animated.timing(v, { toValue: 1, duration: 520, delay: 80, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [run, v]);
  const pct = Math.max(0, Math.min(1, ratio)) * 100;
  return (
    <View style={{ height, borderRadius: height / 2, backgroundColor: track, overflow: "hidden", flexDirection: "row-reverse" }}>
      <Animated.View style={{ height, borderRadius: height / 2, backgroundColor: color, width: v.interpolate({ inputRange: [0, 1], outputRange: ["0%", pct + "%"] }) }} />
    </View>
  );
}

/** A number that rolls up from 0 when its sheet opens. */
function Count({ value, style }: { value: number; style: React.ComponentProps<typeof Text>["style"] }) {
  const motion = useMotion();
  const [v, setV] = useState(motion ? 0 : value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), 120);
    return () => clearTimeout(t);
  }, [value]);
  return <RollingNumber value={v} format={(n) => String(n)} style={style} />;
}

/** Freeze a read-only count at the start of the session. No quantities are written to inventory. */
const AuditContext=React.createContext<{start:()=>void;compact:boolean}|null>(null);
function AuditSheet({initial,load,total,close,chooseCategory,scope}:{
  initial?:StockRow;load?:(active:()=>boolean)=>Promise<StockRow[]>;total:number;close:()=>void;chooseCategory?:()=>void;scope:string;
}){
  const {s,colors}=useTheme();
  const tick=useHaptic();
  const {width,fontScale}=useWindowDimensions();
  const [list,setList]=useState<StockRow[]>(initial?[initial]:[]);
  const [index,focus]=useState(0),[entry,setEntry]=useState(""),[query,search]=useState("");
  const [values,setValues]=useState<Record<number,number>>({});
  const [limit,extend]=useState(30);
  const [busy,wait]=useState(false),[error,fail]=useState("");
  const [tab,pick]=useState<"all"|"gap"|"pending">("all");
  const [starting,ask]=useState(false);
  const ref=useRef<React.ComponentRef<typeof ScrollView>>(null);
  const top=()=>requestAnimationFrame(()=>ref.current?.scrollTo({y:0,animated:false}));
  const version=useRef(0), flight=useRef(false);
  const saved=savedCount(scope);
  const allowed=useAuditEnabled();
  useEffect(()=>{const seq=version;return ()=>{seq.current++}},[]);
  useEffect(()=>{
    if(!allowed||!mayCount()||initial||!list.length)return;
    rememberCount(scope,{rows:list,counts:values,at:index,entry});
  },[allowed,list,initial,scope,values,index,entry]);
  const checked=async(work:(active:()=>boolean)=>void|Promise<void>)=>{
    if(flight.current||!mayCount())return;
    const seq=++version.current;
    const active=()=>version.current===seq&&mayCount();
    flight.current=true;
    wait(true);fail("");
    try{
      if(await verifyCount()&&active())await work(active);
    }catch(e){if(active())fail(message(e))}
    finally{flight.current=false;if(active()){wait(false);ask(false)}}
  };
  const start=()=>checked(async active=>{
    if(!load)return;
    const rows=await load(active);
    if(!active())return;
    if(rows.length){setList(rows);focus(0);setValues({});setEntry("");top()}
    else fail("لا أصناف متاحة للعدّ. حدّث نتائج الجرد.");
  });
  const counted=Object.keys(values).length;
  const item=list[index];
  const move=(next:number)=>{
    tick();focus(next);setEntry(values[next]==null?"":String(values[next]));fail("");search("");pick("all");top();
  };
  const save=()=>{
    if(!mayCount()||!allowed||busy||!item)return;
    if(!entry||!/^\d{1,8}$/.test(entry)){fail("أدخل العدد الفعلي أو اختر تخطّي.");return}
    void checked(()=>{
      const wasCounted=values[index]!==undefined;
      setValues(prev=>({...prev,[index]:Number(entry)}));
      const next=list.findIndex((_,i)=>i>index&&values[i]==null);
      move(wasCounted||next<0?list.length:next);
    });
  };
  const note=(label:string)=><View style={[s.row,{gap:6,padding:10,borderRadius:12,backgroundColor:colors.soft,alignItems:"flex-start"}]}>
    <Icon name="info" size={16}/><Text style={{flex:1,fontSize:13,lineHeight:21,color:colors.muted}}>{label}</Text>
  </View>;
  const notice=error?<Text accessibilityRole="alert" style={{color:colors.red,fontSize:14}}>{error}</Text>:null;
  if(!allowed)return null;
  if(!list.length)return <Sheet title="العدّ السريع" edge onClose={close}>
    <View style={{backgroundColor:colors.navy,gap:5,padding:15,borderRadius:17}}>
      <Text style={{color:colors.accent,fontWeight:"700"}}>جرد البداية · {total} صنف</Text>
      <Text style={{fontWeight:"700",fontSize:18,color:"#fff"}}>عدّ الموجود فعلاً على الرفّ</Text>
      <Text style={{color:colors.headerText,fontSize:14}}>احسب المحجوز واستبعد ما في الطريق. راجع الفروق دون تغيير رصيد المخزون.</Text>
    </View>
    {notice}
    {busy?<StockSkeleton density="dense" count={1} label="جارٍ تجهيز الأصناف للعدّ"/>:<>
      {saved&&!starting&&<>
        <Button testID="audit-resume" field icon="note" label={(saved.at>=saved.rows.length?"مراجعة العدّ":"متابعة العدّ")+" · "+Object.keys(saved.counts).length+" من "+saved.rows.length} onPress={()=>void checked(()=>{
          setList(saved.rows);setValues(saved.counts);focus(saved.at);setEntry(saved.entry);top()
        })}/>
        <Text style={s.muted}>محفوظ مؤقتاً في جلسة التطبيق الحالية. إذا تغيّر المخزون، ابدأ عدّاً جديداً.</Text>
      </>}
      {starting&&note("بدء جرد جديد يستبدل العدّ السابق لنفس المجموعة.")}
      <Button testID="audit-start" field icon="note" outline={!!saved&&!starting} disabled={!total}
        label={starting?"استبدال العدّ السابق":saved?"بدء عدّ جديد":"بدء عدّ النتائج · "+total} onPress={()=>saved&&!starting?ask(true):void start()}/>
      {starting&&<Button outline field label="رجوع" onPress={()=>ask(false)}/>}
    </>}
    {chooseCategory&&!starting&&<Pressable accessibilityRole="button" disabled={busy} onPress={chooseCategory} style={[s.row,{minHeight:48,gap:8}]}>
      <Icon name="grid" size={18}/><Text style={{flex:1,fontWeight:"700",fontSize:15}}>اختيار تصنيف أولاً</Text><Icon name="leftArrow" size={15}/>
    </Pressable>}
  </Sheet>;
  if(!item){
    const changes=list.filter((r,i)=>values[i]!=null&&values[i]!==r.on_hand);
    const pending=list.findIndex((_,i)=>values[i]==null);
    const q=digits(query).trim().toLowerCase();
    const matches=list.map((r,i)=>({r,i})).filter(({r,i})=>(tab==="all"||(tab==="gap"?values[i]!=null&&values[i]!==r.on_hand:values[i]==null))&&(!q||r.name.toLowerCase().includes(q)||r.barcode?.toLowerCase().includes(q)));
    return <Sheet title="نتيجة العدّ" edge="details" onClose={close} scrollRef={ref} footer={
      pending>=0?<Button field testID="audit-pending" label={"متابعة العدّ · "+(list.length-counted)} icon="note" onPress={()=>move(pending)}/>:
      <Button field label="تمّت المراجعة" testID="audit-finish" icon="check" onPress={close}/>}>
      <View style={s.row}><Text style={{flex:1,fontWeight:"700"}}>المعدود {counted} من {list.length}</Text>
        <Text style={{color:changes.length?colors.warning:colors.green,fontWeight:"700"}}>فروقات {changes.length}</Text></View>
      <Fill ratio={counted/list.length} color={colors.action} height={7} track={colors.border}/>
      {note("الفروقات مقارنة برصيد بداية العدّ. لم يتغيّر رصيد المخزون. اضغط على الصنف لتعديل عدده.")}
      {list.length>1&&<>
      <View style={[s.row,{gap:4}]}>{([["all","الأصناف"],["gap","الفروقات"],["pending","المتبقي"]] as const).map(([k,label])=>
        <Pressable key={k} testID={"audit-filter-"+k} accessibilityRole="button" accessibilityState={{selected:tab===k}} onPress={()=>pick(k)}
          style={{flex:1,minHeight:48,alignItems:"center",justifyContent:"center",backgroundColor:k===tab?colors.soft:colors.card,borderRadius:11}}>
          <Text style={{fontWeight:"700",fontSize:14,color:tab===k?colors.primary:colors.muted}}>{label}</Text>
        </Pressable>)}</View>
      <TextInput value={query} onChangeText={search} style={s.input} placeholder="الصنف أو الباركود" accessibilityLabel="بحث للعدّ" placeholderTextColor={colors.muted}/></>}
      {!matches.length&&<Text style={s.muted}>{q?"لا يوجد صنف مطابق":tab==="gap"?"لا فروقات مسجّلة":"اكتمل العدّ"}</Text>}
      {matches.slice(0,limit).map(({r,i})=>{
        const diff=values[i]-r.on_hand;
        return <Pressable key={r.product_id} testID={"audit-edit-"+i} accessibilityRole="button" onPress={()=>move(i)} style={[s.row,{borderBottomWidth:1,borderColor:colors.border,minHeight:52}]}>
          <View style={{flex:1}}><Text style={{fontWeight:"700",fontSize:14}}>{r.name}</Text>
            {values[i]!=null&&<Text style={[s.muted,{fontSize:13}]}>الموجود {r.on_hand} · المعدود {values[i]}</Text>}</View>
          <Text style={{fontSize:13,color:values[i]==null?colors.muted:diff?colors.warning:colors.green}}>{values[i]==null?"لم يُعدّ":diff===0?"مطابق":(diff>0?"زيادة ":"نقص ")+Math.abs(diff)}</Text>
          <Icon name="edit" size={16}/>
        </Pressable>
      })}
      {matches.length>limit&&<Button field outline label="المزيد من الأصناف" onPress={()=>extend(limit+30)}/>}
    </Sheet>
  }
  return <Sheet title="العدّ السريع" edge onClose={close} scrollRef={ref}
    footer={<View style={[s.row,{gap:7}]}>
        <Button testID="audit-next" disabled={busy} compact={width/fontScale<375} field style={{flex:1.55}} icon="check" label={busy?"جارٍ التحقق…":values[index]!=null?"تعديل ومراجعة":index+1===list.length?"تسجيل ومراجعة":"تسجيل ومتابعة"} onPress={save}/>
        {list.length>1&&<Button compact field style={{flex:1}} outline disabled={busy} label="تخطّي" onPress={()=>move(index+1)}/>}
    </View>}>
    <View style={[s.row,{gap:6}]}>
      {index>0&&<Pressable accessibilityRole="button" accessibilityLabel="الصنف السابق" disabled={busy} onPress={()=>move(index-1)} style={s.iconButton}><Icon name="back" size={16}/></Pressable>}
      <Text accessibilityLiveRegion="polite" style={{flex:1,color:colors.muted,fontSize:14}}>الصنف {index+1} من {list.length}</Text>
      <Text style={{fontWeight:"700",fontSize:15}}>المعدود {counted}</Text>
    </View>
    <Fill key={counted} ratio={counted/list.length} color={colors.action} height={7} track={colors.border}/>
    <Stagger key={item.product_id} index={0} group="stock-count"><View style={[s.row,{gap:10}]}>
      {item.image?<Image source={{uri:item.image}} style={{width:60,height:60,borderRadius:14}} resizeMode="contain"/>:<FamilyArt name={item.category||item.name}/>}
      <View style={{flex:1}}>
        <Text style={{fontWeight:"700",fontSize:17}}>{item.name}</Text>
        <Text style={{fontSize:13,color:colors.muted}}>{[item.category,item.barcode].filter(Boolean).join(" · ")}</Text>
      </View>
    </View></Stagger>
    <Text style={{fontSize:13,color:colors.muted}}>العدد الفعلي مع المحجوز · قطعة</Text>
    <View style={[s.row,{gap:7}]}>
      <Button testID="audit-plus" disabled={busy} compact field style={{width:50,minWidth:50}} label="+" onPress={()=>{fail("");setEntry(String(Math.min(99999999,Number(entry)+1)))}}/>
      <TextInput testID="audit-qty" editable={!busy} value={entry} onChangeText={v=>{
        const text=digits(v).trim();
        if(!/^\d{0,8}$/.test(text)){fail("أدخل عدداً صحيحاً من ثمانية أرقام أو أقل.");setEntry("");return}
        setEntry(text);fail("");
      }} onSubmitEditing={save} returnKeyType="next" blurOnSubmit={false}
        accessibilityLabel="عدد القطع الفعلي" style={[s.input,{flex:1,minWidth:0,width:0,fontSize:20,textAlign:"center",fontWeight:"700",minHeight:53}]} placeholder="العدد" placeholderTextColor={colors.muted} keyboardType="number-pad"/>
      <Button testID="audit-minus" compact field style={{width:50,minWidth:50}} label="−" disabled={busy||!Number(entry)} onPress={()=>setEntry(String(Math.max(0,Number(entry)-1)))}/>
    </View>
    {notice}
    <View style={[s.row,{gap:5}]}>
      <Button testID="audit-zero" disabled={busy} style={{minWidth:58}} compact field outline label="صفر" onPress={()=>{setEntry("0");fail("")}}/>
      <Pressable testID="audit-results" disabled={busy} accessibilityRole="button" onPress={()=>move(list.length)} style={{alignItems:"center",justifyContent:"center",minHeight:48,flex:1}}>
        <Text style={{fontWeight:"700",color:colors.primary,fontSize:14}}>مراجعة ما عددته</Text>
      </Pressable>
    </View>
    {!initial&&<Text style={[s.muted,{fontSize:12}]}>يمكنك إغلاق النافذة والمتابعة قبل إغلاق التطبيق أو تسجيل الخروج.</Text>}
  </Sheet>
}
export function StockCount({data}:{data:Snapshot}){
  const {s,colors}=useTheme();
  const [open,show]=useState(false);
  const audit=React.useContext(AuditContext);
  const enabled=useAuditEnabled(show);
  if(!enabled||audit?.compact)return null;
  const close=()=>show(false);
  return <>
    <Pressable testID="stock-audit" accessibilityRole="button" onPress={()=>audit?audit.start():show(true)}
      style={[s.row,{flex:1,minHeight:48,justifyContent:"center",gap:7,borderRightWidth:1,borderRightColor:"#ffffff40"}]}>
      <Icon name="note" size={16} color={colors.accent}/><Text style={{fontWeight:"700",color:"#fff",fontSize:14}}>عدّ سريع</Text>
    </Pressable>
    {open&&<Modal visible transparent onRequestClose={close}>
      <AuditSheet scope={countScope(data)} total={data.stock.length} close={close} load={async()=>data.stock.map(r=>rowFromStock(r,Number(data.settings.low_stock||3)))}/>
    </Modal>}
  </>;
}

function SearchBar({ value, onChange, onScan }: { value: string; onChange: (v: string) => void; onScan: () => void }) {
  const { colors, s } = useTheme();
  const motion = useMotion();
  const focus = useAnimatedValue(0);
  const clear = useAnimatedValue(value ? 1 : 0);
  const {width,fontScale}=useWindowDimensions();
  useEffect(() => {
    if (motion) Animated.spring(clear, { toValue: value ? 1 : 0, useNativeDriver: native, speed: 24, bounciness: 8 }).start();
    else clear.setValue(value ? 1 : 0);
  }, [value, motion, clear]);
  const to = (x: number) => Animated.timing(focus, { toValue: x, duration: motion ? 160 : 0, useNativeDriver: false }).start();
  return (
    <Animated.View
      style={{
        flexDirection: "row-reverse",
        alignItems: "center",
        gap: 6,
        minHeight: 50,
        paddingStart: 2,
        paddingEnd: 9,
        borderRadius: 16,
        backgroundColor: colors.card,
        borderWidth: 1,
        borderColor: focus.interpolate({ inputRange: [0, 1], outputRange: [colors.border, colors.action] }),
      }}
    >
      <Icon name="search" size={20} color={colors.muted} />
      <View style={{ flex: 1, minWidth: 0 }}>
      <TextInput
        accessibilityLabel="بحث في الجرد"
        value={value}
        onChangeText={onChange}
        onFocus={() => to(1)}
        onBlur={() => to(0)}
        placeholder={width/fontScale<365?"اسم أو باركود":"الاسم أو الباركود"}
        placeholderTextColor={colors.muted}
        returnKeyType="search"
        style={[s.input, { minWidth: 0, fontSize:14, width: "100%", minHeight: 46, borderWidth: 0, backgroundColor: "transparent", paddingHorizontal: 0, paddingVertical: 0 }, Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null]}
      />
      </View>
      <Animated.View style={{ opacity: clear, display:value?"flex":"none", transform: [{ scale: clear }] }} pointerEvents={value ? "auto" : "none"}>
        <Pressable accessibilityRole="button" accessibilityLabel="مسح البحث" hitSlop={10} onPress={() => onChange("")} style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: colors.soft, alignItems: "center", justifyContent: "center" }}>
          <Icon name="x" size={16} color={colors.text} />
        </Pressable>
      </Animated.View>
      <View style={{ width: 1, height: 26, backgroundColor: colors.border }} />
      <Tap accessibilityRole="button" accessibilityLabel="مسح باركود" testID="stock-scan" depth={0.92} onPress={onScan}
        style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}>
        <Icon name="scan" size={22} color={colors.action} />
      </Tap>
    </Animated.View>
  );
}

/** All / low / out (/ reserved) as one segmented control: the pill glides to the chosen state, each state has its colour dot and count. */
function StateTabs({ value, onChange, counts, reserved }: { value: StockFilter; onChange: (f: StockFilter) => void; counts: Record<StockFilter, number>; reserved: boolean }) {
  const { colors, s } = useTheme();
  const motion = useMotion();
  const [width, setWidth] = useState(0);
  const pos = useAnimatedValue(0);
  const items: { key: StockFilter; label: string; dot?: string }[] = [
    { key: "all", label: "الكل" },
    { key: "out", label: "نفد", dot: colors.red },
    { key: "low", label: "منخفض", dot: colors.warning },
    ...(reserved ? [{ key: "reserved" as const, label: "محجوز" }] : []),
  ];
  const index = Math.max(0, items.findIndex((i) => i.key === value));
  const slot = width / items.length;
  useEffect(() => {
    const to = slot * (items.length - 1 - index);
    if (motion) Animated.spring(pos, { toValue: to, damping: 24, stiffness: 240, useNativeDriver: native }).start();
    else pos.setValue(to);
  }, [slot, index, items.length, motion, pos]);
  return (
    <View accessibilityRole="radiogroup" onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ flexDirection: "row-reverse", marginVertical: -2 }}>
      {width > 0 && <Animated.View pointerEvents="none" style={{ position: "absolute", top: 4, bottom: 4, left: 4, width: Math.max(0,slot-8), borderRadius: 11, backgroundColor: colors.action, transform: [{ translateX: pos }] }} />}
      {items.map((i) => {
        const on = i.key === value;
        return (
          <Pressable key={i.key} accessibilityRole="radio" accessibilityLabel={`${i.label} ${counts[i.key]}`} accessibilityState={{ checked: on }} onPress={() => onChange(i.key)} style={[s.row, { flex: 1, minHeight: 48, justifyContent: "center", flexWrap:"wrap", alignContent:"center", paddingVertical:6, paddingHorizontal:2, gap: 3 }]}>
            <Text style={{ fontSize: 13, lineHeight: 21, fontWeight: "700", color: on ? "#fff" : i.dot||colors.text }}>{i.label}</Text>
            <Text style={{ fontSize: 12, lineHeight: 23, paddingHorizontal:5, borderRadius:6, fontWeight:"700",
              backgroundColor:on?"#ffffff33":i.key==="out"?colors.dangerFill:i.key==="low"?colors.warningFill:colors.soft,
              fontVariant: ["tabular-nums"], color: on ? "#fff" : i.dot||colors.text }}>{counts[i.key]}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

type Density = "comfortable" | "compact" | "dense";
const stateColor = (colors: ReturnType<typeof useTheme>["colors"], state: StockState) =>
  state === "out" ? colors.red : state === "low" ? colors.warning : colors.green;

const Row = memo(function Row({ item, low, levels, index, density, onOpen }: {
  item: StockRow;
  low: number;
  levels: boolean;
  index: number;
  density: Density;
  onOpen: (item: StockRow) => void;
}) {
  const { colors, s } = useTheme();
  const state = item.state;
  const c = stateColor(colors, state);
  const tile = density === "comfortable" ? 52 : density === "compact" ? 46 : 36;
  const name = item.name;
  const {width,fontScale}=useWindowDimensions();
  if (levels && width / fontScale >= 300) return (
    <Stagger index={index} group="stock">
      <Tap accessibilityRole="button" accessibilityLabel={name+"، متاح "+item.available} onPress={()=>onOpen(item)}
        style={[s.row,{backgroundColor:colors.card,borderColor:colors.border,borderWidth:1,borderTopWidth:0,gap:0,
          minHeight:64,paddingVertical:density==="comfortable"?10:density==="compact"?6:4}]}>
        <View style={[s.row,{flex:1,minWidth:0,gap:6,paddingRight:6}]}>
          {width/fontScale>=355 && (item.image?
            <Image source={{uri:item.image}} style={{width:36,height:36,borderRadius:9}} resizeMode="contain" />:
            <FamilyArt name={item.category||name}/>)}
          <View style={{flex:1,minWidth:0}}>
            <Text numberOfLines={2} style={{fontWeight:"700",fontSize:14,lineHeight:21}}>{name}</Text>
            <Text style={{fontSize:12,lineHeight:18,color:c}}>{state==="out"?"نفد":state==="low"?"منخفض":"متاح"}</Text>
          </View>
        </View>
        {[item.on_hand,item.reserved,item.available].map((value,i)=>
          <View key={i} style={{width:"17%",alignItems:"center"}}>
            <Text style={{fontWeight:i===1?"400":"700",fontSize:i===2?18:i===1&&item.reserved>0?12:15,lineHeight:i===2?32:24, minWidth:i===2?36:0,
              paddingHorizontal:4,borderRadius:9,backgroundColor:i!==2?"transparent":state==="out"?colors.dangerFill:state==="low"?colors.warningFill:colors.successFill,
              textAlign:"center",fontVariant:["tabular-nums"],color:i===2?c:i===1?colors.muted:colors.text}}>{i===1&&item.reserved>0?"محجوز "+value:value}</Text>
          </View>)}
      </Tap>
    </Stagger>
  );
  return (
    <Stagger index={index} group="stock">
      <Tap
        accessibilityRole="button"
        accessibilityLabel={`${name}، متاح ${item.available}`}
        onPress={() => onOpen(item)}
        style={[s.card, { flexDirection: "row-reverse", alignItems: "center", gap: 12, padding: density === "dense" ? 8 : 10, paddingEnd: 14, overflow: "hidden" }]}
      >
        {state !== "ok" ? <View style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: 4, backgroundColor: c }} /> : null}
        <View style={{ width: tile, height: tile, borderRadius: 14, overflow: "hidden", backgroundColor: c + "18", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          {item.image ? <Image source={{ uri: item.image }} style={{ width: tile, height: tile }} resizeMode="cover" accessibilityIgnoresInvertColors /> : <Text style={{ color: c, fontWeight: "700", fontSize: tile * 0.42 }}>{name.charAt(0)}</Text>}
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 5 }}>
          <Text numberOfLines={density === "comfortable" ? 2 : 1} style={{ fontWeight: "700", fontSize: 16, lineHeight: 24 }}>{name}</Text>
          {density !== "dense" ? (
            <View style={[s.row, { gap: 8 }]}>
            {item.category ? <Text numberOfLines={1} style={{ color: colors.muted, fontSize: 13, lineHeight: 20, flexShrink: 1 }}>{item.category}</Text> : null}
              {levels && item.reserved > 0 ? (
                <View style={[s.row, { gap: 4, backgroundColor: colors.warningFill, borderRadius: 9, paddingHorizontal: 7 }]}>
                  <Text style={{ fontSize: 12, lineHeight: 20, color: colors.warning, fontWeight: "700" }}>محجوز {item.reserved}</Text>
                </View>
              ) : null}
            </View>
          ) : null}
          {density !== "dense" ? <Fill ratio={item.available / Math.max(10, low * 3)} color={c} track={colors.soft} height={4} animate={index < 8} /> : null}
        </View>
        <View style={{ alignItems: "center", minWidth: 54, flexShrink: 0 }}>
          <RollingNumber value={item.available} format={(n) => String(n)} style={{ color: c, fontSize: 26, lineHeight: 32, fontWeight: "700", fontVariant: ["tabular-nums"] }} />
          <Text style={{ color: state === "ok" ? colors.muted : c, fontSize: 12, lineHeight: 18, fontWeight: state === "ok" ? "400" : "700" }}>{state === "out" ? "نفد" : state === "low" ? "منخفض" : levels ? "متاح" : "متوفر"}</Text>
        </View>
      </Tap>
    </Stagger>
  );
});

/** The rows that are coming, in the rows' own shape: picture tile, name and category, the bar and the number. */
function StockSkeleton({ count = 5, density, label = "جارٍ تحميل الجرد" }: { count?: number; density: Density; label?: string }) {
  const { s } = useTheme();
  const tile = density === "comfortable" ? 52 : density === "compact" ? 46 : 36;
  return (
    <View testID="stock-loading" accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityState={{ busy: true }} style={{ gap: 10 }}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={[s.card, { flexDirection: "row-reverse", alignItems: "center", gap: 12, padding: density === "dense" ? 8 : 10, paddingEnd: 14 }]}>
          <SkeletonBlock width={tile} height={tile} radius={14} />
          <View style={{ flex: 1, gap: 8, alignItems: "flex-end" }}>
            <SkeletonBlock width={i % 2 ? "58%" : "72%"} height={14} />
            {density !== "dense" ? <SkeletonBlock width="34%" height={11} /> : null}
            {density !== "dense" ? <SkeletonBlock width="100%" height={4} /> : null}
          </View>
          <View style={{ alignItems: "center", gap: 6, minWidth: 54 }}>
            <SkeletonBlock width={34} height={24} />
            <SkeletonBlock width={30} height={10} />
          </View>
        </View>
      ))}
    </View>
  );
}

function GroupHeader({ title, total, attention, open, onToggle }: { title: string; total: number; attention: number; open: boolean; onToggle: () => void }) {
  const { colors, s } = useTheme();
  const motion = useMotion();
  const turn = useAnimatedValue(open ? 0 : 1);
  useEffect(() => {
    if (motion) Animated.timing(turn, { toValue: open ? 0 : 1, duration: 200, easing: Easing.out(Easing.cubic), useNativeDriver: native }).start();
    else turn.setValue(open ? 0 : 1);
  }, [open, motion, turn]);
  return (
    <Tap accessibilityRole="button" accessibilityLabel={`${title}، ${total} منتج، ${open ? "اضغط للطي" : "اضغط للفتح"}`} accessibilityState={{ checked: open }} depth={0.98} onPress={onToggle} style={[s.row, { gap: 10, paddingTop: 12, paddingBottom: 2, minHeight: 44 }]}>
      <View style={{ width: 28, height: 28, borderRadius: 9, backgroundColor: colors.soft, alignItems: "center", justifyContent: "center" }}>
        <Icon name="tag" size={15} color={colors.primary} />
      </View>
      <Text style={{ fontWeight: "700", fontSize: 16, flexShrink: 1 }} numberOfLines={1}>{title}</Text>
      <Text style={{ color: colors.muted, fontSize: 13, fontVariant: ["tabular-nums"] }}>{total}</Text>
      {attention ? <StatusBadge label={`${attention} يحتاج انتباه`} tone="warning" /> : null}
      <View style={{ flex: 1 }} />
      <Animated.View style={{ transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "90deg"] }) }] }}>
        <Icon name="chev" size={18} color={colors.muted} />
      </Animated.View>
    </Tap>
  );
}

function Hint({ kind, onReset }: { kind: "none" | "match" | "low" | "out" | "reserved"; onReset?: () => void }) {
  const { colors } = useTheme();
  const motion = useMotion();
  const v = useAnimatedValue(motion ? 0 : 1);
  useEffect(() => {
    if (motion) Animated.spring(v, { toValue: 1, useNativeDriver: native, speed: 12, bounciness: 10 }).start();
  }, [motion, v]);
  const good = kind === "low" || kind === "out" || kind === "reserved";
  const text = {
    none: ["لا يوجد جرد مسجّل", "عندما تستلم بضاعة تظهر هنا بكمياتها."],
    match: ["لا نتائج مطابقة", "جرّب اسماً أقصر أو امسح الفلاتر."],
    low: ["لا منتجات منخفضة", "كل منتجاتك فوق حدّ التنبيه."],
    out: ["لا منتجات نفدت", "كل منتج عندك متوفر."],
    reserved: ["لا شيء محجوز", "لا طلبات في التوصيل تحجز من مستودعك الآن."],
  }[kind];
  return (
    <View style={{ alignItems: "center", gap: 10, paddingVertical: 36, paddingHorizontal: 24 }} accessibilityLiveRegion="polite">
      <Animated.View style={{ opacity: v, transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }], width: 84, height: 84, borderRadius: 42, backgroundColor: good ? colors.successFill : colors.soft, alignItems: "center", justifyContent: "center" }}>
        <Icon name={good ? "checkc" : kind === "match" ? "search" : "box"} size={38} color={good ? colors.green : colors.muted} />
      </Animated.View>
      <Text style={{ fontWeight: "700", fontSize: 17 }}>{text[0]}</Text>
      <Text style={{ color: colors.muted, textAlign: "center" }}>{text[1]}</Text>
      {onReset ? <Button label="مسح الفلاتر" icon="refresh" outline onPress={onReset} /> : null}
    </View>
  );
}

/** One strip under the controls: why the list is the saved one, and the way back to the live one. */
function SourceNotice({ text, onRetry }: { text: string; onRetry?: () => void }) {
  const { colors, s } = useTheme();
  return (
    <View testID="stock-source-notice" accessibilityLiveRegion="polite"
      style={[s.row, { gap: 10, backgroundColor: colors.infoFill, borderRadius: 14, paddingVertical: 8, paddingStart: 12, paddingEnd: 8 }]}>
      <Icon name="inbox" size={18} color={colors.info} />
      <Text style={{ flex: 1, color: colors.info, fontSize: 13, lineHeight: 22 }}>{text}</Text>
      {onRetry ? (
        <Pressable accessibilityRole="button" accessibilityLabel="إعادة الاتصال" hitSlop={8} onPress={onRetry} style={{ minHeight: 40, justifyContent: "center", paddingHorizontal: 6 }}>
          <Text style={{ color: colors.action, fontWeight: "700", fontSize: 13 }}>إعادة الاتصال</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

// ───────── Product movements ─────────
function MovementSkeleton({ count = 3 }: { count?: number }) {
  return (
    <View testID="movements-loading" accessible accessibilityRole="progressbar" accessibilityLabel="جارٍ تحميل حركة المنتج" accessibilityState={{ busy: true }} style={{ gap: 14 }}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={{ flexDirection: "row-reverse", alignItems: "center", gap: 12 }}>
          <SkeletonBlock width={38} height={38} radius={19} />
          <View style={{ flex: 1, gap: 7, alignItems: "flex-end" }}>
            <SkeletonBlock width={i % 2 ? "46%" : "60%"} height={13} />
            <SkeletonBlock width="38%" height={11} />
          </View>
          <SkeletonBlock width={42} height={20} />
        </View>
      ))}
    </View>
  );
}

function MovementRow({ m, index, group }: { m: MovementPage["rows"][number]; index: number; group: string }) {
  const { colors, s } = useTheme();
  const tone = movementTone(m);
  const ink = tone === "in" ? colors.green : tone === "out" ? colors.red : colors.muted;
  const fill = tone === "in" ? colors.successFill : tone === "out" ? colors.dangerFill : colors.soft;
  const ref = movementReference(m);
  const title = movementTitle(m);
  return (
    <Stagger index={index} group={group}>
      <View accessible accessibilityLabel={`${title}، ${signedQty(m.qty)}${ref ? "، " + ref : ""}، ${when(m.created_at)}`}
        style={{ flexDirection: "row-reverse", alignItems: "flex-start", gap: 12 }}>
        <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: fill, alignItems: "center", justifyContent: "center" }}>
          <Icon name={movementIcon(m)} size={18} color={ink} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <View style={[s.row, { gap: 6, flexWrap: "wrap" }]}>
            <Text style={{ fontWeight: "700", fontSize: 15, lineHeight: 24 }}>{title}</Text>
            {ref ? (
              <View style={{ backgroundColor: colors.soft, borderRadius: 8, paddingHorizontal: 7 }}>
                <Text numberOfLines={1} style={{ fontSize: 12, lineHeight: 20, color: colors.primary, fontWeight: "700" }}>{ref}</Text>
              </View>
            ) : null}
          </View>
          <Text style={{ color: colors.muted, fontSize: 13, lineHeight: 21 }}>
            {when(m.created_at)}{m.qty_before != null && m.qty_after != null ? `  ·  الرصيد ${m.qty_before} ← ${m.qty_after}` : ""}
          </Text>
          {movementNote(m) ? <Text numberOfLines={2} style={{ color: colors.muted, fontSize: 13, lineHeight: 21 }}>{movementNote(m)}</Text> : null}
        </View>
        <Text style={{ color: ink, fontWeight: "700", fontSize: 18, lineHeight: 30, fontVariant: ["tabular-nums"], writingDirection: "ltr" }}>{signedQty(m.qty)}</Text>
      </View>
    </Stagger>
  );
}

/** The product's movements in the captain's warehouse: newest first, 30 at a time, with the paper behind each. */
function HistoryOptions({items,value,select}:{items:[string,string][];value:string;select:(v:string)=>void}){
  const {s,colors}=useTheme();
  return <View style={[s.row,{gap:5,flexWrap:"wrap"}]}>{items.map(([id,label])=><Pressable
    key={id} accessibilityRole="radio" accessibilityState={{checked:value===id}}
    onPress={()=>select(id)} style={{flexGrow:1,minWidth:48,minHeight:48,paddingHorizontal:7,borderRadius:12,
      alignItems:"center",justifyContent:"center",backgroundColor:value===id?colors.primary:colors.soft}}>
    <Text style={{fontWeight:"700",color:value===id?"#fff":colors.primary,fontSize:13}}>{label}</Text>
  </Pressable>)}</View>;
}
type HistorySettings = { min:string; max:string; side:string; oldest:boolean; aspect:string; status:string;
  ref:string; period:string; start:string; end:string; more:boolean };
function makeHistoryCache(){
  const entries=new Map<string,HistorySettings>();
  return {save:(key:string,settings:HistorySettings)=>entries.set(key,settings),load:(key:string)=>entries.get(key)};
}
type HistoryCache=ReturnType<typeof makeHistoryCache>;
const overviewQuery:HistoryFilter={mode:"moves",aspect:"all",status:"all",reference:"",from:"",to:""};
function ProductHistory({cache,productId,live,readonly,summary}:{cache:HistoryCache;productId:string;live:boolean;readonly:boolean;summary:React.ReactNode}){
  const [overview,setOverview]=useState(true);
  const [mode,change]=useState<"moves"|"invoices">("moves");
  const [min,setMin]=useState(""),[max,setMax]=useState(""),[side,setSide]=useState("all"),[oldest,setOldest]=useState(false);
  const clearExtra=()=>{setMin("");setMax("");setSide("all");setOldest(false)};
  const [aspect,setAspect]=useState("all"),[status,setStatus]=useState("all");
  const [period,setPeriod]=useState("all"),[ref,setRef]=useState(""),[more,setMore]=useState(false);
  const today=damascusDay();
  const [start,setStart]=useState(shiftDay(today,-6)),[end,setEnd]=useState(today);
  const {s,colors}=useTheme();
  const from=period==="custom"?start:period==="all"?"":shiftDay(today,1-Number(period));
  const to=period==="custom"?end:period==="all"?"":today;
  const query=useMemo<HistoryFilter&ExtraFilters>(()=>({mode,aspect,status,min,max,oldest,side,reference:digits(ref).trim().replace(/^#/,""),from,to}),[mode,aspect,status,ref,from,to,min,max,oldest,side]);
  const active=finerHistory(query)||!!ref||period!=="all"||aspect!=="all"||status!=="all";
  useEffect(()=>{
    if(!overview)cache.save(productId+":"+mode,{min,max,side,oldest,aspect,status,ref,period,start,end,more});
  },[cache,productId,overview,mode,min,max,side,oldest,aspect,status,ref,period,start,end,more]);
  const revision=useLiveRevision(!overview&&mode==="invoices"?"invoices":"stock",live);
  const key=JSON.stringify(query)+":"+revision;
  return <View style={{gap:8}}>
    <View style={s.row}>{[["overview","الملخّص"],["moves","الحركات"],["invoices","الفواتير"]].map(([key,title])=>{
      const active=overview?key==="overview":key===mode;
      return <Pressable key={key} accessibilityRole="tab" accessibilityState={{selected:active}} onPress={()=>{
        setOverview(key==="overview");
        if(key!=="overview"&&(overview||key!==mode)){
          const saved=cache.load(productId+":"+key);
          change(key==="moves"?"moves":"invoices");
          setMin(saved?.min??"");setMax(saved?.max??"");setOldest(saved?.oldest??false);setSide(saved?.side??"all");
          setAspect(saved?.aspect??"all");setStatus(saved?.status??"all");setRef(saved?.ref??"");setPeriod(saved?.period??"all");
          setStart(saved?.start??shiftDay(today,-6));setEnd(saved?.end??today);setMore(saved?.more??false);
        }
      }} style={{flex:1,minHeight:48,alignItems:"center",justifyContent:"center",borderBottomWidth:active?3:1,borderColor:active?colors.primary:colors.border}}>
        <Text style={{fontWeight:"700",fontSize:14,color:active?colors.primary:colors.muted}}>{title}</Text>
      </Pressable>
    })}</View>
    {overview?<>{summary}
      <Movements key={productId+":"+revision} productId={productId} live={live} readonly={readonly} query={overviewQuery} latest={()=>{clearExtra();change("moves");setOverview(false);setAspect("all");setRef("");setPeriod("all");setStatus("all")}}/>
    </>:<>

    {live && <>
      <HistoryOptions items={mode==="moves"?[["all","الكل"],["in","وارد"],["out","صادر"],["transfer","مناقلات"]]:
        [["all","الكل"],["self","ذاتية"],["admin","إدارية"]]} value={aspect} select={v=>{setAspect(v);if(v==="in"||v==="out")setSide("all")}}/>
      {mode==="invoices"&& <HistoryOptions value={status} select={setStatus}
        items={[["all","كل الحالات"],["approved","معتمدة"],["pending","معلّقة"],["rejected","مرفوضة"]]}/>}
      <View style={[s.row,{gap:6}]}>
        <Button style={{flex:1}} label={more?"طيّ الفلاتر":active?"الفترة والبحث · مفلتر":"الفترة والبحث"} outline icon="sliders" onPress={()=>setMore(!more)}/>
        {active&&<Button outline label="مسح" onPress={()=>{clearExtra();setRef("");setPeriod("all");setAspect("all");setStatus("all")}}/>}
      </View>
      {more&&<>
        <HistoryOptions value={period} select={setPeriod} items={[["all","كل الوقت"],["1","اليوم"],["7","7 أيام"],["30","30 يوماً"],["custom","فترة"]]}/>
        {period==="custom"&&<View style={[s.row,{gap:6}]}>{[start,end].map((value,i)=>
          <View key={i} style={{flex:1,minWidth:0}}><Text style={s.muted}>{i?"إلى":"من"} · سنة-شهر-يوم</Text>
            <TextInput accessibilityLabel={i?"نهاية الفترة":"بداية الفترة"} style={[s.input,{minWidth:0,width:"100%"}]} value={value}
              onChangeText={v=>(i?setEnd:setStart)(digits(v))} maxLength={10}/></View>)}</View>}
        <HistoryOptions items={[["desc","الأحدث أولاً"],["asc","الأقدم أولاً"]]} value={oldest?"asc":"desc"} select={v=>setOldest(v==="asc")}/>
        {mode==="moves"&&<>
          <HistoryOptions value={aspect} select={setAspect} items={[["sale","تسليم"],["return","مرتجع"],["invoice","فاتورة"],["adjust","جرد"],["pack","تجميع"],["unpack","تفكيك"]]}/>
          <HistoryOptions items={[["all","الاتجاهان"],["up","زيادة"],["down","نقص"]]} value={side} select={v=>{setSide(v);if(aspect==="in"||aspect==="out")setAspect("all")}}/>
        </>}
        <Text style={{fontWeight:"700"}}>{mode==="moves"?"مقدار الحركة":"كمية الصنف في الفاتورة"}</Text>
        <View style={[s.row,{gap:8}]}>{[min,max].map((value,i)=>
          <TextInput key={i} style={[s.input,{flex:1,minWidth:0,width:0}]} accessibilityLabel={i?"أقصى كمية":"أقل كمية"} keyboardType="number-pad"
            value={value} onChangeText={v=>(i?setMax:setMin)(digits(v).replace(/[^0-9]/g,"").slice(0,8))} placeholderTextColor={colors.muted} placeholder={i?"إلى":"من"}/>)}</View>
        <TextInput style={s.input} placeholderTextColor={colors.muted} placeholder="رقم المرجع أو النص" accessibilityLabel="البحث في سجل المنتج" value={ref} maxLength={60} onChangeText={setRef}/>
      </>}
      {!!from&&<Text style={s.muted}>{from} — {to} · دمشق</Text>}
    </>}
    {min&&max&&Number(min)>Number(max)?<Text accessibilityRole="alert" style={{color:colors.red}}>راجع مجال الكمية</Text>:period==="custom"&&!validPeriod(from,to)?<Text accessibilityRole="alert" style={{color:colors.red}}>راجع تاريخ البداية والنهاية</Text>:
      mode==="moves"?<Movements key={key} productId={productId} live={live} readonly={readonly} query={query}/>:
      live?<ProductInvoices key={key} product={productId} query={query}/>:<Text style={s.muted}>يتطلب سجل الفواتير اتصالاً بالخادم.</Text>}
    </>}
  </View>;
}

async function historyPage<T extends ProductInvoice|MovementPage["rows"][number]>(product:string, query:HistoryFilter&ExtraFilters, offset:number, current:()=>boolean) {
  const read=(n:number)=>api.productHistory<T>(product,query,n);
  const page=await read(offset);
  if(!finerHistory(query))return page;
  if(page.total>600)throw Error("اختر فترة أقصر لتصفية 600 حركة أو فاتورة كحد أقصى.");
  const rows=localHistory(await collectPages(page,r=>r.id,read,current),query);
  return {rows,total:rows.length};
}
function ProductInvoices({product,query}:{product:string;query:HistoryFilter&ExtraFilters}){
  const {colors,s}=useTheme();
  const [limit,extend]=useState(30);
  const [page,setPage]=useState<{rows:ProductInvoice[];total:number}>();
  const [error,setError]=useState(""),[loading,setLoading]=useState(true);
  const [invoice,setInvoice]=useState<StockInvoiceDetails>();
  const version=useRef(0);
  const load=useCallback(async(offset:number)=>{
    const seq=++version.current;
    setError("");setLoading(true);
    try {
      const result=await historyPage<ProductInvoice>(product,query,offset,()=>seq===version.current);
      if(seq===version.current)setPage(old=>({...result, rows:offset?[...(old?.rows||[]),...result.rows]:result.rows}));
    }catch(e){if(seq===version.current)setError(message(e))}
    finally{if(seq===version.current)setLoading(false)}
  },[product,query]);
  useEffect(()=>{
    const sequence=version;
    const timer=setTimeout(()=>void load(0),query.reference||finerHistory(query)?300:0);
    return ()=>{clearTimeout(timer);sequence.current++};
  },[load,query]);
  const inspect=async(id:string)=>{
    const seq=++version.current;
    setError("");setLoading(true);
    try{const entry=await api.stockInvoice(id);if(seq===version.current)setInvoice(entry)}
    catch(e){if(seq===version.current)setError(message(e))}
    finally{if(seq===version.current)setLoading(false)}
  };
  return <View testID="product-invoices" style={{gap:8}}>
    {page&&<Text style={s.muted}>فواتير الصنف · {page.total}</Text>}
    {page&&<Text style={s.muted}>{page.total>page.rows.length?"القطع المعتمدة المعروضة":"مجموع القطع المعتمدة"} · {page.rows.reduce((n,r)=>n+(r.status==="approved"?r.qty:0),0)}</Text>}
    {page?.rows.slice(0,limit).map(r=><View key={r.id} style={{gap:5,borderBottomWidth:1,borderColor:colors.border,paddingVertical:6}}>
      <Pressable disabled={loading} accessibilityRole="button" accessibilityState={{expanded:invoice?.id===r.id}}
        onPress={()=>invoice?.id===r.id?setInvoice(undefined):void inspect(r.id)} style={{minHeight:50}}>
        <Text style={{fontWeight:"700"}}>#{r.invoice_no} · {r.submitted_by_admin?"إدارية":"ذاتية"} · {invoiceStatusLabels[r.status]} · ×{r.qty}</Text>
        <Text style={s.muted}>{r.received_on} · {r.reference} · {r.source}</Text>
      </Pressable>
      {invoice?.id===r.id&&<View style={{padding:10,borderRadius:12,backgroundColor:colors.soft}}>
        <Text style={s.muted}>مجموع قطع الفاتورة · {invoice.items.reduce((n,x)=>n+x.qty,0)}</Text>
        {[...invoice.items].sort((a,b)=>Number(b.product_id===product)-Number(a.product_id===product)).map(x=><Text key={x.product_id} style={{fontWeight:x.product_id===product?"700":"400"}}>{x.name} × {x.qty}</Text>)}
        {!!invoice.note&&<Text>{invoice.note}</Text>}{!!invoice.decision_note&&<Text>{invoice.decision_note}</Text>}
      </View>}
    </View>)}
    {loading&&<MovementSkeleton count={2}/>}
    {!!error&&<Text accessibilityRole="alert" style={{color:colors.red}}>{error}</Text>}
    {page&&limit<page.rows.length&&<Button outline label="المزيد من الفواتير" onPress={()=>extend(limit+30)}/>}
    {!loading&&(error||page&&page.rows.length<page.total)?<Button outline label={error?"إعادة المحاولة":"فواتير أقدم"} onPress={()=>{extend(limit+30);void load(error?0:page?.rows.length||0)}}/>:null}
    {page?.total===0&&<Text style={s.muted}>لا فواتير مطابقة لهذا الصنف.</Text>}
  </View>;
}

function Movements({ productId, live, readonly, query, latest }: { latest?:()=>void; productId: string; live: boolean; readonly: boolean; query:HistoryFilter&ExtraFilters }) {
  const { colors, s } = useTheme();
  const [state, setState] = useState<{ page?: MovementPage; rows: MovementPage["rows"]; loading: boolean; more: boolean; error: string; missing: boolean }>(
    { rows: [], loading: live, more: false, error: "", missing: false });
  const version = useRef(0);
  const load = useCallback(async (offset: number) => {
    const v = ++version.current;
    setState((x) => ({ ...x, loading: offset === 0, more: offset > 0, error: "" }));
    try {
      const page = !finerHistory(query)&&query.aspect==="all"&&!query.reference&&!query.from ? await api.stockMovements(productId, offset)
        : {...await historyPage<MovementPage["rows"][number]>(productId,query,offset,()=>v===version.current),offset,page_size:30,on_hand:null};
      if (v !== version.current) return;
      if (!page) setState((x) => ({ ...x, loading: false, more: false, missing: true }));
      else setState((x) => ({ page, rows: offset ? [...x.rows, ...page.rows] : page.rows, loading: false, more: false, error: "", missing: false }));
    } catch (e) {
      if (v === version.current) setState((x) => ({ ...x, loading: false, more: false, error: message(e) }));
    }
  }, [productId,query]);
  useEffect(() => {
    const sequence=version;
    const timer=live?setTimeout(()=>void load(0),query.reference||finerHistory(query)?300:0):undefined;
    return () => { clearTimeout(timer);sequence.current++; };
  }, [live,load,query]);
  const [limit,extend]=useState(30);
  const total = state.page?.total ?? 0;
  const note = (icon: string, text: string, action?: React.ReactNode) => (
    <View style={[s.row, { gap: 10, backgroundColor: colors.soft, borderRadius: 14, padding: 12 }]}>
      <Icon name={icon} size={20} color={colors.muted} />
      <Text style={{ flex: 1, color: colors.muted, fontSize: 14 }}>{text}</Text>
      {action}
    </View>
  );
  if(latest&&live&&!state.loading&&!state.error&&!state.missing&&state.rows.length){
    const row=state.rows[0];
    const title=movementTitle(row);
    const reference=title==="تسليم طلب"&&row.order_no!=null?"#"+row.order_no:movementReference(row);
    const balance=row.qty_before!=null&&row.qty_after!=null?"الموجود من "+row.qty_before+" إلى "+row.qty_after:signedQty(row.qty);
    return <Pressable testID="stock-movements" accessibilityRole="button" accessibilityLabel="عرض حركات الصنف"
      accessibilityHint={[title,reference,balance].filter(Boolean).join("، ")} onPress={latest} style={[s.row,{gap:8,minHeight:52}]}>
      <Icon name="replyHistory" size={18}/>
      <View style={{flex:1}}>
        <Text style={{fontSize:15,fontWeight:"700"}}>آخر حركة</Text>
        <Text style={[s.muted,{fontSize:12}]}>{[title,reference].filter(Boolean).join(" ")} · {balance}</Text>
      </View>
      <Icon name="leftArrow" size={14}/>
    </Pressable>
  }
  return (
    <View testID="stock-movements" style={{ gap: 12 }}>
      <View style={[s.row, { gap: 8 }]}>
        <Icon name="swap" size={18} color={colors.primary} />
        <Text style={{ fontWeight: "700", fontSize: 16 }}>{latest?"آخر حركة":"حركة المنتج"}</Text>
        {state.page ? <Text style={{ color: colors.muted, fontSize: 13, fontVariant: ["tabular-nums"] }}>{total}</Text> : null}
      </View>
      {!live ? note("inbox", readonly ? "اتصل بالإنترنت لعرض حركة هذا المنتج." : "سجل الحركة غير متاح بعد على الخادم.")
        : state.missing ? note("inbox", "سجل الحركة غير متاح بعد على الخادم.")
        : state.loading ? <MovementSkeleton />
        : state.error && !state.rows.length ? (
          <View style={{ gap: 8 }}>
            <Text accessibilityRole="alert" style={{ color: colors.red, fontSize: 14 }}>{state.error}</Text>
            <Button label="إعادة المحاولة" icon="refresh" outline onPress={() => void load(0)} />
          </View>
        )
        : !state.rows.length ? note("box", "لا حركة مسجّلة لهذا المنتج في مستودعك بعد.")
        : (
          <View style={{ gap: 14 }}>
            {latest?<Pressable accessibilityRole="button" accessibilityLabel="عرض حركات الصنف" onPress={latest}>
              <MovementRow m={state.rows[0]} index={0} group={"latest:"+productId}/>
            </Pressable>:state.rows.slice(0,limit).map((m, i) => <MovementRow key={m.id} m={m} index={i} group={"movements:" + productId} />)}
            {state.more ? <MovementSkeleton count={2} /> : null}
            {state.error ? <Text accessibilityRole="alert" style={{ color: colors.red, fontSize: 13 }}>{state.error}</Text> : null}
            {!latest&&limit<state.rows.length&&<Button outline label="المزيد من الحركات" onPress={()=>extend(limit+30)}/>}
            {!latest && state.rows.length < total ? (
              <Button disabled={state.more} label={`عرض حركات أقدم (${total - state.rows.length})`} outline onPress={() => {extend(limit+30);void load(state.rows.length)}} />
            ) : null}
          </View>
        )}
    </View>
  );
}

function Detail({ cache, item, low, levels, live, readonly, onClose, onRestock, onSupply }: {
  cache:HistoryCache;
  item: StockRow;
  low: number;
  levels: boolean;
  live: boolean;
  readonly: boolean;
  onClose: () => void;
  onRestock?: () => void;
  onSupply?: () => void;
}) {
  const { colors, s } = useTheme();
  const { state, available: free, reserved: held, on_hand: onHand } = item;
  const c = stateColor(colors, state);
  const [counting,setCounting]=useState(false);
  const enabled=useAuditEnabled(setCounting);
  const tiles: [string, number, string][] = levels
    ? [["الموجود", onHand, colors.text], ["المحجوز", held, colors.warning], ["المتاح", free, c]]
    : [["الموجود", onHand, colors.text]];
  if(counting&&enabled)return <AuditSheet scope={"single:"+item.product_id} initial={item} total={1} close={()=>setCounting(false)}/>;
  return (
    <Sheet
      title="بطاقة الصنف" edge
      onClose={onClose}
      footer={
        onRestock && state !== "ok" ? (
          <View style={[s.row,{gap:8}]}>
            {onSupply&&!readonly&&<Button testID="stock-item-supply" field style={{flex:1}} label="طلب توريد" icon="truck" onPress={()=>{onClose();onSupply()}}/>}
            <Button field style={{flex:1}} label="إضافة فاتورة منتجات" icon="plus" outline onPress={() => { onClose(); onRestock(); }} /></View>
        ) : undefined
      }
    >
      <View style={{ gap: 8 }}>
        <View style={[s.row, { gap: 10 }]}>
          <View style={{ width: 61, height: 61, borderRadius: 16, overflow: "hidden", borderWidth:1,borderColor:colors.border,alignItems:"center",justifyContent:"center" }}>
            {item.image ? <Image source={{ uri: item.image }} style={{ width: 58, height: 58 }} resizeMode="contain" accessibilityIgnoresInvertColors /> : <FamilyArt name={item.category||item.name}/>}
          </View>
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={{fontWeight:"700",fontSize:17}}>{item.name}</Text>
            {item.category ? <Text style={{ color: colors.muted,fontSize:13 }}>{item.category}</Text> : null}
          </View>
        </View>
        <View style={[s.row,{backgroundColor:colors.bg,borderRadius:14,paddingVertical:9}]}>
          {tiles.map(([label,value,color],i)=><View key={label} style={{flex:1,alignItems:"center",borderRightWidth:i?1:0,borderRightColor:colors.border}}>
            <Text style={[s.muted,{fontSize:13}]}>{label}</Text>
            <Count value={value} style={{fontSize:22,fontWeight:"700",color,fontVariant:["tabular-nums"]}}/>
          </View>)}
        </View>
        <ProductHistory cache={cache} key={item.product_id} productId={item.product_id} live={live} readonly={readonly} summary={<>
          <View style={[s.row,{justifyContent:"space-between"}]}>
            <StatusBadge label={state==="out"?"نفد":state==="low"?"منخفض":"متاح"} tone={state==="out"?"danger":state==="low"?"warning":"success"}/>
            {state==="low"?<Text style={{flex:1,fontSize:13,color:colors.warning}}>يُعدّ المنتج منخفضاً عند {low} قطع أو أقل</Text>
            :state==="out"?<Text style={{flex:1,fontSize:13,color:colors.red}}>لا متاح للبيع حالياً</Text>:<Text style={s.muted}>حدّ التنبيه {low}</Text>}
          </View>
        <Text style={{ color: colors.muted, textAlign: "center",fontSize:13 }}>{levels ? `الموجود ${onHand} = المتاح ${free} + المحجوز ${held}` : `الموجود ${onHand}`}</Text>
        </>}/>
        {enabled&&<Pressable accessibilityRole="button" accessibilityLabel="عدّ هذا الصنف" onPress={()=>setCounting(true)}
          style={[s.row,{minHeight:54,gap:8,borderTopWidth:1,borderColor:colors.border}]}>
          <Icon name="note" size={18}/><View style={{flex:1}}>
            <Text style={{fontWeight:"700",fontSize:15}}>عدّ هذا الصنف</Text>
            <Text style={{fontSize:12,color:colors.muted}}>مقارنة بالموجود الفعلي</Text>
          </View><Icon name="leftArrow" size={16}/>
        </Pressable>}
        {!!item.barcode&&<View style={[s.row,{minHeight:46,borderTopWidth:1,borderColor:colors.border,gap:6}]}>
          <Icon name="scan" size={15} color={colors.muted}/>
          <Text style={{color:colors.muted,fontSize:13}}>الباركود</Text>
          <Text selectable style={{flex:1,textAlign:"left",fontSize:14,fontWeight:"700",fontVariant:["tabular-nums"],writingDirection:"ltr"}}>{item.barcode}</Text>
        </View>}
      </View>
    </Sheet>
  );
}

// ───────── Where the rows come from ─────────
type Source = "probe" | "server" | "local";
/** `key`: the filters the rows were read for; until a new filter's page arrives the rows are narrowed to it. */
type Loaded = { page: StockPage; rows: StockRow[]; key: string };

/**
 * The server when it can answer, the saved snapshot otherwise. Filters reload page one (the search waits for a pause
 * in typing); "more" appends the next page; the header's refresh reloads from page one.
 */
function useStock(data: Snapshot, readonly: boolean, filters: StockFilters, shown: number, sort:StockOrder) {
  const low = Number(data.settings.low_stock || 3);
  const [source, setSource] = useState<Source>(readonly || memory.server === false ? "local" : "probe");
  const [loaded, setLoaded] = useState<Loaded>();
  const [busy, setBusy] = useState<"" | "first" | "more">("");
  // Counts the pages read from the server: what an action answered holds until the next one arrives.
  const [pages, setPages] = useState(0);
  const [error, setError] = useState("");
  const [fallback, setFallback] = useState("");
  const version = useRef(0);
  const key = JSON.stringify(filters)+":"+sort;
  const depth = useRef({ key, through: 0 });
  const fetchPage = useCallback(async (offset: number) => {
    const v = ++version.current;
    if (depth.current.key !== key) depth.current = {key, through:0};
    // A snapshot can arrive before "more" resolves. Its replacement must include
    // the requested page too, and swap the visible rows only once.
    if (offset) depth.current.through = offset + 1;
    const through = depth.current.through;
    setBusy(offset ? "more" : "first");
    setError("");
    try {
      const page = await api.stockPage(filters, offset);
      if (v !== version.current) return;
      if (!page) {
        memory.server = false;
        setSource("local");
        setLoaded(undefined);
      } else {
        if(sort!=="priority"){
          if(page.total>1200)throw Error("حدّد تصنيفاً لترتيب هذه النتائج");
          const rows=await collectPages(page,r=>r.product_id,n=>api.stockPage(filters,n),()=>v===version.current);
          if(v!==version.current)return;
          setLoaded({page,rows:sortStock(rows,sort),key});
        } else if (!offset && through > page.rows.length) {
          const rows = await collectPages(page, r=>r.product_id, n=>api.stockPage(filters,n), ()=>v===version.current, through);
          if (v !== version.current) return;
          depth.current.through = rows.length;
          setLoaded({page, rows, key});
        } else {
          depth.current.through = offset + page.rows.length;
          setLoaded((old) => ({ page, rows: offset && old?.key === key ? [...old.rows, ...page.rows] : page.rows, key }));
        }
        memory.server = true;
        setSource("server");
        setFallback("");
        setPages((n) => n + 1);
      }
    } catch (e) {
      if (v !== version.current) return;
      // Without the server the captain keeps his saved stock to read; on a later page, the rows already shown stay.
      if (offset) setError(message(e));
      else if (e instanceof NetworkError || !loaded) {
        setSource("local");
        setLoaded(undefined);
        setFallback(message(e));
      } else setError(message(e));
    } finally {
      if (v === version.current) setBusy("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  // Going offline switches to the saved list at once; coming back asks the server again.
  useEffect(() => {
    if (readonly) {
      version.current++;
      return;
    }
    if (memory.server === false) return;
    const t = setTimeout(() => void fetchPage(0), filters.search ? 320 : 0);
    const seq=version;return () => {clearTimeout(t);seq.current++};
  }, [readonly, fetchPage, filters.search]);
  // The header's refresh (a new snapshot) reloads the first page too.
  const stamp = useRef(data.stock);
  useEffect(() => {
    if (stamp.current === data.stock) return;
    stamp.current = data.stock;
    if (!readonly && memory.server !== false) queueMicrotask(() => void fetchPage(0));
  }, [data.stock, readonly, fetchPage]);
  // Offline is the saved list whatever the server said before.
  const effective: Source = readonly ? "local" : source;
  const local = useMemo(() => (effective === "local" ? localStockPage(data.stock, low, filters, 0, sort==="priority"?shown:data.stock.length) : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [effective, data.stock, low, key, shown]);
  const retry = () => { memory.server = null; setFallback(""); setSource("probe"); void fetchPage(0); };
  // After opening or assembling boxes: page one again, so every row shows the server's numbers.
  const reload = () => { if (effective === "server") void fetchPage(0); };
  if (local) {
    return {
      source: effective, page: local, rows: sortStock(local.rows,sort).slice(0,shown), low, levels: data.stock.some((i) => i.reserved !== undefined),
      matching:true,loading: false, refreshing: false, more: false, error: "", fallback, readonly,
      loadMore: () => {}, retry, reload, stamp: pages, hasMore: local.total > shown,
    };
  }
  return {
    source: effective, page: loaded?.page, rows: !loaded ? [] : loaded.key === key ? (sort==="priority"?loaded.rows:loaded.rows.slice(0,shown)) : narrowRows(loaded.rows, filters),
    low: loaded?.page.low ?? low, levels: true,
    matching: loaded?.key===key,loading: !loaded, refreshing: !!loaded && (busy === "first" || loaded.key !== key), more: busy === "more", error, fallback, readonly,
    loadMore: () => { if (!busy && loaded) void fetchPage(loaded.rows.length); },
    retry, reload, stamp: pages, hasMore: !!loaded && loaded.page.total > (sort==="priority"?loaded.rows.length:shown),
  };
}

export function StockScreen({ data, header, actions, refresh, readonly = false, initialFilter = "all", onRestock, onSupply }: {
  data: Snapshot;
  header?: React.ReactNode;
  actions?: React.ReactNode;
  refresh?: Refresh;
  /** Offline: the saved list only, nothing asked of the server. */
  readonly?: boolean;
  /** Where the screen opens; the home stock alert opens it on what ran out or ran low. */
  initialFilter?: StockFilter;
  /** Takes the captain to the product invoices, where he adds what he received. */
  onRestock?: () => void;
  onSupply?: () => void;
}) {
  const { colors, s } = useTheme();
  const { prefs } = React.useContext(UiContext);
  const tick = useHaptic();
  if (memory.owner !== data.owner) Object.assign(memory, { owner: data.owner, category: null, grouped: false, collapsed: [], server: null });
  const [q, setQ] = useState(""),
    [filter, setFilter] = useState<StockFilter>(initialFilter),
    [category, setCategory] = useState<string | null>(memory.category),
    [grouped, setGrouped] = useState(memory.grouped),
    [listMode,setListMode]=useState(false),[display,showDisplay]=useState(false),
    [collapsed, setCollapsed] = useState<string[]>(memory.collapsed),
    [shown, setShown] = useState(STOCK_PAGE),
    [open, setOpen] = useState<StockRow | null>(null),
    [scanning, setScanning] = useState(false),
    // Boxes and sachets: the action sheet, the server's answer until the page is read again, the last action played.
    [packSheet, setPackSheet] = useState<{ pack: PackState; action: PackAction } | null>(null),
    [packAnswered, setPackAnswered] = useState<{ stamp: number; map: Record<string, PackState> }>({ stamp: -1, map: {} }),
    [packFlows, setPackFlows] = useState<Record<string, PackFlow>>({}),
    catScroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const toast = useToast();
  const {width,fontScale}=useWindowDimensions();
  const [sort,setSort]=useState<StockOrder>("priority");
  const [audit,showAudit]=useState(false);
  const enabled=useAuditEnabled(showAudit);
  const [chooseCategory,setChooseCategory]=useState(false),[guide,setGuide]=useState(false);
  const order=grouped?"priority":sort;
  const historyCache=useMemo(()=>({owner:data.owner,...makeHistoryCache()}),[data.owner]);
  const needle = digits(q.trim());
  // A remembered category the current list does not have is ignored by the server and by the snapshot alike.
  const filters = useMemo<StockFilters>(() => ({ search: needle || undefined, category: category || undefined, state: filter, grouped: !category&&(grouped||(!listMode&&!needle&&filter!=="all")) }),
    [needle, category, filter, grouped,listMode]);
  const stock = useStock(data, readonly, filters, shown, order);
  const page = stock.page;
  // A page read again carries the server's numbers: the answers kept since the action give way to it.
  const packAnswers = packAnswered.stamp === stock.stamp ? packAnswered.map : {};
  const packDoneFor = (before: PackState, action: PackAction) => (after: PackState, boxes: number) => {
    const key = before.sachet.id;
    setPackSheet(null);
    setPackAnswered((all) => ({ stamp: stock.stamp, map: { ...(all.stamp === stock.stamp ? all.map : {}), [key]: after } }));
    setPackFlows((all) => ({ ...all, [key]: { action, key: Date.now() } }));
    toast.show({ title: action === "open" ? "تم التفكيك" : "تم التجميع", message: packDone(after, action, boxes), meaning: "done" });
    stock.reload();
  };
  const categories = useMemo(() => {
    const list = page?.categories ?? [];
    return list.length > 1 || (list.length === 1 && list[0].name) ? list : [];
  }, [page?.categories]);
  const warehouseTotal = categories.length ? categories.reduce((n, c) => n + c.total, 0) : (page?.categories ?? []).reduce((n, c) => n + c.total, 0);
  // A remembered category the list no longer has (another account, another source) is ignored, not shown empty.
  const activeCategory = category && page && !page.categories.some((c) => categoryKey(c) === category) ? null : category;
  const directory=warehouseTotal>4&&!!categories.length&&!activeCategory&&!needle&&!grouped&&!listMode;
  const directoryItems=filter==="all"?categories:page?.groups||[];
  const currentFamily = warehouseTotal>4 && activeCategory && !grouped && !listMode
    ? categories.find(c=>categoryKey(c)===activeCategory) : undefined;
  const useGroups = grouped && !activeCategory;
  const counts = page?.counts ?? { all: 0, low: 0, out: 0, reserved: 0 };
  const filtering = filter !== "all" || !!activeCategory || !!needle;
  const reset = () => {
    memory.category = null;
    setQ("");
    setFilter("all");
    setCategory(null);
    setShown(STOCK_PAGE);
  };
  const pick = (f: () => void) => {
    tick();
    f();
    setShown(STOCK_PAGE);
  };
  const toggleGroup = (name: string) => {
    const next = collapsed.includes(name) ? collapsed.filter((n) => n !== name) : [...collapsed, name];
    memory.collapsed = next;
    setCollapsed(next);
  };
  const onOpen = useCallback((i: StockRow) => setOpen(i), []);
  // A scanned or typed barcode opens the product it belongs to, or says why it is not here.
  const onCode = useCallback(async (code: string): Promise<ScanOutcome> => {
    const local = () => localStockPage(data.stock, stock.low, { barcode: code }, 0, 1);
    let found: StockPage | undefined;
    if (stock.source === "local") found = local();
    else {
      try { found = await api.stockPage({ barcode: code }, 0); }
      catch (e) { if (e instanceof NetworkError) found = local(); else throw e; }
      found ??= local();
    }
    const row = found.rows[0];
    if (row) {
      setScanning(false);
      setOpen(row);
      return { kind: "close" };
    }
    if (found.match) return { kind: "missing", title: `«${found.match.name}» ليس في مستودعك`, detail: "المنتج في الكتالوج، لكن لا كمية منه عندك." };
    return { kind: "missing", title: "لا منتج بهذا الباركود", detail: "تأكد من الرقم، أو اطلب من الإدارة تسجيل الباركود على المنتج." };
  }, [data.stock, stock.low, stock.source]);
  const [dense,setDense]=useState(prefs.cardDensity==="dense");
  const [familyList,setFamilyList]=useState(false);
  const density:Density=dense?"dense":prefs.cardDensity==="comfortable"?"comfortable":"compact";
  const latest=open&&data.stock.find(x=>x.product_id===open.product_id);
  const detail=open&&(stock.rows.find(x=>x.product_id===open.product_id)??(latest?rowFromStock(latest,stock.low):open));
  const rows: React.ReactElement[] = [];
  let lastGroup: string | null = null;
  let n = 0;
  const groups = page?.groups ?? [];
  // A box and its sachets are one card, where the first of the two stood (docs/packs.ar.md).
  for (const item of packPairs(directory ? [] : stock.rows)) {
    const i = item.kind === "row" ? item.row : (item.box ?? item.sachet)!;
    const g = i.category_id ?? "none";
    if (useGroups && g !== lastGroup) {
      lastGroup = g;
      const info = groups.find((x) => categoryKey(x) === g);
      rows.push(<GroupHeader key={"g:" + g} title={i.category || NONE} total={info?.total ?? 0} attention={info?.attention ?? 0} open={!collapsed.includes(g)} onToggle={() => toggleGroup(g)} />);
    }
    if (useGroups && collapsed.includes(g)) continue;
    if (item.kind === "row") {
      rows.push(<Row key={i.product_id} item={i} low={stock.low} levels={stock.levels} index={n++} density={density} onOpen={onOpen} />);
      continue;
    }
    const pack = packAnswers[item.key] ?? item.pack;
    rows.push(<PackCard key={"pack:" + item.key} pack={pack} index={n++} flow={packFlows[item.key]} readonly={readonly || stock.source !== "server"}
      onSide={(which) => { tick(); setOpen(packAnswers[item.key] ? pairRow(pack, which, stock.low) : item[which] ?? pairRow(pack, which, stock.low)); }}
      onAction={(action) => { tick(); setPackSheet({ pack, action }); }} />);
  }
  const chipStyle = (on: boolean) => [s.chip, { minHeight: 48, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: on ? colors.action : colors.card, borderColor: on ? colors.action : colors.border }];
  const total = page?.total ?? 0;
  const loadMore = () => {
    if (stock.source === "local"||order!=="priority") setShown(shown + STOCK_PAGE);
    else stock.loadMore();
  };
  const displayActive=!!currentFamily||dense||familyList||grouped||listMode||sort!=="priority";
  const countRows=async(active:()=>boolean)=>{
    if(stock.source==="local")return sortStock(localStockPage(data.stock,stock.low,filters,0,data.stock.length).rows,order);
    const first=await api.stockPage(filters,0);
    if(!first||first.total!==total)throw Error("تغيّر الجرد. حدّث النتائج قبل العدّ.");
    const rows=await collectPages(first,r=>r.product_id,offset=>api.stockPage(filters,offset),active);
    return sortStock(rows,order);
  };
  return (
    <AuditContext.Provider value={{start:()=>showAudit(true),compact:!!currentFamily}}>
    <Pull refresh={refresh}>
      <FlatList
        // A category directory has only a header. Start the explicit list with fresh
        // measurements, but keep the same window through searches and pagination.
        key={listMode ? "products" : "browse"}
        testID="stock-list" data={stock.loading||directory?[]:rows}
        keyExtractor={item=>String(item.key)}
        initialNumToRender={8} windowSize={5} maxToRenderPerBatch={6}
        contentContainerStyle={[s.content,{gap:0,paddingHorizontal:12,paddingTop:0}]}
        keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        renderItem={({item})=><View style={{opacity:stock.refreshing?0.55:1}}>{item}</View>}
        ListHeaderComponent={<View style={{gap:6}}>
        {header}
        {!currentFamily&&actions}
        {currentFamily&&<View style={[s.row,{gap:4,marginTop:-5}]}>
          <Pressable accessibilityRole="button" onPress={()=>pick(reset)} style={[s.row,{minHeight:48,gap:3}]}>
            <View style={{transform:[{rotate:"-90deg"}]}}><Icon name="chev" size={16}/></View>
            <Text style={{fontWeight:"700",fontSize:14,color:colors.primary}}>التصنيفات</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="تغيير التصنيف" onPress={()=>setChooseCategory(true)}
            style={[s.row,{flex:1,backgroundColor:colors.card,paddingHorizontal:8,borderRadius:14,minHeight:48,gap:6}]}>
            <View style={{width:32,alignItems:"center",transform:[{scale:0.76}]}}><FamilyArt name={currentFamily.name||NONE}/></View>
            <Text style={{flex:1,fontSize:14,fontWeight:"700",color:colors.primary}}>{currentFamily.name||NONE}</Text>
            <Icon name="chev" size={15}/>
          </Pressable>
          {enabled&&<Pressable testID="stock-audit" accessibilityRole="button" accessibilityLabel="عدّ سريع" onPress={()=>showAudit(true)}
            style={{width:48,minHeight:48,alignItems:"center",justifyContent:"center"}}><Icon name="note" size={19}/></Pressable>}
        </View>}
        <View style={[s.row,{gap:8}]}><View style={{flex:1}}><SearchBar value={q} onChange={(v) => pick(() => setQ(v))} onScan={() => { tick(); setScanning(true); }} /></View>
          <Pressable accessibilityRole="button" accessibilityLabel="عرض الجرد" accessibilityHint="حجم الصفوف وطريقة عرض التصنيفات" onPress={()=>showDisplay(true)}
            style={[s.row,{borderWidth:1,borderColor:displayActive?colors.primary:colors.border,gap:6,minHeight:50,paddingHorizontal:12,borderRadius:14,backgroundColor:displayActive?colors.soft:colors.card}]}>
            <Icon name="sliders" size={17}/><Text style={{fontWeight:"700",color:colors.primary,fontSize:14}}>العرض</Text>
          </Pressable>
        </View>
        <StateTabs value={filter} onChange={(f) => pick(() => setFilter(f))} counts={counts} reserved={stock.levels} />
        {directory ? <View testID="stock-categories" style={{gap:8}}>
          {stock.refreshing&&stock.matching&&!!directoryItems.length&&<View accessibilityLiveRegion="polite" style={[s.row,{gap:6}]}>
            <SmallLogo mode="wait" size={24} variant="fetch"/><Text style={s.muted}>نحدّث الكميات…</Text>
          </View>}
          <View style={[s.row,{flexWrap:"wrap",gap:6}]}>
            {stock.refreshing&&(!stock.matching||!directoryItems.length)?<StockSkeleton density={density} count={2}/>:!directoryItems.length?<Hint kind={filter==="all"?"match":filter} onReset={reset}/>:directoryItems.map(c=>{
              const label=c.name||NONE,k=categoryKey(c);
              return <Tap outer={{flexBasis:familyList?"100%":"47%",flexGrow:1}} key={k} accessibilityRole="radio" accessibilityLabel={label+" "+c.total} accessibilityState={{checked:false}}
                onPress={()=>pick(()=>{memory.category=k;setCategory(k)})} style={[s.card,s.row,{flexGrow:1,paddingVertical:3,paddingHorizontal:7,minHeight:59,gap:6}]}>
                <FamilyArt name={label}/>
                <View style={{flex:1}}><Text style={{fontWeight:"700",fontSize:14,lineHeight:19}}>{label}</Text><Text style={[s.muted,{fontSize:12,lineHeight:19}]}><Text style={{fontWeight:"700",fontSize:13,color:colors.primary}}>{c.total}</Text> صنف</Text></View>
              </Tap>
            })}
            <Pressable accessibilityRole="button" onPress={()=>setGuide(true)} style={[s.row,{flexGrow:1,flexBasis:"47%",justifyContent:"center",minHeight:48,gap:6}]}>
              <Icon name="info" size={16}/><Text style={{fontWeight:"700",fontSize:14,color:colors.primary}}>دليل الكميات</Text>
            </Pressable>
            <Button style={{flexGrow:1,flexBasis:"47%"}} outline icon="boxes" label="عرض القائمة" onPress={()=>setListMode(true)}/>
          </View>
        </View> : categories.length&&!currentFamily ? (
          <View style={{gap:4}}>
          {(activeCategory||listMode||grouped) && <Pressable accessibilityRole="button" onPress={()=>pick(()=>{reset();setListMode(false);memory.grouped=false;setGrouped(false)})}
            style={[s.row,{minHeight:48,gap:6}]}><Icon name="grid" size={18} color={colors.primary}/><Text style={{color:colors.primary,fontWeight:"700"}}>التصنيفات</Text>
            <Text style={{flex:1}}>{categories.find(c=>categoryKey(c)===activeCategory)?.name}</Text></Pressable>}
          <ScrollView ref={catScroll} horizontal showsHorizontalScrollIndicator={false} onContentSizeChange={() => catScroll.current?.scrollToEnd({ animated: false })} testID="stock-categories" contentContainerStyle={{ flexDirection: "row-reverse", alignItems: "center", gap: 8 }}>
            {!activeCategory ? (
              <Tap accessibilityRole="switch" accessibilityLabel="عرض المنتجات حسب التصنيف" accessibilityState={{ checked: grouped }} onPress={() => pick(() => { memory.grouped = !grouped; setGrouped(!grouped); })} style={[...chipStyle(grouped), s.row, { gap: 6, borderColor: colors.action }]}>
                <Icon name="tag" size={16} color={grouped ? "#fff" : colors.action} />
                <Text style={{ color: grouped ? "#fff" : colors.action, fontSize: 14, fontWeight: "700" }}>حسب التصنيف</Text>
              </Tap>
            ) : null}
            {[null, ...categories].map((c) => {
              const k = c ? categoryKey(c) : null;
              const on = activeCategory === k;
              const count = c ? c.total : warehouseTotal;
              const label = c ? c.name || NONE : "كل التصنيفات";
              return (
                <Tap key={k || "all"} accessibilityRole="radio" accessibilityLabel={`${label} ${count}`} accessibilityState={{ checked: on }} onPress={() => pick(() => { memory.category = k; setCategory(k); })} style={[...chipStyle(on), s.row, { gap: 6 }]}>
                  <Text style={{ color: on ? "#fff" : colors.text, fontSize: 14 }}>{label}</Text>
                  <Text style={{ color: on ? "#fff" : colors.muted, fontSize: 12, fontVariant: ["tabular-nums"] }}>{count}</Text>
                </Tap>
              );
            })}
          </ScrollView></View>
        ) : null}
        {stock.source === "local" && (readonly || stock.fallback) ? (
          <SourceNotice text={readonly ? "بلا اتصال: تعرض آخر جرد محفوظ للقراءة فقط." : "تعذّر الوصول إلى الخادم؛ تعرض آخر جرد محفوظ."} onRetry={readonly ? undefined : stock.retry} />
        ) : null}
        {!!stock.error&&<SourceNotice text={stock.error} onRetry={stock.retry}/>}
        {directory ? null : stock.loading ? (
          <StockSkeleton density={density} />
        ) : stock.rows.length ? (
          <>
            <SwapIn identity={`${filter}|${activeCategory}|${useGroups}`}>
            {(!currentFamily||filter!=="all"||needle||total>stock.rows.length)&&<View style={[s.row, { justifyContent: "space-between", minHeight: 28 }]}>
              <Text testID="stock-count" accessibilityLiveRegion="polite" style={{ color: colors.muted, fontSize: 13 }}>{total > stock.rows.length ? `عرض ${stock.rows.length} من ${total} منتج` : `${total} منتج`}</Text>
              {filtering ? (
                <Pressable accessibilityRole="button" accessibilityLabel="مسح الفلاتر" hitSlop={10} onPress={() => pick(reset)}>
                  <Text style={{ color: colors.action, fontSize: 13, fontWeight: "700" }}>مسح الفلاتر</Text>
                </Pressable>
              ) : null}
            </View>}
            {stock.levels&&width/fontScale>=300&&<View style={[s.row,{gap:0,backgroundColor:colors.soft,minHeight:48,borderTopLeftRadius:14,borderTopRightRadius:14}]}>
              <Pressable accessibilityRole="button" accessibilityLabel="دليل الكميات" onPress={()=>setGuide(true)} style={[s.row,{flex:1,gap:6,minHeight:48,paddingRight:12}]}>
                <Text style={{fontSize:13,fontWeight:"700"}}>الصنف</Text><Icon name="info" size={15}/>
              </Pressable>
              {["موجود","محجوز","متاح"].map(t=><Text key={t} style={{width:"17%",textAlign:"center",fontWeight:"700",fontSize:12,color:colors.primary}}>{t}</Text>)}
            </View>}
            </SwapIn>
          </>
        ) : stock.refreshing || stock.source === "probe" ? (
          <StockSkeleton count={3} density={density} />
        ) : (
          <Hint kind={!warehouseTotal ? "none" : needle || activeCategory ? "match" : filter === "all" ? "match" : filter} onReset={warehouseTotal && filtering ? reset : undefined} />
        )}
        </View>}
        ListFooterComponent={!directory&&stock.rows.length?<View style={{gap:8}}>
            {stock.more ? <StockSkeleton count={2} density={density} label="جارٍ تحميل المزيد" /> : null}
            {stock.error ? (
              <View style={[s.row, { gap: 8 }]}>
                <Text accessibilityRole="alert" style={{ flex: 1, color: colors.red, fontSize: 13 }}>{stock.error}</Text>
                <Button label="إعادة المحاولة" icon="refresh" outline onPress={loadMore} />
              </View>
            ) : null}
            {stock.hasMore && !stock.more && !stock.error ? <Button label={`عرض المزيد (${total - stock.rows.length})`} outline onPress={loadMore} /> : null}
        </View>:undefined}
      />
    </Pull>
      {audit&&enabled&&<Modal visible transparent onRequestClose={()=>showAudit(false)}>
        <AuditSheet scope={countScope(data,!needle&&!category&&filter==="all"?"full":JSON.stringify(filters))} close={()=>showAudit(false)} total={stock.refreshing?0:total} load={countRows}
          chooseCategory={categories.length?()=>{showAudit(false);setChooseCategory(true)}:undefined}/>
      </Modal>}
      {chooseCategory&&<Modal visible transparent onRequestClose={()=>setChooseCategory(false)}>
        <Sheet title="التصنيفات" edge onClose={()=>setChooseCategory(false)}>
          {categories.map(c=>{
            const key=categoryKey(c),name=c.name||NONE;
            return <Pressable key={key} accessibilityRole="radio" accessibilityState={{checked:key===activeCategory}}
              onPress={()=>pick(()=>{memory.category=key;setCategory(key);setChooseCategory(false)})}
              style={[s.row,{minHeight:50,paddingHorizontal:8,borderRadius:14,backgroundColor:key===activeCategory?colors.soft:colors.card}]}>
              <FamilyArt name={name}/><Text style={{flex:1,fontSize:14,fontWeight:"700"}}>{name}</Text>
              <Text style={s.muted}>{c.total} صنف</Text>{key===activeCategory&&<Icon name="check" size={17}/>}
            </Pressable>
          })}
        </Sheet>
      </Modal>}
      {guide&&<Modal visible transparent onRequestClose={()=>setGuide(false)}>
        <Sheet title="دليل الكميات" edge onClose={()=>setGuide(false)}>
          {[[ "موجود","كل القطع في عهدتك، بما فيها المحجوز."],["محجوز","قطع مرتبطة بطلبات ولا يمكن بيعها مجدداً."],["متاح","الموجود بعد استبعاد المحجوز. هذه الكمية التي يمكنك بيعها."]].map(([label,info])=>
            <View key={label} style={[s.row,{padding:12,borderRadius:14,backgroundColor:colors.soft}]}>
              <Text style={{width:68,fontWeight:"700",fontSize:15,color:colors.primary}}>{label}</Text>
              <Text style={{flex:1,fontSize:14}}>{info}</Text>
            </View>)}
          <Text style={s.muted}>حدّ التنبيه {stock.low} قطع. يظهر «نفد» عندما لا يتبقى متاح للبيع.</Text>
        </Sheet>
      </Modal>}
      {display&&<Modal visible transparent onRequestClose={()=>showDisplay(false)}>
        <Sheet title="تنسيق الجرد" edge onClose={()=>showDisplay(false)} footer={<View style={[s.row,{gap:7}]}>
          <Button compact field style={{flex:1.13}} icon="check" label={stock.refreshing?"عرض النتائج":"عرض النتائج · "+total} onPress={()=>showDisplay(false)}/>
          <Button compact field outline style={{flex:1}} icon="refresh" label="إعادة ضبط" onPress={()=>pick(()=>{
            reset();setSort("priority");setDense(prefs.cardDensity==="dense");setFamilyList(false);setListMode(false);memory.grouped=false;setGrouped(false);
          })}/>
        </View>}>
          {currentFamily&&(data.peerAvailable||data.holds!==undefined&&!readonly)&&actions}
          <Text style={{fontWeight:"700",fontSize:17}}>ترتيب الأصناف</Text>
          <View style={[s.row,{gap:7,flexWrap:"wrap"}]}>
            {(Object.keys(stockOrder) as StockOrder[]).map(k=>
              <Pressable key={k} accessibilityRole="radio" accessibilityState={{checked:order===k}}
                onPress={()=>pick(()=>{setSort(k);if(grouped&&k!=="priority"){memory.grouped=false;setGrouped(false);setListMode(true)}})}
                style={[s.row,{flexGrow:1,flexBasis:"47%",minHeight:48,justifyContent:"center",borderRadius:12,gap:6,borderWidth:1,
                  borderColor:order===k?colors.primary:colors.border,backgroundColor:order===k?colors.soft:colors.card}]}>
                {order===k&&<Icon name="check" size={15}/>}<Text style={{fontWeight:"700",color:order===k?colors.primary:colors.muted,fontSize:14}}>
                  {k==="available"?"الأقل متاحاً":stockOrder[k]}</Text>
              </Pressable>)}
          </View>
          <View>
            <View style={[s.row,{minHeight:56,borderBottomWidth:1,borderColor:colors.border}]}>
              <Text style={{flex:1,fontSize:15,fontWeight:"700"}}>تكثيف الصفوف</Text>
              <FlexSwitch label="تكثيف الصفوف" value={dense} onChange={setDense}/>
            </View>
            <View style={[s.row,{minHeight:56}]}>
              <Text style={{flex:1,fontSize:15,fontWeight:"700"}}>دليل التصنيفات كقائمة</Text>
              <FlexSwitch label="دليل التصنيفات كقائمة" value={familyList} onChange={setFamilyList}/>
            </View>
          </View>
          {!!categories.length&&<>
            <Text style={{fontWeight:"700",fontSize:17}}>التصنيف</Text>
            <View>
              {[null,...categories].map(c=>{
                const key=c?categoryKey(c):null,selected=key===activeCategory;
                return <Pressable key={key||"all"} accessibilityRole="radio" accessibilityState={{checked:selected}}
                  onPress={()=>pick(()=>{memory.grouped=false;setGrouped(false);setListMode(false);memory.category=key;setCategory(key)})}
                  style={[s.row,{minHeight:48,gap:8,paddingHorizontal:6,borderBottomWidth:1,borderColor:colors.border}]}>
                  <Icon name={selected?"checkc":c?"tag":"grid"} size={18}/>
                  <Text style={{fontWeight:"700",fontSize:15,flex:1}}>{c?c.name||NONE:"كل التصنيفات"}</Text>
                  <Text style={{fontWeight:"700",fontSize:13,paddingHorizontal:6,backgroundColor:colors.soft,borderRadius:8,color:colors.primary}}>{c?c.total:warehouseTotal}</Text>
                  <Icon name="leftArrow" size={15}/>
                </Pressable>
              })}
            </View>
          </>}
          <View style={[s.row,{flexWrap:"wrap",gap:6}]}>
            {(["التصنيفات","قائمة الأصناف","تجميع حسب التصنيف"] as const).map((label,i)=>
              <Button key={label} field compact style={{flexGrow:1,flexBasis:112}} label={label} disabled={!categories.length&&i!==1} outline={directory?i!==0:grouped?i!==2:i!==1}
                onPress={()=>{reset();setListMode(i===1);memory.grouped=i===2;setGrouped(i===2);showDisplay(false)}}/>)}
          </View>
          <Text style={s.muted}>الموجود يشمل المحجوز. المتاح هو ما يمكنك بيعه بعد استبعاد المحجوز.</Text>
        </Sheet>
      </Modal>}
      {detail ? <Modal visible transparent onRequestClose={()=>setOpen(null)}><Detail cache={historyCache} item={detail} low={stock.low} levels={stock.levels} live={stock.source === "server" && !readonly} readonly={readonly} onClose={() => setOpen(null)} onRestock={onRestock} onSupply={onSupply} /></Modal> : null}
      {packSheet ? <PackSheet pack={packSheet.pack} action={packSheet.action} onClose={() => setPackSheet(null)} onDone={packDoneFor(packSheet.pack, packSheet.action)} /> : null}
      {scanning ? (
        <BarcodeScanner title="البحث بالباركود" hint="امسح باركود المنتج لتفتح بطاقته وحركته." onCode={onCode} onClose={() => setScanning(false)} />
      ) : null}
    </AuditContext.Provider>
  );
}
