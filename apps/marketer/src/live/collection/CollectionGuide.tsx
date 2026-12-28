import React, { useEffect, useRef, useState } from "react";
import { View, useWindowDimensions } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { ArrowLeftRight, BadgePercent, Boxes, Calculator, ChartNoAxesCombined, ChevronLeft, CircleCheck, ClipboardList, Clock3, Flame,
  Gift, Grid2X2, Images, Info, MapPin, Minus, MousePointerClick, Package, Plus, RefreshCw, ShoppingBasket, SlidersHorizontal, Sparkles,
  Tag, Tags, Truck, Wallet, Zap, type LucideIcon } from "lucide-react-native";
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { OfferCountdown } from "@naturecare/ui";
import { formatMoney as money } from "../../design/format";
import { useReducedMotionSetting } from "../../design/motion";
import { useStableCallback } from "../stable";
import { Sheet } from "../storefront/controls";
import { useCollection } from "./CollectionContext";
import { useCollectionPalette } from "./collectionPalette";
import { Act, Action, Label, Reveal, row, spread } from "./ToolParts";

type Props = {
  kind: "guide" | "tour"; close: () => void; fast: boolean; setFast: (fast: boolean) => void; offers: () => void;
  filter?: () => void; settings?: () => void; product?: () => void; quick?: () => void;
};

// These are isolated practice examples from the tour. Nothing here reads
// her prices, claims an offer, changes a cart line or debits a balance.
const examples = {
  two: [Gift, "2+1", "الثالثة مجاناً", "اشتري قطعتين من المنتج نفسه لتحصلي على ثالثة مجاناً.", 1416],
  one: [Gift, "1+1", "الثانية مجاناً", "مع كل قطعة مدفوعة، تحصل الزبونة على قطعة مماثلة مجاناً.", 2025],
  gift: [Gift, "معه هدية", "هدية من منتج آخر", "مع كل قطعتين من تونر العسل، يمكنكِ اختيار سيروم الميوسين هدية للزبونة.", 2430],
  half: [Tags, "2+1 بنصف السعر", "الثالثة بنصف السعر", "أدخلي القطع الثلاث كلها. ينخفض سعر الشركة للقطعة الثالثة إلى النصف ويُضاف ربحها.", 2160],
  percent: [BadgePercent, "−20%", "خصم بنسبة مئوية", "ينخفض سعر الشركة بنسبة 20% قبل إضافة ربحكِ على القطعة.", 1560],
  amount: [Tag, "خصم 140", "خصم بقيمة ثابتة", "ينخفض سعر الشركة بمبلغ ثابت عن كل قطعة من هذا المنتج.", 1512],
  daily: [Clock3, "عرض اليوم", "خصم اليوم 10%", "يسري الخصم حتى منتصف الليل بتوقيت دمشق أو نفاد الكمية.", 4050],
  clearance: [Flame, "باقي 6 قطع", "تصفية بخصم 20%", "يسري السعر حتى نفاد قطع التصفية. جرّبي تغيير الكمية المتبقية.", 1728],
  combo: [Boxes, "باقة", "باقة من عدّة منتجات", "عند اكتمال كل مجموعة من المنتجات المطلوبة، تُباع معاً بسعر الباقة.", 1800],
  pack: [Package, "4 قطع", "مجموعة جاهزة", "تُباع القطع الأربع معاً كمنتج واحد. تزيد الكمية بعدد المجموعات.", 4500],
  delivery: [Truck, "توصيل مجاني", "توصيل مجاني مع المنتج", "وجود المنتج في الطلب يعفي الزبونة من أجرة توصيل الكابتن. قد تبقى رسوم الشحن.", 1620],
  basket: [Gift, "هدية السلّة", "هدية حسب قيمة السلّة", "عند بلوغ قيمة مؤهّلة بأسعار الإدارة، اختاري هدية واحدة من الشرائح المتاحة.", 500],
  order: [ShoppingBasket, "عرض الطلب", "خصم أو توصيل مجاني", "لا تدخل المنتجات المشمولة بعروض أخرى في القيمة المؤهّلة في هذا المثال.", 500],
  balance: [Wallet, "من الرصيد", "التسوّق من الرصيد", "عند الشراء من رصيدكِ الشخصي، قد يُطبّق خصم على كميّة منتج أو على مبلغ الطلب المؤهّل.", 1200],
} as const;
type Example = keyof typeof examples;
const groups: [string, Example[]][] = [
  ["قطع إضافية وهدايا", ["two", "one", "gift", "half"]],
  ["خصم على سعر القطعة", ["percent", "amount", "daily", "clearance"]],
  ["الباقات والتوصيل", ["combo", "pack", "delivery"]],
  ["عند مراجعة الطلب", ["basket", "order", "balance"]],
];

