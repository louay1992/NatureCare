import React, { useEffect, useMemo, useRef, useState } from "react";
import { View, useWindowDimensions } from "react-native";
import { Image } from "expo-image";
import { ArrowLeftRight, CircleCheck, Eye, Gift, Info, RefreshCw, ShoppingBag } from "lucide-react-native";
import { useToast } from "@naturecare/ui";
import { formatMoney } from "../../design/format";
import { useThemeName } from "../../design/Theme";
import { font } from "../../design/tokens";
import { cents, type Catalog, type Item, type Product } from "../model";
import type { Sales } from "../sales";
import { useStableCallback } from "../stable";
import { useAvailabilityCatalogue, useAvailabilityCheck, useAvailabilityPlace } from "../storefront/availabilityService";
import { cardName } from "../storefront/cardPresentation";
import { pulseCart } from "../storefront/CartFly";
import { Sheet } from "../storefront/controls";
import { useOfferTime } from "../storefront/useHomeRails";
import { availability, choices, comparison, pairFor, type Labels, type Profits } from "./choices";
import { useCollectionPalette } from "./collectionPalette";
import { MessageEditor } from "./MessageEditor";
import { Act, Action, Count, Label, Picker, Picture, Reveal, row, spread } from "./ToolParts";

type Compare = { kind: "compare"; product?: Product; results?: Product[] };
export type Tool = Compare | { kind: "message" };
type Props = {
  tool?: Tool; owner: string; sales: Sales; catalog: Catalog; profits: Profits; hideAmounts: boolean;
  close: () => void; pick: (product: Product, paid?: number) => void;
};

function writable(sales: Sales) {
  return sales.ready && !sales.pending && !sales.sending && !sales.storageError && !sales.fromBalance && !sales.ad;
}

export function CollectionTools({ tool, sales, owner, close, ...rest }: Props) {
  const toast = useToast(), mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  // No undo can overwrite another role's draft or a line edited since.
  const undo = useStableCallback((before: Item[], after: Item[], seller: string, supervisor: boolean) => {
    if (!mounted.current || owner !== seller || sales.owner !== seller || sales.supervisorSale !== supervisor) return;
    if (sales.cart !== after || !writable(sales))
      return toast.show({ title: "تغيّرت السلّة. راجعي الكميات فيها.", meaning: "attention" });
    sales.changeCart(before);
    toast.show({ title: "رجعت السلّة متل ما كانت.", meaning: "done" });
  });
  const commit = useStableCallback((before: Item[], after: Item[]) => {
    if (!mounted.current || sales.owner !== owner || !writable(sales) || before !== sales.cart) return false;
    sales.changeCart(after);
    pulseCart();
    close();
    toast.show({ title: "أضفنا المنتجات للسلّة", meaning: "done", durationMs: 4800,
      action: { label: "تراجع", onPress: () => undo(before, after, owner, sales.supervisorSale) } });
    return true;
  });
  if (!tool || owner !== sales.owner) return null;
  return <Active key={String(sales.supervisorSale)} {...rest} tool={tool} close={close} sales={sales} commit={commit} />;
}

type ActiveProps = Omit<Props, "tool" | "owner"> & { tool: Tool; commit: (before: Item[], after: Item[]) => boolean };
function Active(props: ActiveProps) {
  const [openedAt] = useState(Date.now);
  const labels = useAvailabilityCatalogue(), now = useOfferTime() ?? openedAt;
  const index = useMemo(() => choices(props.catalog, labels), [props.catalog, labels]);
  const data = { labels, now, index, sales: props.sales, profits: props.profits, hidden: props.hideAmounts, close: props.close };
  if (props.tool.kind === "message") return <MessageEditor {...data} combos={props.catalog.combos}
    writable={writable(props.sales)} commit={props.commit} />;
  return <CompareProducts {...data} tool={props.tool} catalog={props.catalog} pick={props.pick} />;
}

