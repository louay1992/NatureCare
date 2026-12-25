// The components and their states on one page (/guide), in a local or preview build only: App.tsx leaves this file out of a
// production bundle. Everything here is the real component with marked test data; nothing reaches a server or a cart.
// e2e/look.e2e.cjs measures this page, so a change of a size, a colour or a shape in one screen is seen before it spreads.
import React, { useMemo, useState } from "react";
import { ScrollView, useWindowDimensions, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { MessageCircle } from "lucide-react-native";
import { ChangesBar } from "@naturecare/ui/src/ChangesBar";
import { ChatBubble } from "@naturecare/ui/src/chat/ChatBubble";
import { ProductNote, QuoteNote } from "@naturecare/ui/src/chat/ProductNote";
import { ReadTicks } from "@naturecare/ui/src/chat/ReadTicks";
import { useUITheme } from "@naturecare/ui/src/theme";
import { barSize } from "../barShape";
import { CurvedBar } from "../BottomBar";
import { catalogOf } from "../catalog";
import { CategoryChips } from "../CategoryRail";
import { Field } from "../form";
import { arDigits, money } from "../format";
import { gap, leaf, round, type } from "../identity";
import { InstallInvite } from "../InstallSheet";
import type { OpenStore, StoreProduct } from "../model";
import { StageLine, StaleLine } from "../orderParts";
import { usePetal } from "../Petal";
import type { Tab } from "../route";
import { ProductCard, type CardActions } from "../ProductCard";
import { QtyStepper } from "../QtyStepper";
import { Sheet } from "../Sheet";
import { BrandRow } from "../StoreHeader";
import { ThresholdBar } from "../ThresholdBar";
import { Chip, Column, PrimaryButton, Press, T, rtlRow } from "../ui";

const PICTURE = [{ kind: "image", url: "/icons/icon-192.png" }];
const item = (n: number, name: string, extra: Partial<StoreProduct> = {}): StoreProduct => ({ id: `guide-${n}`, name, media: PICTURE, tags: [], price: 1180, available: true, options: [], max_order_qty: 5, ...extra });
const PRODUCTS = [
  item(1, "بخاخ واقي شمسي تجريبي NIVEA 200ml"),
  item(2, "كريم ترطيب عميق باسم طويل يملأ سطرين كاملين من البطاقة ثم يزيد عنهما", { price: 24500 }),
  item(3, "أحمر شفاه تجريبي", { option_name: "الدرجة", options: ["وردي", "أحمر"].map((value, i) => ({ id: `o${i}`, value, price: 900 + i * 100, available: !i, media: [] })) }),
  item(4, "زيت أركان تجريبي", { price: 100, regular_price: 120, offer: { id: "x", discount_type: "percent", discount_value: 15 } }),
  item(5, "صابون نفد", { available: false }),
  item(6, "منتج بلا صورة", { media: [] }),
];
const STORE = { status: "open", store: { code: "GUIDE1", display_name: "معرض تجريبي", cover: "leaf", revision: 1 }, sections: [], pins: [], picks: [], products: PRODUCTS, offers: [], routines: [], collections: [], categories: [], thresholds: [] } as unknown as OpenStore;
const ASKED = { product_id: "guide-3", option_id: "o0", name: "أحمر شفاه تجريبي", option: "وردي", image: PICTURE[0].url, price: 900, from: false };
const nothing = () => undefined;

function Part({ title, note, children, id }: { title: string; note?: string; children: React.ReactNode; id: string }) {
  const theme = useUITheme();
  return <View style={{ gap: 12, paddingTop: gap.section }} testID={`guide-${id}`}><View style={{ gap: 2 }}><T size={type.section} bold accessibilityRole="header">{title}</T>{!!note && <T size={type.note} color={theme.inkSoft}>{note}</T>}</View>{children}</View>;
}

const MOVES = [{ key: "sort", label: "الترتيب", before: "ترتيب المعرض", after: "الأقل سعراً" }, { key: "avail", label: "التوفر", before: "كل المنتجات", after: "المتوفر الآن" }, { key: "price", label: "السعر", before: "كل الأسعار", after: "حتى ٥٠٠ ل.س" }];

/** The bottom bar on its own: one to press, then its five places over two pages, with no count, one, and more than ninety-nine. */
const PLACES: { lit: Tab; count: number; news: number }[] = [{ lit: "home", count: 0, news: 0 }, { lit: "sections", count: 1, news: 1 }, { lit: "cart", count: 128, news: 0 }, { lit: "orders", count: 12, news: 3 }, { lit: "account", count: 3, news: 100 }];
function BarStates() {
  const theme = useUITheme(), size = barSize(useWindowDimensions().width - 8);
  const [lit, setLit] = useState<Tab>("cart");
  const bar = (at: Tab, count: number, news: number, name: string, open: (tab: Tab) => void) => <CurvedBar size={size} lit={at} open={open} count={count} news={news} name={name} />;
  const page = { paddingTop: 30, paddingBottom: 26, alignItems: "center", borderRadius: round.panel, marginHorizontal: -12 } as const;
  return <>
    <LinearGradient colors={["#dfead3", "#f0dfb6"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={page}>{bar(lit, 3, 2, "try", setLit)}</LinearGradient>
    {PLACES.map(({ lit: at, count, news }, i) => <View key={at} style={[page, { backgroundColor: i % 2 ? theme.brandSoft : theme.surface }]}>{bar(at, count, news, `state-${at}`, setLit)}</View>)}
  </>;
}

export function GuideScreen() {
  const [moves, setMoves] = useState(MOVES);
  const theme = useUITheme(), petal = usePetal();
  const [qty, setQty] = useState<Record<string, number>>({ "guide-2": 2 }), [saved, setSaved] = useState(new Set(["guide-2"])), [sheet, setSheet] = useState(false), [chip, setChip] = useState<string>();
  const entries = catalogOf(PRODUCTS).entries;
  const actions = useMemo<CardActions>(() => ({ open: nothing, choose: () => setSheet(true), ask: () => setSheet(true), set: (id, n) => setQty((q) => ({ ...q, [id]: n })),
    add: (id, from) => { setQty((q) => ({ ...q, [id]: 1 })); petal.fly(from); }, save: (id) => setSaved((s) => { const next = new Set(s); if (!next.delete(id)) next.add(id); return next; }) }), [petal]);
  const swatches: [string, string, string][] = [["الصفحة ٦٠", theme.surface, theme.ink], ["السطح ٣٠", theme.surfaceAlt, theme.ink], ["الفعل ١٠", theme.brand, theme.onBrand], ["فعل هادئ", theme.brandSoft, theme.brand], ["عرض حقيقي", theme.goldSoft, theme.goldInk]];
  return (
    <ScrollView testID="guide" contentContainerStyle={{ paddingBottom: 48 }}>
      <Column>
        <BrandRow name="معرض تجريبي" hours="الرد من ١٠ ص إلى ١٠ م" chat={{ open: nothing, unread: 2 }} />
        <T size={type.title} bold accessibilityRole="header" style={{ lineHeight: 32 }}>دليل المكوّنات</T>
        <T size={type.body} color={theme.inkSoft}>المكوّنات نفسها التي يستخدمها المتجر، ببيانات تجريبية. لا شيء هنا يصل إلى الخادم أو السلة.</T>

        <Part id="colours" title="الألوان"><View style={[rtlRow, { flexWrap: "wrap", gap: 8 }]}>{swatches.map(([name, back, ink]) => <View key={name} style={{ width: 104, height: 72, padding: 10, justifyContent: "flex-end", backgroundColor: back, borderWidth: 1, borderColor: theme.line, ...leaf(round.button) }}><T size={13} bold color={ink}>{name}</T></View>)}</View></Part>
        <Part id="type" title="الكتابة"><T size={type.title} bold>عنوان الصفحة ٢٢</T><T size={type.priceLarge} bold color={theme.brand}>{money(24500)}</T><T size={type.body}>متن مقروء بارتفاع سطر مريح، ومعه اسم لاتيني مثل NIVEA 200ml.</T><T size={type.note} color={theme.inkSoft}>ملاحظة ١٣</T></Part>
        <Part id="buttons" title="الأزرار"><PrimaryButton label="أضف إلى السلة" beside={money(2360)} onPress={nothing} /><PrimaryButton tone="soft" label="عرض السلة" onPress={nothing} /><PrimaryButton label="غير متاح الآن" disabled onPress={nothing} />
          <View style={[rtlRow, { gap: 8 }]}><Chip label="الكل" selected onPress={nothing} /><Chip label="العناية بالشعر" onPress={nothing} /></View></Part>
        <Part id="stepper" title="العدّاد" note="الحد الأدنى، بينهما، والأقصى"><View style={[rtlRow, { gap: 8 }]}>{[1, 3, 5].map((n) => <QtyStepper key={n} qty={n} max={5} name="منتج" set={nothing} style={{ flex: 1 }} />)}</View></Part>
        <Part id="cards" title="بطاقة المنتج" note="بسيط، في السلة ومحفوظ، بخيارات، بعرض، نفد، بلا صورة">
          <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: gap.card }}>{entries.map((e) => <ProductCard key={e.product.id} store={STORE} entry={e} width={150} qty={qty[e.product.id] ?? 0} saved={saved.has(e.product.id)} actions={actions} />)}</View></Part>
        <Part id="chips" title="الأقسام المختارة"><CategoryChips items={[{ id: "a", name: "العناية بالبشرة", count: 12 }, { id: "b", name: "العناية بالشعر", count: 8 }, { id: "c", name: "المكياج", count: 5 }]} selected={chip} choose={setChip} /></Part>
        <Part id="goal" title="شريط الهدف"><ThresholdBar progress={{ counted: 600, excluded: 0, reached: null, next: { threshold: { title: "خصم الطلب", min: 1000, kind: "percent", value: 10, free_delivery: false }, missing: 400 } }} /></Part>
        <Part id="changes" title="شريط التغييرات" note="ورقة لكل تغيير؛ اضغط العدد لترى قبل وبعد"><ChangesBar count={moves.length} changes={moves} numerals="arabic" onUndo={(k) => setMoves((m) => m.filter((c) => c.key !== k))} onDiscard={() => setMoves([])}
          action={{ label: "اعرض ١٢ منتجاً", onPress: () => setMoves(MOVES) }} idle={<Press label="أعد التغييرات" onPress={() => setMoves(MOVES)}><T size={type.body} bold color={theme.brand}>لا تغييرات. أعدها للتجربة</T></Press>} /></Part>
        <Part id="bar" title="الشريط السفلي" note="الأول للتجربة، ثم مواضعه الخمسة بعدّاد صفر وواحد وأكثر من ٩٩"><BarStates /></Part>
        <Part id="chat" title="المحادثة" note="سؤال بمنتجه، رد باقتباس، إرسال جارٍ، وسعر تغيّر">
          <View><ChatBubble mine body="هل متوفر هاللون؟" header={<ProductNote product={ASKED} money={money} digits={arDigits} />} footer={<ReadTicks state="read" color={theme.onBrand} />} />
            <ChatBubble mine={false} body="نعم متوفر." header={<QuoteNote who="أنت" words="هل متوفر هاللون؟" />} />
            <ChatBubble mine body="شكراً لك" pending footer={<ReadTicks state="sending" color={theme.onBrand} />} />
            <ChatBubble mine={false} body="وهذا بديل" header={<ProductNote product={{ ...ASKED, now: { state: "sold_out", price: 950 } }} money={money} digits={arDigits} />} /></View></Part>
        <Part id="fields" title="الحقول"><Field label="العنوان" value="المزة، شارع الجلاء" onChange={nothing} hint="الشارع وأقرب علامة" /><Field label="رقم الهاتف" value="09" onChange={nothing} error="الرقم عشر خانات ويبدأ بـ09" /></Part>
        <Part id="states" title="الحالات"><StageLine stage="on_the_way" label="في الطريق إليك" /><StaleLine at={null} retry={nothing} /><InstallInvite open={nothing} later={nothing} /></Part>
        <Part id="sheet" title="النافذة"><PrimaryButton tone="soft" icon={<MessageCircle size={18} color={theme.brand} />} label="افتح نافذة" onPress={() => setSheet(true)} testID="guide-open-sheet" /></Part>
      </Column>
      <Sheet open={sheet} close={() => setSheet(false)} title="عنوان النافذة" footer={<PrimaryButton label="تم" onPress={() => setSheet(false)} />}><T size={type.body}>تُسحب للأسفل، أو تُغلق بالزر أو بلمس الخلفية. يعود التركيز إلى الزر الذي فتحها.</T></Sheet>
    </ScrollView>
  );
}