function Chip({ name, label }: { name: Example; label?: string }) {
  const [Icon, tag] = examples[name];
  const tight = useWindowDimensions().width <= 390;
  const green = ["delivery", "pack", "balance"].includes(name);
  const orange = name === "clearance" || name === "daily";
  const fill = green ? "#d6ecdf" : orange ? "#ffddbc" : "#fbe0a4";
  const ink = green ? "#154730" : orange ? "#732a0b" : "#422906";
  return <LinearGradient colors={[green || orange ? fill : "#eac071", fill]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0.4 }}
    style={{ ...row, alignSelf: "flex-end", gap: 4, paddingHorizontal: tight ? 6 : 9, paddingVertical: 4, borderRadius: 28,
      borderWidth: 1, borderColor: green ? "#99b7a577" : orange ? "#d9946877" : "#d5aa5e88", maxWidth: "100%" }}>
    {!(tight && (name === "half" || name === "delivery")) && <Icon size={15} color={ink} aria-hidden />}
    <Label bold color={ink} size={tight || name === "half" ? 11.2 : 12.32}>{label ?? tag}</Label>
  </LinearGradient>;
}

function Index({ open }: { open: (key: Example) => void }) {
  const c = useCollectionPalette();
  return <View testID="offers-guide">
    <Label size={12.8} color={c.inkSoft}>اضغطي على أيّ وسم وغيّري الكمية لتري كيف يتغيّر السعر أو عدد الهدايا.</Label>
    {groups.map(([group, entries]) => <View key={group} style={{ marginTop: 16 }}>
      <Label bold color={c.brand} size={15}>{group}</Label>
      {entries.map(name => <Act key={name} testID={`guide-${name}`} label={examples[name][2]} onPress={() => open(name)}
        style={{ minHeight: 54, gap: 8, paddingVertical: 9, borderBottomWidth: 1, borderColor: c.line }}>
        <View style={{ width: "37%" }}><Chip name={name} /></View>
        <Label style={{ flex: 1 }} size={13.44}>{examples[name][2]}</Label>
        <ChevronLeft size={16} color={c.inkSoft} aria-hidden />
      </Act>)}
    </View>)}
    <Label size={12.8} color={c.inkSoft} style={{ paddingVertical: 14 }}>«جديد» و«الأكثر طلباً» يصفان المنتج ولا يعنيان وجود خصم. الأسعار والكميات هنا للتجربة.</Label>
  </View>;
}

function Progress({ fraction, color }: { fraction: number; color: string }) {
  const reduced = useReducedMotionSetting();
  const amount = useSharedValue(0);
  useEffect(() => {
    amount.set(reduced ? fraction : withTiming(fraction, { duration: 380, easing: Easing.bezier(0.18, 0.84, 0.23, 1), reduceMotion: ReduceMotion.Never }));
  }, [amount, fraction, reduced]);
  const style = useAnimatedStyle(() => ({ width: `${100 * amount.get()}%` as const }));
  return <View aria-hidden style={{ backgroundColor: color + "22", borderRadius: 9, marginBottom: 9, alignItems: "flex-end" }}>
    <Animated.View style={[style, { height: 6, backgroundColor: color, borderRadius: 9 }]} />
  </View>;
}

function DailyCountdown({ onEnd }: { onEnd: () => void }) {
  const c = useCollectionPalette();
  const [midnight] = useState(() => {
    const now = Date.now();
    return new Date(now + 86_400_000 - (now + 10_800_000) % 86_400_000).toISOString();
  });
  return <OfferCountdown endsAt={midnight} size={13.4} onEnd={onEnd} color={c.ink}
    icon={ink => <Clock3 size={15} color={ink} aria-hidden />} />;
}