function CompareProducts({ tool, catalog, sales, index, labels, profits, now, hidden, close, pick }: {
  tool: Compare; catalog: Catalog; sales: Sales; index: Map<string, Product>; labels: Labels; profits: Profits;
  now: number; hidden: boolean; close: () => void; pick: Props["pick"];
}) {
  const c = useCollectionPalette(), { width, height } = useWindowDimensions(), nature = useThemeName() === "nature";
  const [ids, setIds] = useState<readonly string[]>(() => pairFor(catalog, index, profits, labels, now, tool.product, tool.results));
  const [step, setStep] = useState<"seller" | "customer" | 0 | 1>("seller");
  const [{ qty, direction }, adjust] = useState({ qty: 1, direction: 1 });
  const place = useAvailabilityPlace();
  const province = place?.province_id || sales.province;
  const provinceName = place?.province_name || catalog.provinces.find(p => p.id === province)?.name;
  const area = place ? place.area_id ?? "" : sales.area;
  const small = width <= 365, short = height <= 700, customer = step === "customer";
  const photoHeight = customer ? Math.max(98, Math.min(179, height * 0.17)) : short ? 109 : Math.min(206, height * 0.19);
  const items = ids.flatMap(id => index.get(id) ?? []);
  const estimates = items.map(p => comparison(p, qty, profits[p.id], now));
  const check = useAvailabilityCheck(province, area, items.map((p, i) => ({ product_id: p.id, qty: estimates[i].units })));
  const quotes = items.map((p, i) => {
    const estimate = estimates[i], stock = availability(p, labels, check.check?.items.find(line => line.product_id === p.id));
    const problem = stock.problem || estimate.problem || (check.failed ? "تعذّر التحقّق" : "");
    const note = problem || (check.loading ? "جارٍ التحقّق" : stock.hint || "متاح للطلب");
    return { ...estimate, note, ready: !problem && !check.loading && estimate.total != null };
  });
  const restore = () => setStep("seller");
  // A catalogue refresh can withdraw one of the two items while the phone
  // is in the customer's hands. Keep the opaque sheet and its focus boundary.
  if (items.length < 2) return <Sheet title={customer ? "خياراتكِ" : "مقارنة منتجين"} onClose={close}
    collectionHeader={{ customer, back: customer ? restore : undefined }}>
    <Label>{customer ? "لم يعد أحد الخيارين متاحاً للمقارنة." : "نحتاج منتجين متاحين للمقارنة. ارجعي للمعرض واختاري من جديد."}</Label>
  </Sheet>;
  if (typeof step === "number") return <Sheet title="اختاري للمقارنة" onClose={close} collectionHeader={{ back: restore }}>
    <Picker index={index} compare={{ category: items[step].category_id, skip: ids }} note={p => {
      const q = comparison(p, 1, profits[p.id], now), s = availability(p, labels);
      return (s.problem || q.problem || s.hint || "متاح للطلب") + (hidden || q.total == null ? "" : " · " + formatMoney(q.total));
    }} choose={p => { setIds(ids.map((id, i) => i === step ? p.id : id)); restore(); }} />
  </Sheet>;
  const diff = quotes.every(q => q.ready) ? cents(quotes[0].total! - quotes[1].total!) : undefined;
  const caption = hidden ? "المبالغ مخفيّة" : check.loading ? "جارٍ التحقّق من التوفّر…" : diff == null
    ? "اختاري منتجين متاحين بسعر محدّد للمقارنة." : diff === 0 ? "السعر متساوٍ للخيارين"
    : `${diff > 0 ? "الخيار الثاني" : "الخيار الأول"} أوفر بـ ${formatMoney(Math.abs(diff))}`;
  function move(delta: number) {
    adjust(old => ({ qty: Math.max(1, Math.min(9, old.qty + delta)), direction: delta }));
  }
  return <Sheet title={customer ? "خياراتكِ" : "مقارنة منتجين"} onClose={close} focusKey={step} resetStepScroll
    collectionHeader={{ customer, back: customer ? restore : tool.product ? close : undefined }}>
    <View testID={customer ? "comparison-customer" : "comparison-seller"} style={{ paddingBottom: 4 }}>
      {customer && <View style={{ ...row, justifyContent: "center", marginBottom: 11 }}>
        <Image source={require("../../../assets/categories/leaf.webp")} style={{ height: 26, width: 26 }} contentFit="contain" />
        <Label style={{ fontFamily: font.wordmark, lineHeight: 30 }} color={c.brand} size={22}>NatureCare</Label>
      </View>}
      <View style={spread}>
        <View style={{ flex: 1 }}>
          <Label bold size={14.4}>الكمية المطلوبة</Label>
          <Label color={c.inkSoft} size={small ? 11 : 12}>لكل خيار مع احتساب الهدية</Label>
        </View>
        <Count qty={qty} max={9} change={move} direction={direction} />
      </View>
      <View style={{ flexDirection: "row-reverse", gap: small ? customer ? 8 : 10 : 13, marginTop: small && customer ? 10 : short ? 12 : 17, marginBottom: small && customer ? 10 : short ? 12 : 14 }}>
        {items.map((p, i) => {
          const quote = quotes[i], info = cardName(p.name);
          const Icon = quote.ready ? ShoppingBag : Info;
          const Status = quote.ready && quote.note === "متاح للطلب" ? CircleCheck : Info;
          const ratio = !quote.total || !quote.profit ? 0 : Math.min(1, quote.profit / quote.total);
          return <View style={{ flex: 1, minWidth: 0 }} key={p.id}>
            <View style={{ height: photoHeight, borderRadius: 20, overflow: "hidden", isolation: "isolate", backgroundColor: nature ?
              i ? "#edf5ee" : "#faf1ec" : i ? c.brandSoft : c.surfaceAlt }}>
              <Reveal key={step} dx={i ? -12 : 12} dy={4} ms={330} delay={i * 55} style={{ flex: 1, justifyContent: "center", alignItems: "center", mixBlendMode: nature ? "multiply" : "normal" }}>
                <Picture large product={p} />
              </Reveal>
              {!customer && <Act label={"تبديل " + p.name} onPress={() => setStep(i === 0 ? 0 : 1)}
                style={{ position: "absolute", bottom: 0, left: 3, paddingHorizontal: 2 }}>
                <View style={{ ...row, gap: 5, borderRadius: 20, paddingHorizontal: small ? 7 : 11, height: 32, backgroundColor: c.surface }}>
                  <RefreshCw size={15} color={c.ink} aria-hidden /><Label size={11.7}>تبديل</Label>
                </View>
              </Act>}
            </View>
            <View style={{ flexGrow: 1, marginTop: 8, marginBottom: 5 }}>
              {(!!info.brand || !!info.unit) && <View style={{ ...row, flexWrap: "wrap", gap: 5 }}>
                {!!info.brand && <Label size={11.5} color={c.inkSoft}>{info.brand}</Label>}
                {!!info.brand && !!info.unit && <View style={{ width: 3, height: 3, borderRadius: 2, backgroundColor: c.inkSoft }} />}
                {!!info.unit && <Label size={11.5} color={c.inkSoft}>{info.unit}</Label>}
              </View>}
              <Label bold size={small ? 13 : customer ? 13.9 : 14.7}>{info.title}</Label>
            </View>
            <View style={{ ...row, gap: 4, minHeight: 20.3 }}><Status size={15} color={c.inkSoft} aria-hidden />
              <Label size={small ? 11.2 : 12.3} color={c.inkSoft}>{quote.note}</Label></View>
            <Reveal key={qty} ms={235} dy={direction * 6}>
              <Label numeric bold color={c.brand} size={small ? 16.8 : 19.2} style={{ marginVertical: short ? 2 : 5 }}>
                {hidden ? "مخفى" : quote.ready ? formatMoney(quote.total!) : "—"}
              </Label>
              <View style={{ ...row, gap: 4, minHeight: customer ? 22.5 : 20 }}>
                {!!quote.benefit && <><Gift size={15} color={c.brand} aria-hidden />
                  <Label bold size={small ? 11.2 : 11.8} color={c.brand}>{quote.benefit}</Label></>}
              </View>
              {!customer && !hidden && quote.ready && <>
                <View style={{ ...spread, minHeight: 20.3, marginTop: 5, flexWrap: "wrap" }}>
                  <Label size={12.3} color={c.goldInk}>ربحكِ</Label>
                  <Label size={12.3} color={c.goldInk} bold numeric>{formatMoney(quote.profit!)}</Label>
                </View>
                <View style={{ backgroundColor: c.brand, height: 3, borderRadius: 3, marginTop: 4, opacity: 0.81 }}>
                  <View style={{ backgroundColor: c.gold, width: `${100 * ratio}%`, height: 3 }} />
                </View>
              </>}
            </Reveal>
            {!customer && <Act testID={"comparison-pick-" + i} label={(quote.ready ? "اختيار " : "تفاصيل ") + p.name}
              style={{ borderRadius: 13, backgroundColor: c.brandSoft, marginTop: 12, gap: 5 }}
              onPress={() => { close(); pick(p, quote.ready ? quote.paid : undefined); }}>
              <Icon size={16} color={c.brand} aria-hidden /><Label bold color={c.brand}>{quote.ready ? "اختيار" : "التفاصيل"}</Label>
            </Act>}
          </View>;
        })}
      </View>
      <Reveal key={qty} ms={235} dy={direction * 6} style={{ backgroundColor: c.brandSoft, borderRadius: 14, padding: 10 }}>
        <Label live bold color={c.brand} style={{ textAlign: "center" }}>{caption}</Label>
      </Reveal>
      {check.failed && <Act label="إعادة المحاولة" onPress={check.retry}><Label color={c.brand} bold>إعادة المحاولة</Label></Act>}
      <Label color={c.inkSoft} size={12.3} style={{ textAlign: "center", marginVertical: short ? 6 : customer ? 8 : 11, lineHeight: 21 }}>
        {customer ? "الأسعار قبل التوصيل" : "أسعار الزبونة المحفوظة قبل التوصيل"}{provinceName ? " · " + provinceName : ""} · التوفّر النهائي عند مراجعة الطلب.
      </Label>
      {(!hidden || customer) && <Action title={customer ? "العودة إلى المقارنة" : "عرض للزبونة"}
        icon={customer ? ArrowLeftRight : Eye} onPress={() => setStep(customer ? "seller" : "customer")} />}
    </View>
  </Sheet>;
}
