import { matchesEntry } from "../domain/directory";
import { LayoutOptions } from "./OrderLayout";
import { Band, FamilyArt, Tool } from "./FieldKit";
// «تفضيلات الكابتن», arranged like the marketer's (owner, 2 December 2026): six section tiles, grouped cards of divided
// rows, segmented choices and switches from the shared kit, and one draft for everything. Since 2 December 2026 the foot
// is the same «N تغييرات · تجاهل · مراجعة» bar as every marketer setting (owner): nothing changes in the app until
// «مراجعة» lists each change as before ← after with its own undo and «اعتماد التفضيلات» applies them; each tile with
// changes not applied carries a gold dot. Leaving with changes (the back button, Android back, a tab) asks first: apply
// and leave, leave without saving, or keep editing. A new theme lands with a circular reveal.
// The foot shows only while something waits. The cards kept on the server (follow-up and WhatsApp in «الطلبات», the
// shipping settings) report their changes to the same bar and are applied with the same press (PendingChanges).
import React, { useContext, useEffect, useMemo, useRef, useState } from "react";
import { Platform, Pressable, ScrollView, View, TextInput, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import * as Haptics from "expo-haptics";
import { suggestion, previewCart } from "../domain/salePreset";
import { cartTotals, type CartLine } from "../domain/operations";
import { money } from "../domain/model";
import { scanKeysAvailable } from "../services/scanKeys";
import { ChangeRow, changesCount, draftChanges, PrefAction, PrefChoice, PrefDraftFooter, PrefGroup, PrefRow, PrefSectionBody, PrefSections, undoChange, useToast,
  type PrefSectionItem } from "@naturecare/ui";
import { Button, FlexSwitch, Icon, RtlStrip, Sheet, Text, UiContext, useKeyboardHold, useMotion, useTheme } from "./primitives";
import Reanimated, { FadeOut, LinearTransition, ReduceMotion } from "react-native-reanimated";
import { EASE_IN_OUT, EASE_OUT } from "./easing";
import { prefFields, sectionOf } from "../domain/prefChanges";
import { PendingProvider, usePendingRegistry } from "./PendingChanges";
import { CircularReveal, NavShapePreview, ThemeList, ThemePreview } from "./ThemeStudio";
import { NavEditor } from "./NavEditor";
import { OrderCard } from "./OrderCard";
import { palettes } from "./palettes";
import { defaultLenses, lensKeys, lensLabels, parseLenses, serializeLenses, sortChoices, type Lens, type LensKey } from "../domain/lens";
import { defaults, normalizePreferences, type Preferences } from "../domain/preferences";
import type { Order } from "../domain/types";

const footerFrame = LinearTransition.duration(200).easing(EASE_IN_OUT);
// An undone review row fades out in place while the rows under it glide up; the sheet's frame carries the height.
// The fade is opacity only, so it plays under reduced motion too; only the glide is skipped then.
const rowExit = FadeOut.duration(150).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);
const rowMove = LinearTransition.duration(200).easing(EASE_IN_OUT);
type SectionKey = "look" | "nav" | "cards" | "orders" | "delivery" | "money" | "sale" | "shipping";
const terms:Record<SectionKey,string>={
  look:"اللون والخط والحركة والاهتزاز والصوت",nav:"شاشة البداية والشريط والاختصارات",
  cards:"كثافة البطاقة والسحب والاتصال",orders:"ترتيب الجولة والمناطق ورسائل واتساب والتذكير",
  delivery:"سلة التجهيز وتأكيد التسليم والباركود",money:"خصوصية الرصيد ومبالغ الإشعارات",
  sale:"المنتجات والسلة والسعر والربح والمفضلة",shipping:"الجاهزية والاسترداد والرسوم",
};
const sections: { key: SectionKey; title: string; short?: string; icon: string }[] = [
  { key: "look", title: "المظهر", icon: "palette" },
  { key: "nav", title: "التنقل", icon: "home" },
  { key: "cards", title: "البطاقات", icon: "receipt" },
  { key: "orders", title: "الطلبات", icon: "box" },
  { key: "delivery", title: "التسليم", icon: "truck" },
  { key: "sale", title: "البيع الخاص", short: "البيع", icon: "cart" },
  { key: "money", title: "المال", icon: "wallet" },
  // Only for a shipping officer: days per area, collection fees per company and the pickup reminder, each saved on its own.
  { key: "shipping", title: "الشحن", icon: "pin" },
];
/** The preferences each section edits: they come back with «استعادة الافتراضي» (the dots and the count read prefFields). */
const sectionPrefs: Record<SectionKey, (keyof Preferences)[]> = {
  look: ["theme", "font", "motion", "haptics", "telecomSounds"],
  nav: ["home", "navStyle", "navTabs", "navPlus"],
  cards: ["hand","quickAction","swipeOrder","swipeFast","cardDensity", "cards", "cardAddress", "cardNote", "cardContacts", "cardItems"],
  orders: ["lenses", "reorder", "askPlan", "manualOrders", "areaOrder", "statusOrder"],
  delivery: ["deliveryHold", "basketView", "basketCount", "basketSide", "scanVolumeKey"],
  sale: ["saleStart","saleLayout","saleMargin","saleQuick","saleAvailable","saleAgain"],
  money: ["hideBalance", "hideNotificationAmounts", "privateProfit"],
  shipping: [],
};
const edited = Object.values(sectionPrefs).flat();
const differs = (a: Preferences, b: Preferences, keys: (keyof Preferences)[]) => keys.filter((k) => a[k] !== b[k]).length;