function Demo({ name }: { name: Example }) {
  const c = useCollectionPalette();
  const [Icon, , title, explanation, unit] = examples[name];
  const [q, quantity] = useState(name === "basket" ? 4 : name === "order" ? 3 : name === "half" || name === "balance" ? 2 : 1);
  const [mode, change] = useState(0);
  const [choice, choose] = useState(0);
  const [altered, toggle] = useState(false);
  const [ended, end] = useState(0);
  const second = name === "half" && mode === 1;
  const goal = name === "basket" || name === "order" || (name === "balance" && mode === 1);
  const low = name === "clearance" && altered;
  const maximum = name === "clearance" ? 6 : name === "combo" ? 5 : 10;
  const per = name === "one" ? 1 : name === "two" || name === "gift" ? 2 : 0;
  const modes = name === "order" ? ["خصم 10%", "خصم ثابت", "توصيل مجاني"] : name === "half" ? ["الثالثة بالنصف", "الثانية بالنصف"]
    : name === "balance" ? ["كمية منتج", "قيمة الطلب"] : [];
  const label = goal ? "القيمة المؤهلة" : name === "pack" ? "عدد المجموعات" : name === "combo" ? "عدد الباقات"
    : name === "half" ? "كل القطع" : per ? "القطع المدفوعة" : "الكمية";
  const sums: [string, string][] = [], actions: [string, () => void][] = [];
  let due = q * unit, savings = 0, ratio = 0, met = true;
  let message = "سعر الشركة المعروض يشمل الخصم.";
  if (per) {
    const eligible = Math.min(2, Math.floor(q / per));
    const free = altered || (name === "gift" && !choice) ? 0 : eligible;
    met = free > 0;
    ratio = Math.min(1, q / per);
    savings = free * (name === "gift" ? 1350 : unit);
    message = !eligible ? name === "gift" ? "أضيفي قطعة أخرى لاختيار سيروم الميوسين هدية." : "أضيفي قطعة أخرى لتصبح الثالثة مجاناً."
      : altered ? "أزلتِ العرض. بقيت القطع المدفوعة بسعرها المعتاد." : !free ? "يمكنكِ اختيار سيروم الميوسين مجاناً."
      : free === 1 ? "حصلتِ على قطعة مجانية." : "حصلتِ على قطعتين مجانيتين.";
    if (free) sums.push([free + " × " + (name === "gift" ? "سيروم الميوسين" : "من المنتج نفسه"), "مجاناً"]);
    if (eligible && !altered && !free) actions.push(["قبول الهدية", () => choose(1)]);
    if (eligible) actions.push([altered ? "إعادة العرض" : free ? "إزالة العرض" : "تجاهل العرض", () => { toggle(!altered); choose(1); }]);
  } else if (name === "half") {
    const group = second ? 2 : 3;
    const halves = Math.min(2, Math.floor(q / group));
    met = halves > 0;
    ratio = Math.min(1, q / group);
    message = met ? halves === 1 ? "قطعة واحدة بنصف سعر الشركة." : "قطعتان بنصف سعر الشركة."
      : group - q === 2 ? "أضيفي قطعتين للاستفادة من العرض." : "أضيفي قطعة أخرى للاستفادة من العرض.";
    savings = halves * 720;
    due -= savings;
  } else if (name === "combo") {
    const sets = altered ? q - 1 : q;
    ratio = sets / q;
    met = !altered;
    message = met ? "اكتملت الباقة بمنتجيها." : "أضيفي سيروم الهيالورونيك لإكمال آخر باقة.";
    sums.push(["تونر التقشير × " + q, money(q * unit)], ["سيروم الهيالورونيك × " + sets, money(sets * unit)]);
    actions.push([met ? "جرّبي حذف سيروم واحد" : "أكملي الباقة", () => toggle(!altered)]);
    savings = 480 * sets;
    due += unit * sets - savings;
  } else if (name === "basket") {
    ratio = altered ? 0 : Math.min(1, due / 2000);
    met = ratio === 1;
    message = altered ? "لا هدية سلّة مع عرض المنتج 2+1." : !met ? "باقي " + money(2000 - due) + " لفتح أول هدية."
      : choice ? "اخترتِ هدية واحدة. يمكنكِ تغييرها أو إزالتها." : "السلّة مؤهّلة. اختاري هدية واحدة إن رغبتِ.";
    if (!altered) sums.push(["شريحة تونر التقشير", money(2000)], ["شريحة سيروم الميوسين", money(3000)]);
    if (met) actions.push(["تونر التقشير", () => choose(1)]);
    if (due >= 3000 && met) actions.push(["سيروم الميوسين", () => choose(2)]);
    if (choice) {
      sums.push([choice === 1 ? "تونر التقشير" : "سيروم الميوسين", "مجاناً"]);
      actions.push(["إزالة الهدية", () => choose(0)]);
    }
    actions.push([altered ? "حذف منتج العرض" : "جرّبي إضافة منتج عليه عرض", () => { toggle(!altered); choose(0); }]);
  } else if (name === "order" || name === "balance") {
    if (goal) due = q * 500;
    const delivery = name === "order" && mode === 2;
    ratio = Math.min(1, goal ? due / 2000 : q / 3);
    met = ratio === 1;
    const tier = delivery ? "توصيل مجاني" : name === "order" && mode === 1 ? "خصم ثابت" : goal ? "خصم 10%" : "خصم 100 ل.س عن كل قطعة";
    message = met ? "استحققتِ " + tier + "." : goal ? "أضيفي " + money(2000 - due) + " للحصول على " + tier + "." : "أكملي ثلاث قطع للحصول على الخصم.";
    sums.push(["شرط العرض", goal ? money(2000) : "3 قطع من تونر التقشير"]);
    if (delivery) sums.push(["توصيل الكابتن", met ? "مجاناً" : "حسب الوجهة"]);
    if (met && !delivery) savings = !goal ? q * 100 : name === "order" && mode === 1 ? 200 : due / 10;
    due -= savings;
  } else if (name === "daily") {
    actions.push([["جرّبي انتهاء العرض", "تحديث السعر", "إعادة تجربة العرض"][ended], () => end((ended + 1) % 3)]);
    if (!ended) savings = q * 300;
    else {
      met = false;
      message = ended === 1 ? "انتهى عرض اليوم. السعر بحاجة إلى تحديث قبل الإضافة." : "عاد السعر العادي بعد التحديث. راجعي الفرق قبل المتابعة.";
      sums.push(["السعر السابق للقطعة", money(unit)], ["السعر الحالي", ended === 1 ? "بانتظار التحديث" : money(unit + 300)]);
      due += q * 300;
    }
  } else if (name === "clearance") {
    savings = 360 * q;
    met = !low || q === 1;
    message = !low ? "باقي 6 قطع بسعر التصفية." : met ? "بقيت قطعة واحدة متاحة بسعر التصفية." : "انخفض المتبقّي إلى قطعة واحدة. راجعي الكمية قبل المتابعة.";
    actions.push([!low ? "جرّبي انخفاض المتبقّي إلى قطعة واحدة" : met ? "استعادة الكمية التجريبية" : "تعديل الكمية إلى قطعة واحدة",
      () => met ? toggle(!altered) : quantity(1)]);
  } else if (name === "pack") message = "كل مجموعة تضمّ أربع قطع.";
  else if (name === "delivery") { message = "توصيل الكابتن مجاناً."; sums.push(["توصيل الكابتن", "مجاناً"]); }
  else savings = (name === "percent" ? 300 : 140) * q;
  if (!goal && !ended && !(low && !met) && name !== "combo") sums.push([name === "pack" ? "سعر المجموعة" : "سعر الزبونة للقطعة", money(unit)]);
  const status = met ? c.brand : c.goldInk, Status = met ? CircleCheck : Info;
  const less = () => { if (name === "basket" && q <= (choice === 2 ? 6 : 4)) choose(0); quantity(q - 1); };
  return <View testID={`guide-demo-${name}`}>
    <View style={{ ...row, padding: 14, gap: 11, backgroundColor: c.brandSoft, borderRadius: 18 }}>
      <View style={{ flex: 1, gap: 6 }}>
        <Chip name={name} label={second ? "1+1 بنصف السعر" : low ? "بقيت قطعة واحدة" : ended ? "انتهى العرض" : undefined} />
        <Label size={18.2} bold color={c.brand}>{second ? "الثانية بنصف السعر" : title}</Label>
        <Label size={13.44}>{second ? "أدخلي القطعتين معاً. ينخفض سعر الشركة للقطعة الثانية إلى النصف ويُضاف ربحها." : explanation}</Label>
      </View>
      <View style={{ width: 70, height: 70, backgroundColor: c.surface, borderRadius: 35, alignItems: "center", justifyContent: "center" }}>
        <Icon size={38} color={c.brand} aria-hidden />
      </View>
    </View>
    {!!modes.length && <View style={{ ...row, padding: 4, gap: 3, marginTop: 12, borderRadius: 14, backgroundColor: c.brandSoft }}>
      {modes.map((text, i) => <Act key={text} selected={i === mode} onPress={() => change(i)} label={text}
        style={{ flex: 1, padding: 3, backgroundColor: i === mode ? c.surface : "transparent", borderRadius: 11 }}>
        <Label size={12.8} color={i === mode ? c.brand : c.inkSoft} bold style={{ textAlign: "center" }}>{text}</Label>
      </Act>)}
    </View>}
    <View style={{ ...spread, marginVertical: 14, flexWrap: "wrap" }}>
      <Label bold>{label}</Label>
      <View style={{ ...row, paddingHorizontal: 2, gap: 3, backgroundColor: c.brandSoft, borderRadius: 14 }}>
        <Act label="زيادة الكمية" onPress={() => quantity(q + 1)} disabled={q >= maximum || low} style={{ width: 44 }}><Plus size={17} color={c.brand} aria-hidden /></Act>
        <Label bold live numeric color={c.brand} style={{ minWidth: 40, textAlign: "center" }}>{goal ? money(q * 500) : q}</Label>
        <Act label="إنقاص الكمية" onPress={less} disabled={q <= 1} style={{ width: 44 }}><Minus size={17} color={c.brand} aria-hidden /></Act>
      </View>
    </View>
    <View style={{ padding: 12, borderRadius: 14, backgroundColor: met ? c.brandSoft : c.goldSoft }}>
      {ratio > 0 && <Progress fraction={ratio} color={status} />}
      <View style={row}>
        <Reveal key={String(met)} ms={320} dy={0}><Status size={19} color={status} aria-hidden /></Reveal>
        <Label bold live color={status} size={13.5}>{message}</Label>
      </View>
      {!!actions.length && <View style={{ ...row, columnGap: 16, flexWrap: "wrap" }}>
        {actions.map(([text, fn]) => <Act key={text} label={text} onPress={fn}><Label size={13} color={c.brand} bold style={{ textDecorationLine: "underline" }}>{text}</Label></Act>)}
      </View>}
    </View>
    <View style={{ paddingVertical: 10, borderBottomWidth: 1, borderColor: c.line, gap: 4 }}>
      {name === "daily" && !ended && <DailyCountdown onEnd={() => end(1)} />}
      {sums.map(([text, value]) => <View key={text} style={{ ...spread, minHeight: 29 }}><Label size={13.4} color={c.inkSoft}>{text}</Label><Label bold>{value}</Label></View>)}
      {savings > 0 && met && <View style={{ ...spread, minHeight: 29 }}>
        <Label size={13.4} color={c.inkSoft}>السعر المعتاد</Label>
        <Label bold numeric style={{ textDecorationLine: "line-through" }}>{money(due + savings)}</Label>
      </View>}
      {name !== "basket" && ended !== 1 && !(low && !met) && <View style={{ ...spread, paddingTop: 7, borderTopWidth: 1, borderColor: c.line }}>
        <Label size={13.4} color={c.brand} bold>{goal || name === "balance" ? "بعد العرض وقبل التوصيل" : "ما تدفعه الزبونة"}</Label>
        <Reveal key={due} ms={200} dy={4}><Label size={16} bold numeric live color={c.brand}>{money(due)}</Label></Reveal>
      </View>}
      {savings > 0 && met && <View style={{ ...spread, minHeight: 29 }}><Label bold color={c.brand}>التوفير بالعروض</Label><Label bold numeric size={16} color={c.brand}>{money(savings)}</Label></View>}
    </View>
    {!!per && <Label size={12.8} color={c.inkSoft} style={{ marginTop: 12 }}>ربحكِ ونقاطكِ على القطع المدفوعة فقط. الحدّ في المثال قطعتان مجانيتان لكل طلب.</Label>}
    <Label size={12.8} color={c.inkSoft} style={{ marginTop: 12 }}>الأسعار والكميات هنا للتجربة. سلّتكِ ورصيدكِ يبقيان كما هما.</Label>
  </View>;
}