// Sample order for the card preview (no real customer).
const sampleOrder = {
  id: "preview",
  order_no: 128,
  captain_id: "",
  status: "in_delivery",
  customer_name: "سارة أحمد",
  customer_phone: "0944000000",
  customer_address: "دمشق، المزة، شارع الجلاء، بناء 4",
  total: 65000,
  items_total: 60000,
  delivery_fee: 5000,
  created_at: new Date().toISOString(),
  status_at: new Date().toISOString(),
  note: "يرجى الاتصال قبل الوصول",
  order_items: [
    { id: "p1", product_id: "p1", qty: 2, unit_price: 25000, list_price: 25000, products: { name: "مجموعة العناية اليومية" } },
    { id: "p2", product_id: "p2", qty: 1, unit_price: 10000, list_price: 10000, products: { name: "زيت الأرغان" } },
  ],
} as unknown as Order;

type Leave = (() => void) | null;

export function PreferencesScreen({security,profile,signOut,preview, start, cart=[], currency="ل.س", value, save, onBack, backLabel = "رجوع إلى حسابي", followups, shipping, onGuard }: {
  value: Preferences;
  start?:SectionKey;
  security:()=>void;
  profile:()=>void;
  signOut:()=>void;
  preview:(destination:Preferences["home"])=>void;
  cart?:CartLine[];
  currency?:string;
  /** Saves the whole draft; rejects with a message when it could not. */
  save: (next: Preferences) => Promise<void>;
  onBack: () => void;
  backLabel?: string;
  /** 3.4: follow-up and WhatsApp settings kept on the server for the captain's account. */
  followups?: (order: number) => React.ReactNode;
  /** The shipping officer's settings (ShippingSettings); its section shows only when given. */
  shipping?: React.ReactNode;
  /** The app asks this before it leaves the screen another way (Android back, a tab): true when it held the way out. */
  onGuard: (guard: ((proceed: () => void) => boolean) | null) => void;
}) {
  const { colors, s } = useTheme();
  const motion = useMotion();
  const keyboardHold = useKeyboardHold();
  const ui = useContext(UiContext);
  const [draft, setDraft] = useState(value);
  const [find,search]=useState(false);
  const [needle,query]=useState("");
  const [directory,showDirectory]=useState(!start);
  const [messages,showMessages]=useState(false);
  const [saleShelf,setShelf]=useState(false);
  const {width,fontScale}=useWindowDimensions();
  const wide=width/(fontScale*(value.font==="large"?1.15:1))>=318;
  const [section, setSection] = useState<SectionKey>(start??"look");
  const [direction, setDirection] = useState<"forward" | "back">("forward");
  const [leaving, setLeaving] = useState<Leave>(null);
  const [reveal, setReveal] = useState<{ x: number; y: number; color: string } | null>(null);
  const pending = useRef<{ next: Preferences; resolve: () => void; reject: (e: Error) => void } | null>(null);
  // A change saved elsewhere (another device, a sign-in) replaces an untouched draft; a touched one is kept. While this
  // screen saves, the preferences pass through the draft and, on a failure, back again: none of that is adopted.
  const [base, setBase] = useState(value);
  const [saving, setSaving] = useState(false);
  if (base !== value) {
    setBase(value);
    if (!saving && !differs(draft, base, edited)) setDraft(value);
  }
  const list = useMemo(() => draftChanges(value, draft, prefFields), [value, draft]);
  // The cards that save their own settings (follow-up messages, shipping days, fees and reminder) report here too: one bar,
  // one count, one approval for the whole screen. The review lists the preferences; the cards' changes go with them.
  const cards = usePendingRegistry();
  const own = list.length;
  const changes = own + cards.count;
  const [reviewing, setReviewing] = useState(false);
  const [reviewError, setReviewError] = useState("");
  const closeReview = useRef<(() => void) | null>(null);
  const toast = useToast();
  const [applying, setApplying] = useState(false);
  // Leaving another way while the review is open closes the review and asks the same question.
  useEffect(() => {
    onGuard(changes ? (proceed) => { closeReview.current?.(); setLeaving(() => proceed); return true; } : null);
    return () => onGuard(null);
  }, [changes, onGuard]);
  // Nothing left to review (the last change undone, all discarded or applied): the review closes itself. While saving,
  // the preferences pass through the draft (and back on a failure), so that moment is not an empty review.
  useEffect(() => { if (!changes && !saving) closeReview.current?.(); }, [changes, saving]);
  const discard = () => { tick(); setDraft(value); cards.discardAll(); setLeaving(null); };
  const undo = (key: string) => { tick(); setDraft((d) => undoChange(d, value, prefFields, key)); };

  const tick = () => {
    if (value.haptics && Platform.OS !== "web") void Haptics.selectionAsync().catch(() => {});
  };
  const set = (patch: Partial<Preferences>) => {
    tick();
    setDraft((d) => ({ ...d, ...patch }));
    setLeaving(null);
  };
  // Switching sections keeps the bar in view: deep in a long section, the next one starts at its top.
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const y = useRef(0);
  const pick = (key: SectionKey,whats=false) => {
    tick();showMessages(whats);showDirectory(false);setShelf(false);
    const from = sections.findIndex((x) => x.key === section), to = sections.findIndex((x) => x.key === key);
    setDirection(to > from ? "forward" : "back");
    setSection(key);
    scroll.current?.scrollTo({y:0,animated:false});
  };
  const back = () => {
    if(find){search(false);query("");return;}
    if(!directory&&!start){showDirectory(true);showMessages(false);scroll.current?.scrollTo({y:0,animated:false});return;}
    if (changes) setLeaving(() => onBack);
    else onBack();
  };
  // The saved preferences are normalised (a tab that no longer fits the bar is dropped): the draft follows them.
  // A storage failure on the phone reads as a sentence the captain can act on, never the system's own message.
  const commit = (next: Preferences) => {
    setSaving(true);
    return save(next).then(
      () => { setDraft(normalizePreferences(next)); setSaving(false); },
      () => { setSaving(false); throw new Error("تعذّر حفظ التفضيلات على هذا الهاتف. بقيت تغييراتك هنا؛ حاول مجدداً."); },
    );
  };
  const applyOwn = (at: { x: number; y: number }) =>
    new Promise<void>((resolve, reject) => {
      const next = draft;
      if (motion && next.theme !== value.theme) {
        pending.current = { next, resolve, reject };
        setReveal({ x: at.x, y: at.y, color: palettes[next.theme].bg });
      } else commit(next).then(resolve, reject);
    });
  // The preferences first (a theme change plays its reveal), then each card's change; a card that is not ready says why.
  const apply = async (at: { x: number; y: number }) => {
    // A card that is not ready stops everything before anything is saved (applyAll throws first, showing its fields).
    if (cards.problem) await cards.applyAll();
    if (own) await applyOwn(at);
    await cards.applyAll();
  };
  const reset = () => {
    const next = { ...draft };
    for (const k of edited) (next as Record<string, unknown>)[k] = defaults[k];
    set(next);
  };

  const icon = (name: string) => <Icon name={name} size={18} color={colors.primary} />;
  const toggle = (key: keyof Preferences, title: string, iconName: string, detail?: string, testID?: string) => (
    <PrefRow key={key} icon={icon(iconName)} title={title} detail={detail}>
      <FlexSwitch testID={testID} label={title} value={draft[key] as boolean} onChange={(v) => set({ [key]: v })} />
    </PrefRow>
  );
  const choice = <K extends string>(key: keyof Preferences, title: string, iconName: string, options: { key: K; label: string; accessibilityLabel?: string; testID?: string }[], detail?: string) => (
    <PrefChoice key={key} icon={icon(iconName)} title={title} detail={detail} value={draft[key] as K} options={options} onChange={(v) => set({ [key]: v })} />
  );
  const tiles: PrefSectionItem<SectionKey>[] = sections.filter((x) => x.key !== "shipping" || shipping).map((x) => ({
    key: x.key, title: x.title, short: x.short, dot: list.some((c) => sectionOf(c.key) === x.key) || cards.sections.has(x.key),
    icon: (color) => <Icon name={x.icon} size={20} color={color} />,
  }));
  const impact = cart.length && (value.privateProfit!==draft.privateProfit||value.saleMargin!==draft.saleMargin) ? (
    <Text style={{padding:12,color:colors.primary,fontWeight:"700"}} accessibilityLiveRegion="polite">
      سلتك قبل حسم الطلب · من {money(cartTotals(cart,value.privateProfit).total,currency)} إلى {money(cartTotals(previewCart(cart,value,draft),draft.privateProfit).total,currency)}
    </Text>
  ) : null;
  const routes:{key:string;title:string;icon:string;detail:string}[]=[

    {key:"cards",title:"بطاقات الطلبات",icon:"receipt",detail:"التفاصيل والسحب"},
    {key:"orders",title:"ترتيب الجولة",icon:"sort",detail:"الحالات والمناطق والمواعيد"},
    {key:"delivery",title:"التجهيز والتسليم",icon:"box",detail:"التأكيد والسلة والباركود"},
    ...(followups?[{key:"messages",title:"رسائل واتساب",icon:"wa",detail:"لم يردّ، الهاتف مغلق"}]:[]),
    ...(shipping?[{key:"shipping",title:"إعدادات الشحن",icon:"truck",detail:"المواعيد ورسالة الاستلام"}]:[]),
    {key:"nav",title:"البداية والشريط",icon:"grid",detail:"شاشة البدء واختصارات التنقل"},
    {key:"look",title:"المظهر والحركة",icon:"palette",detail:"الألوان والخط وتقليل الحركة"},
    {key:"money",title:"الخصوصية والأمان",icon:"shield",detail:"الرصيد والبصمة على هذا الجهاز"},
    {key:"security",title:"التنبيهات والتحديث",icon:"bell",detail:"فحص الاتصال والإصدار"},
    {key:"profile",title:"الملف الشخصي",icon:"user",detail:"الهاتف والحساب"}
  ];
  const delivery = routes.filter(r=>["cards","orders","delivery","messages","shipping"].includes(r.key));
  const personal = routes.filter(r=>!delivery.includes(r));
  const destinations = [...routes,{key:"sale",title:"البيع الخاص",icon:"bag",detail:terms.sale}];
  const matches = destinations.filter(r=>matchesEntry(needle, r.title,r.detail,terms[r.key as SectionKey]));
  const openSetting = (key:string)=>{
    search(false);query("");
    if(key==="profile")profile();
    else if(key==="security")security();
    else if(key==="messages")pick("orders",true);
    else pick(key as SectionKey);
  };
  const tile=(r:typeof routes[number])=><Pressable key={r.key} testID={"settings-"+r.key} accessibilityRole="button"
              onPress={()=>openSetting(r.key)} style={({pressed})=>[s.card,{width:wide?"48%":"100%",flexGrow:1,paddingHorizontal:12,paddingVertical:11,minHeight:77, borderRadius:13,gap:3,
                backgroundColor:pressed?colors.soft:colors.card,justifyContent:"center"}]}>
              <View style={[s.row,{gap:5}]}><Icon name={r.icon} size={19}/><Text style={{fontSize:15,flexShrink:1,fontWeight:"700"}}>{r.title}</Text>
              {tiles.find(t=>t.key===r.key)?.dot&&<View style={{width:7,height:7,borderRadius:4,backgroundColor:colors.accent}}/>}</View>
              <Text style={{fontSize:13,lineHeight:21,color:colors.muted}}>{r.detail}</Text>
            </Pressable>;
  const sectionName=messages?"رسائل واتساب":routes.find(r=>r.key===section)?.title??"البيع الخاص";
  const look = { theme: draft.theme, font: draft.font, navStyle: draft.navStyle };

  return (
    <PendingProvider registry={cards.registry}>
    <View style={{ flex: 1 }}>
      {/* The list shrinks over the same 200ms as the footer grows (the leave question), so no gap opens between them. */}
      <Reanimated.ScrollView
        ref={scroll}
        layout={motion && !keyboardHold ? footerFrame : undefined}
        testID="preferences"
        contentContainerStyle={[s.content, { paddingTop:4, gap:8, paddingBottom: 24 }]}
        stickyHeaderIndices={[0]}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={32}
        onScroll={(e: NativeSyntheticEvent<NativeScrollEvent>) => { y.current = e.nativeEvent.contentOffset.y; }}
      >
        <View style={{backgroundColor:colors.bg}}>
          <View style={[s.row,{gap:2}]}>
            <Tool label={directory||start?backLabel:"رجوع إلى الإعدادات"} icon="back" onPress={back}/>
            <View style={{flex:1}}>
              <Text accessibilityRole="header" style={{fontWeight:"700",fontSize:19}}>{directory?"الإعدادات":sectionName}</Text>
              {(directory||section==="sale")&&<Text style={{fontSize:12,color:colors.muted}}>{directory?"تفضيلات الكابتن":"تجربة قبل الاعتماد"}</Text>}
            </View>
            <Tool label="بحث في الإعدادات" icon={find?"x":"search"} onPress={()=>{query("");search(!find);scroll.current?.scrollTo({y:0,animated:false});}}/>
            {!directory&&<Tool label="استعادة الافتراضي" icon="undo" testID="prefs-reset" onPress={reset}/>}
          </View>
          {find&&<TextInput accessibilityLabel="اسم الإعداد" autoFocus style={s.input} value={needle} onChangeText={query} placeholder="خط، اهتزاز، ربح، واتساب…" placeholderTextColor={colors.muted}/>}
        </View>
        {find?<View style={[s.card,{paddingVertical:4}]}>
          {matches.map(r=><PrefAction key={r.key} title={r.title} icon={<Icon name={r.icon} size={19}/>} detail={r.detail} onPress={()=>openSetting(r.key)}/>)}
          {!matches.length&&<Text style={[s.muted,{paddingVertical:18}]}>لا يوجد إعداد بهذا الاسم</Text>}
        </View>:directory?<View testID="pref-sections" style={{gap:10}}>
          <Text style={{fontWeight:"700",color:colors.primary}}>الطلبات والجولة</Text>
          <View style={[s.row,{gap:8,flexWrap:"wrap",alignItems:"stretch"}]}>
            {delivery.map(tile)}
          </View>
          <Pressable testID="settings-sale" accessibilityRole="button" accessibilityLabel="تفضيلات البيع الخاص" onPress={()=>pick("sale")}>
            <Band style={{...s.row,minHeight:73,gap:8,paddingHorizontal:14}}>
              <View style={{width:43,height:43,borderRadius:13,alignItems:"center",justifyContent:"center",backgroundColor:colors.accent}}><Icon name="bag" size={20} color={colors.onAccent}/></View>
              <View style={{flex:1}}><Text style={{fontSize:17,fontWeight:"700",color:"#fff"}}>البيع الخاص</Text>
              <Text style={{fontSize:12,color:colors.headerText}}>الربح والمفضّلة وطريقة الإضافة</Text></View><Icon name="leftArrow" size={15} color="#fff"/>
            </Band>
          </Pressable>
          <Text style={{fontWeight:"700",color:colors.primary}}>التطبيق والحساب</Text>
          <View style={[s.row,{gap:8,flexWrap:"wrap",alignItems:"stretch"}]}>
            {personal.map(tile)}
          </View>
          <View style={[s.row,{justifyContent:"space-between"}]}>
            <Pressable accessibilityRole="button" onPress={reset} testID="prefs-reset" style={[s.row,{minHeight:48}]}><Icon name="refresh" size={17}/><Text style={{fontSize:14,fontWeight:"700",color:colors.primary}}>إعادة الضبط</Text></Pressable>
            <Pressable accessibilityRole="button" onPress={()=>changes?setLeaving(()=>signOut):signOut()} style={[s.row,{minHeight:48}]}><Icon name="logout" size={17}/><Text style={{fontSize:14,fontWeight:"700",color:colors.primary}}>تسجيل الخروج</Text></Pressable>
          </View>
        </View>:<>
        {start&&<PrefSections testID="pref-sections" items={tiles} value={section} onChange={k=>pick(k)} />}
        <PrefSectionBody sectionKey={section} direction={direction} testID={"pref-section-" + section}>
          {section === "look" && <>
            <ThemePreview look={look} />
            <PrefGroup order={0} title="ثيم التطبيق">
              <ThemeList value={draft.theme} saved={value.theme} onChange={(theme) => set({ theme })} />
            </PrefGroup>
            <PrefGroup order={1} title="النص">
              {choice("font", "حجم النص", "edit", [
                { key: "normal", label: "عادي", accessibilityLabel: "حجم النص عادي" },
                { key: "large", label: "كبير", accessibilityLabel: "حجم النص كبير" },
              ], "الكبير يكبّر نصوص التطبيق كلها.")}
            </PrefGroup>
            <PrefGroup order={2} title="الحركة والاهتزاز">
              {choice("motion", "الحركة", "refresh", [{ key: "full", label: "كاملة" }, { key: "reduced", label: "مخففة" }], "تتبع الحركة المخففة إعداد الجهاز أيضاً.")}
              {toggle("telecomSounds", "أصوات خدمات الاتصالات", "phone")}
              {toggle("haptics", "الاهتزاز عند التفاعل", "flash")}
            </PrefGroup>
          </>}
          {section === "nav" && <>
            <PrefGroup order={0} title="البداية">
              {choice("home", "الشاشة الأولى", "home", [{ key: "home", label: "اليوم" }, { key: "orders", label: "الطلبات" }, { key: "account", label: "حسابي" }], "ما يفتح عليه التطبيق.")}
            </PrefGroup>
            <PrefGroup order={1} title="شكل القائمة السفلية">
              <View style={{ padding: 12, paddingBottom: 0 }}><NavShapePreview navStyle={draft.navStyle} /></View>
              {choice("navStyle", "الشكل", "sliders", [
                { key: "classic", label: "الشريط الحالي", accessibilityLabel: "شكل القائمة الشريط الحالي", testID: "nav-classic" },
                { key: "orb", label: "المؤشر الدائري", accessibilityLabel: "شكل القائمة المؤشر الدائري", testID: "nav-orb" },
                { key: "compact", label: "المدمج", accessibilityLabel: "شكل القائمة المدمج", testID: "nav-compact" },
              ])}
            </PrefGroup>
            <PrefGroup order={2} title="خانات القائمة" caption="اختيار تبويب موجود في خانة أخرى يبادل الخانتين، فلا يتكرر.">
              <NavEditor navTabs={draft.navTabs} navPlus={draft.navPlus} privateProfit={draft.privateProfit} onChange={(next) => set(next)} />
            </PrefGroup>
          </>}
          {section === "cards" && <>
            <PrefGroup order={0} title="المعاينة" caption="بطاقة حقيقية ببيانات تجريبية، بخياراتك الحالية.">
              <View testID="card-preview" pointerEvents="none" accessibilityLabel="معاينة بطاقة الطلب" style={{ backgroundColor: colors.bg, padding: 8 }}>
                <UiContext.Provider value={{ ...ui, prefs: draft }}>
                  <OrderCard key={draft.cardDensity + draft.cards} order={sampleOrder} currency="ل.س" business="" country="" captain="" requests={[]} changing={false}
                    actionsDisabled={false} onAction={() => {}} onDetail={() => {}} onStatus={() => {}} onError={() => {}} />
                </UiContext.Provider>
              </View>
            </PrefGroup>
            <PrefGroup order={1} title="الحجم والمنتجات">
              {choice("cardDensity", "الكثافة", "receipt", [
                { key: "comfortable", label: "مريحة (طلبان)" },
                { key: "compact", label: "متوسطة (3 طلبات)" },
                { key: "dense", label: "مكثّفة (4 طلبات)" },
              ], "العدد تقريبي ويتغيّر مع حجم الخط والتنبيهات. اختر التجميع من «ترتيب الجولة».")}
              {choice("cards", "منتجات الطلب على البطاقة", "box", [{ key: "compact", label: "مطوية" }, { key: "detailed", label: "مفتوحة" }])}
            </PrefGroup>
            <PrefGroup order={2} title="ما تعرضه البطاقة">
              {toggle("cardAddress", "العنوان", "pin")}
              {toggle("cardNote", "ملاحظة الطلب", "note")}
              {toggle("cardContacts", "أزرار الاتصال وواتساب والخريطة", "phone", draft.cardDensity === "dense" ? "في المكثّفة يظهر الاتصال، والبقية في «⋯»." : undefined)}
              {toggle("cardItems", "أسماء المنتجات وكمياتها", "tag")}
            </PrefGroup>
          </>}
          {section === "cards" && <PrefGroup order={3} title="اختصارات السحب">
            {choice("hand","اليد المفضلة","swap",[{key:"right",label:"اليمنى"},{key:"left",label:"اليسرى"}])}
            <Text style={s.muted}>تنتقل أدوات البطاقة إلى جهة يدك. اتجاه السحب يبقى ثابتاً.</Text>
            {choice("quickAction","أول اختصار للتأكيد","checkc",[{key:"log",label:"السجل"},{key:"whatsapp",label:"واتساب"},{key:"page",label:"الصفحة"}])}
            {toggle("swipeOrder","سحب بطاقة الطلب","phone","اسحب لليمين للاتصال، ولليسار لتغيير الحالة. تبقى الأزرار متاحة دائماً.")}
            {draft.swipeOrder && toggle("swipeFast","السحب السريع","flag","أوقفه إذا كنت تفضّل انتظار إشارة «أفلت الآن».")}
          </PrefGroup>}
          {section === "orders" && !messages && <>
            <PrefGroup order={0} title="ترتيب كل حالة" caption="لكل حالة ترتيبها الذي تفتح عليه، ويمكن تغييره من زر الترتيب في الطلبات أيضاً.">
              <LensPreferences value={draft} onChange={set} />
            </PrefGroup>
            <PrefGroup order={1} title="الترتيب اليدوي وخطتك">
              {choice("reorder", "طريقة الترتيب اليدوي", "swap", [{ key: "drag", label: "السحب والإفلات" }, { key: "arrows", label: "الأسهم" }],
                "يبدأ بالضغط المطوّل ثانيتين على زر الترتيب في الطلبات.")}
              {toggle("askPlan", "اسألني عن ملاحظتي ووقتي عند بدء التوصيل", "hourglass", "تظهر على البطاقة مثل «المزة · ٤:١٥ م»، ويمكن ترتيب «قيد التوصيل» بها.")}
              <PrefAction icon={icon("undo")} title="إرجاع ترتيب الطلبات للوضع الافتراضي" detail="الترتيب والتجميع واليدوي في كل الحالات"
                onPress={() => set({ lenses: serializeLenses(defaultLenses), manualOrders: "", areaOrder: "", statusOrder: "" })} />
            </PrefGroup>
          </>}
          {section === "delivery" && <>
            <PrefGroup order={0} title="تأكيد التسليم">
              {choice("deliveryHold", "طريقة التأكيد", "checkc", [
                { key: "2", label: "ثانيتان" },
                { key: "3", label: "3 ثوانٍ" },
                { key: "5", label: "5 ثوانٍ" },
                { key: "swipe", label: "اسحب للتأكيد" },
                { key: "tap", label: "زر تأكيد" },
              ], "لتسليم الطلبات ودفع طلبات القبض. الضغط المطوّل والسحب يمنعان التأكيد بالخطأ، و«زر تأكيد» يناسب قارئ الشاشة.")}
            </PrefGroup>
            <PrefGroup order={1} title="سلة التجهيز" caption="فقاعة السلة في الطلبات تُسحب إلى أي مكان، وتبدأ من الجانب الذي تختاره هنا.">
              {choice("basketView", "شكل السلة", "cart", [{ key: "list", label: "قائمة" }, { key: "tiles", label: "بطاقات" }, { key: "progress", label: "حسب الجاهزية" }])}
              {choice("basketCount", "عدّاد السلة", "chart", [{ key: "kinds", label: "الأصناف المتبقية" }, { key: "units", label: "القطع المتبقية" }])}
              {choice("basketSide", "جانب الفقاعة", "swap", [{ key: "left", label: "يسار" }, { key: "right", label: "يمين" }])}
            </PrefGroup>
            {/* Only on a build that carries the volume-key trigger (Android, from the next build on). */}
            {scanKeysAvailable && (
              <PrefGroup order={2} title="ماسح الباركود" caption="في الجرد وفاتورة المنتجات: لا يُقرأ الباركود إلا أثناء الضغط، ويُفحص المنتج حين ترفع إصبعك.">
                {toggle("scanVolumeKey", "زر الصوت يمسح الباركود", "scan", "اضغط باستمرار على أي من زرّي الصوت بدل الزر على الشاشة. لا يتغير الصوت والماسح مفتوح.", "pref-scan-volume")}
              </PrefGroup>
            )}
          </>}
          {section === "sale" && <View style={{gap:10}}>
            <View style={[s.row,{borderRadius:15,padding:3,borderWidth:1,borderColor:colors.border,backgroundColor:colors.card,gap:3}]}>
              {["السعر والربح","المنتجات والسلة"].map((label,i)=><Pressable key={label} accessibilityRole="button" accessibilityState={{selected:saleShelf===!!i}} onPress={()=>setShelf(!!i)}
                 style={{flex:1,minHeight:48,alignItems:"center",justifyContent:"center",borderRadius:12,backgroundColor:saleShelf===!!i?colors.primary:colors.card}}>
                 <Text style={{fontSize:14,fontWeight:"700",color:saleShelf===!!i?"#fff":colors.primary}}>{label}</Text>
              </Pressable>)}
            </View>
            {!saleShelf?<View style={{gap:10}}>
              <SaleExamples draft={draft} currency={currency} />
              <View style={[s.card,{padding:12,borderRadius:17,gap:7}]}>
              <View style={[s.row,{minHeight:48}]}>
                <View style={{flex:1}}>
                  <Text style={{fontWeight:"700",fontSize:15}}>إضافة ربحي</Text>
                  <Text style={{fontSize:12,color:colors.muted}}>يُحسب لكل قطعة مدفوعة فقط.</Text>
                </View>
                <FlexSwitch testID="pref-private-profit" label="إضافة ربحي" value={draft.privateProfit} onChange={privateProfit=>set({privateProfit})}/>
              </View>
              {!draft.privateProfit&&<Text style={{fontSize:13,color:colors.muted}}>يُنشأ البيع بسعر الإدارة. لا يُضاف ربح تلقائي.</Text>}
              {draft.privateProfit && choice("saleMargin","اقتراح لكل قطعة","tag",[
                {key:"manual",label:"يدوي"},{key:"5",label:"5%"},{key:"10",label:"10%"}],
                "من سعر الإدارة. نحترم سقف المنتج ونحافظ على ما عدّلته بيدك.")}
              {impact}
              </View>
            </View>:<PrefGroup order={1} title="المنتجات والسلة">
              {choice("saleStart","ابدأ من","home",[{key:"catalog",label:"التصنيفات"},{key:"fav",label:"المفضّلة"},{key:"recent",label:"الأخيرة"}])}
              {choice("saleLayout","طريقة العرض","grid",[{key:"grid",label:"شبكة"},{key:"list",label:"قائمة"}])}
              {toggle("saleAvailable","إخفاء النافد","box")}
              {toggle("saleQuick","إضافة بلمسة","plus","عند إيقافها تراجع السعر والكمية قبل الإضافة.")}
              {toggle("saleAgain","بدء بيع آخر بعد الإنشاء","cart","عند إيقافه تنتقل إلى الطلب الذي أنشأته.")}
            </PrefGroup>}
          </View>}
          {section === "money" && <>
            <PrefGroup order={0} title="الخصوصية" caption="لمن يرى شاشتك أو إشعاراتك.">
              {toggle("hideBalance", "إخفاء الرصيد على الشاشة", "eye")}
              {toggle("hideNotificationAmounts", "إخفاء المبالغ في الإشعارات", "bell", "تظهر «••••» فلا تُقرأ على شاشة القفل، وتراها كاملة داخل التطبيق.")}
            </PrefGroup>
            <PrefAction icon={icon("shield")} title="الأمان والتحديثات" detail="البصمة والإشعارات وتحديث التطبيق" onPress={security}/>
            <PrefGroup order={1} title="البيع الخاص">
              <PrefAction icon={icon("cart")} title="السعر والربح" detail={draft.privateProfit
                ? "الربح مفعّل · راجع الاقتراح والسقف لكل صنف" : "الربح متوقف · راجع أثره قبل تفعيله"} onPress={()=>pick("sale")} />
            </PrefGroup>
          </>}
        </PrefSectionBody></>}
        {/* Cards with their own server settings stay mounted while another section shows, so a change survives switching
            sections until it is approved or dropped. */}
        <View style={!directory&&section === "orders"&&(messages||!!start) ? null : { display: "none" }}>{followups?.(2)}</View>
        <View style={!directory&&section === "shipping" ? null : { display: "none" }}>{shipping}</View>
      </Reanimated.ScrollView>
      {/* The footer's height changes with the question; its frame carries the change (200ms, ease in-out). */}
      <Reanimated.View layout={motion && !keyboardHold ? footerFrame : undefined}>
        <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: "100%", height: 400, backgroundColor: colors.card }} />
        {!changes&&(directory||!start)&&<View style={{backgroundColor:colors.card,paddingVertical:10,paddingHorizontal:12,borderTopWidth:1,borderColor:colors.border}}>
          <Pressable accessibilityRole="button" onPress={directory?()=>preview(draft.home):back}
            style={({pressed})=>[s.row,{minHeight:50,justifyContent:"center",backgroundColor:colors.soft,borderRadius:14,gap:6,opacity:pressed?0.7:1}]}>
            <Icon name={directory?"home":"back"} size={17}/>
            <Text style={{fontWeight:"700",fontSize:14,color:colors.primary}}>{directory?"تجربة شاشة البداية":"كل الإعدادات"}</Text>
          </Pressable>
        </View>}
        <PrefDraftFooter
          changes={changes}
          list={cards.count ? undefined : list}
          onUndo={undo}
          apply={apply}
          onDiscard={discard}
          onReview={() => { tick(); setReviewError(""); setReviewing(true); }}
          leaving={!!leaving}
          onStay={() => setLeaving(null)}
          onLeft={(applied) => {
            const go = leaving;
            if (!applied) cards.discardAll();
            setLeaving(null);
            go?.();
          }}
        />
      </Reanimated.View>
      {reviewing && (
        <Sheet title="مراجعة التغييرات" testID="prefs-review" holdHeight closeRef={closeReview} onClose={() => setReviewing(false)} footer={<View style={{ gap: 8 }}>
          {!!reviewError && <Text accessibilityRole="alert" style={{ color: colors.red, fontWeight: "700" }}>{reviewError}</Text>}
          {/* No «done» morph: the review closes and the toast confirms. A new theme's reveal starts where she pressed. */}
          {/* An error above the buttons pushes them down with a glide, not a jump. */}
          <Reanimated.View layout={motion ? rowMove : undefined} style={{ gap: 8 }}>
          {impact}
          <Button testID="prefs-review-apply" label={applying ? "جارٍ الاعتماد…" : "اعتماد التفضيلات"} disabled={!changes || applying}
            onPress={(event) => {
              const count = changes;
              const at = { x: event?.nativeEvent?.pageX ?? 0, y: event?.nativeEvent?.pageY ?? 0 };
              setReviewError("");
              setApplying(true);
              void apply(at).then(() => {
                setApplying(false);
                toast.show({ title: "اعتُمدت التغييرات", message: changesCount(count), meaning: "done", durationMs: 2600 });
                closeReview.current?.();
              }, (problem: Error) => {
                setApplying(false);
                setReviewError(problem.message);
              });
            }} />
          <Button label="تجاهل التغييرات" outline disabled={applying} onPress={discard} />
          </Reanimated.View>
        </View>}>
          <Text style={[s.muted, { fontSize: 14 }]}>لم يُعتمد شيء بعد. راجع كل تغيير قبل الاعتماد، أو تراجع عن أي واحد منها.</Text>
          {list.map((change, index) => (
            <Reanimated.View key={change.key} exiting={rowExit} layout={motion ? rowMove : undefined}>
              <ChangeRow change={change} index={index} onUndo={undo} disabled={applying} />
            </Reanimated.View>
          ))}
          {cards.count > 0 && (
            <Reanimated.View layout={motion ? rowMove : undefined}>
              <Text testID="prefs-review-cards" style={[s.muted, { fontSize: 14 }]}>
                {`ومعها ${changesCount(cards.count)} في بطاقات المتابعة والشحن، تُعتمد بالضغطة نفسها، ويُتراجع عنها من بطاقتها.`}
              </Text>
            </Reanimated.View>
          )}
        </Sheet>
      )}
      <CircularReveal
        at={reveal}
        onCovered={() => {
          const job = pending.current;
          pending.current = null;
          if (job) commit(job.next).then(job.resolve, job.reject);
        }}
        onDone={() => setReveal(null)}
      />
    </View>
    </PendingProvider>
  );
}