export function CollectionGuide({ kind, close, fast, setFast, offers, product, quick, filter, settings }: Props) {
  const c = useCollectionPalette(), collection = useCollection();
  const [section, show] = useState<"tour" | "guide" | "motion">(kind);
  const [sample, select] = useState<Example>();
  const dismiss = useRef<(() => void) | null>(null);
  const follow = useRef<(() => void) | null>(null);
  const go = useStableCallback((action: () => void) => { follow.current = action; dismiss.current?.(); });
  const back = sample ? () => select(undefined) : section !== kind ? () => show(kind) : undefined;
  const title = sample ? "شرح العرض" : section === "tour" ? "جولة في الجديد" : section === "motion" ? "جرّبي الحركات" : "دليل وسوم العروض";
  const option = (Icon: LucideIcon, label: string, press?: () => void, note?: string) => press && <Act label={label} onPress={press}
    style={{ minHeight: 49, borderBottomWidth: 1, borderColor: c.line, gap: 12 }}>
    <Icon color={c.brand} size={20} aria-hidden />
    <Label style={{ flex: 1 }}>{label}</Label>
    {!!note && <Label color={c.inkSoft} size={12} style={{ maxWidth: "40%" }}>{note}</Label>}
    <ChevronLeft color={c.inkSoft} size={16} aria-hidden />
  </Act>;
  const jump = (fn?: () => void) => fn && (() => go(fn));
  return <Sheet title={title} collectionHeader={{ back }} focusKey={sample ?? section} resetStepScroll closeRef={dismiss}
    holdClose={via => { if (back && via === "back") { back(); return true; } return false; }}
    onClose={() => { const task = follow.current; follow.current = null; close(); task?.(); }}
    footer={section === "guide" ? <View style={{ gap: 5 }}>
      <Action title="العروض المتاحة" icon={Tags} onPress={() => go(offers)} />
      {sample && <Act label="كل وسوم العروض" onPress={back!}><Tags size={18} color={c.brand} aria-hidden /><Label bold color={c.brand}>كل وسوم العروض</Label></Act>}
    </View> : undefined}>
    {sample ? <Demo name={sample} /> : section === "guide" ? <Index open={select} /> : section === "motion" ? <View>
      {option(Tags, "دليل وسوم العروض", () => show("guide"))}
      {option(Images, "صور المنتج مع الصوت", jump(product), "اسحبي ثم كبّري بإصبعين")}
      {option(SlidersHorizontal, "جرّبي منزلق الربح", jump(quick))}
      {option(Gift, "جرّبي هدية مع قطعتين", () => { show("guide"); select("two"); })}
      {option(Zap, "جرّبي تغيير الكمية", () => go(() => setFast(true)))}
      {collection && option(RefreshCw, "تحديث القائمة", () => go(() => void collection.refresh()))}
    </View> : <View testID="collection-tour">
      <Label size={12.8} color={c.inkSoft} style={{ paddingBottom: 10 }}>اختاري ميزة لفتحها. الأمثلة في دليل العروض للتجربة فقط.</Label>
      {collection && option(ArrowLeftRight, "قارني منتجين", () => go(() => collection.compare()), "جرّبي ٣ قطع")}
      {collection && option(ClipboardList, "طلب من رسالة", () => go(collection.message), "راجعي المنتجات")}
      {option(Calculator, "احسبي الربح من السعر", jump(quick))}
      {option(ChartNoAxesCombined, "توزيع الأسعار", jump(filter))}
      {option(Gift, "دليل العروض", () => show("guide"))}
      {option(Images, "تقليب الصور والصوت", jump(product), "أو من نقاط البطاقة")}
      {option(MapPin, "توفّر المنتج في المحافظات", jump(product))}
      {option(fast ? Grid2X2 : Zap, fast ? "المعرض" : "البيع السريع", () => go(() => setFast(!fast)))}
      {option(Sparkles, "اختاري ضمن ميزانيتكِ", jump(filter))}
      {collection && option(RefreshCw, "اسحبي للأسفل للتحديث", () => go(() => void collection.refresh()), "جرّبي الحركة")}
      {option(SlidersHorizontal, "الحساب والمظهر والحركة", jump(settings))}
      {option(MousePointerClick, "باقي الحركات", () => show("motion"))}
    </View>}
  </Sheet>;
}