/** One row per order state: grouped by area or not, and the sort that state opens with. */
function LensPreferences({ value, onChange }: { value: Preferences; onChange: (p: Partial<Preferences>) => void }) {
  const { colors, s } = useTheme();
  const lenses = parseLenses(value.lenses);
  const [editing, edit] = useState<LensKey>();
  const set = (key: LensKey, lens: Lens) => onChange({ lenses: serializeLenses({ ...lenses, [key]: lens }) });
  return (
    <View testID="lens-preferences">
      {lensKeys.map((key, i) => (
        <View key={key} style={{ gap: 8, paddingHorizontal: 14, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderColor: colors.border }}>
          <View style={[s.row, { gap: 10 }]}>
            <Text style={{ fontWeight: "700", flex: 1 }}>{lensLabels[key]}</Text>
            <Pressable accessibilityRole="button" accessibilityState={{expanded:editing===key}} onPress={()=>edit(editing===key?undefined:key)}
              style={[s.row,{minHeight:48,gap:6}]}>
              <Text style={{color:colors.primary,fontWeight:"700",fontSize:13}}>{!lenses[key].group?"بطاقات فقط":lenses[key].joined?"عرض مجمّع":"بطاقات حسب المنطقة"}</Text>
              <Icon name="chev" size={14}/>
            </Pressable>
          </View>
          {editing===key&&<LayoutOptions lens={lenses[key]} onSelect={next=>{set(key,next);edit(undefined)}}/>}
          <RtlStrip fade={colors.card} contentContainerStyle={[s.row, { gap: 8 }]}>
            {sortChoices[key].map((c) => {
              const on = lenses[key].sort === c.key;
              return (
                <Pressable key={c.key} accessibilityRole="radio" accessibilityLabel={`${lensLabels[key]}: ${c.label}`} accessibilityState={{ checked: on }}
                  onPress={() => set(key, { ...lenses[key], sort: c.key })}
                  style={({ pressed }) => [s.chip, { minHeight: 44, borderWidth: on ? 2 : 1, borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.soft : colors.card,
                    transform: [{ scale: pressed ? 0.97 : 1 }] }]}>
                  <Icon name={on ? "check" : c.icon} size={14} color={on ? colors.primary : colors.muted} />
                  <Text style={{ fontSize: 14, fontWeight: on ? "700" : "400" }}>{c.label}</Text>
                </Pressable>
              );
            })}
          </RtlStrip>
        </View>
      ))}
    </View>
  );
}

function SaleExamples({draft,currency}:{draft:Preferences;currency:string}) {
  const {s,colors}=useTheme();
  const [sample,select]=useState(0);
  const samples=[
    {label:"زيت",name:"زيت الروزماري والنعناع",family:"سيروم",admin_price:80000,profit_cap:15},
    {label:"شامبو",name:"شامبو Dexe",family:"الشعر",admin_price:60000,profit_cap:0},
    {label:"صابونة",name:"صابونة الفحم",family:"تنظيف",admin_price:35000,profit_cap:1500/350},
  ];
  const p=samples[sample];
  const profit=suggestion(p,draft);
  const capped=draft.privateProfit && draft.saleMargin!=="manual" && profit<Math.floor(p.admin_price*Number(draft.saleMargin)/100);
  return <View style={{gap:8,paddingHorizontal:12,paddingVertical:10,borderWidth:1,borderColor:colors.border,borderRadius:17,backgroundColor:colors.soft}}>
    <View style={[s.row,{gap:6}]}>
      <Icon name="eye" size={17}/>
      <Text style={{fontSize:14,fontWeight:"700",color:colors.primary,flex:1}}>جرّب صنفاً</Text>
      <Text style={{fontSize:12,color:colors.primary}}>{draft.privateProfit?"الربح مفعّل":"سعر الإدارة"}</Text>
    </View>
    <View style={[s.row,{backgroundColor:colors.bg,padding:3,borderRadius:14,gap:3}]}>{samples.map((v,i)=>
      <Pressable key={v.label} accessibilityRole="button" accessibilityState={{selected:sample===i}}
        onPress={()=>select(i)} style={({pressed})=>({flex:1,minHeight:48,justifyContent:"center",alignItems:"center",borderRadius:12,
          backgroundColor:sample===i?colors.action:colors.bg,opacity:pressed?0.7:1})}>
        <Text style={{fontWeight:"700",fontSize:14,color:sample===i?"#fff":colors.muted}}>{v.label}</Text>
      </Pressable>)}</View>
    <View style={[s.row,{backgroundColor:colors.card,borderRadius:12,minHeight:67,padding:8}]}>
      <FamilyArt name={p.family}/>
      <View style={{flex:1}}>
        <Text style={{fontWeight:"700",fontSize:15}}>{p.name}</Text>
        <Text style={{fontSize:12,color:colors.primary}}>سعر الإدارة {money(p.admin_price,currency)}</Text>
      </View>
    </View>
    <View accessibilityLiveRegion="polite" style={[s.row,{backgroundColor:colors.card,borderRadius:12,minHeight:65,paddingHorizontal:11,paddingVertical:7,flexWrap:"wrap"}]}>
      {[["ربحك",money(profit,currency)],["للزبون",money(p.admin_price+profit,currency)]].map(([label,price],i)=>
        <View key={label} style={{flexGrow:1,flexBasis:118}}>
          <Text style={{fontSize:12,color:colors.muted}}>{label}</Text>
          <Text style={{fontWeight:"700",fontSize:16,fontVariant:["tabular-nums"],color:i?colors.text:colors.green}}>{price}</Text>
        </View>)}
    </View>
    {capped && <Text style={s.muted}>{p.profit_cap?"وصلت لسقف ربح الصنف":"هذا الصنف بلا ربح مسموح"}</Text>}
  </View>;
}
