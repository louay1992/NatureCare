import React, { useContext, useEffect, useMemo, useRef, useState } from "react";
import { Keyboard, Pressable, TextInput, View, useWindowDimensions } from "react-native";
import { Check, ChevronDown } from "lucide-react-native";
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { formatAmount } from "../../design/format";
import { KeyboardFocus } from "../../design/KeyboardFocus";
import { useTextScale } from "../../design/Theme";
import { useReducedMotionSetting } from "../../design/motion";
import { font } from "../../design/tokens";
import type { Catalog, Product } from "../model";
import type { ProvinceAvailability } from "../storefront/availability";
import { availabilityService, setAvailabilityPlace, useAvailabilityCatalogue } from "../storefront/availabilityService";
import type { CatalogueDisplay, CatalogueFilters, Sort } from "../storefront/catalogue";
import { Sheet } from "../storefront/controls";
import type { PriceDisplay } from "../storefront/pricing";
import { useOfferTime } from "../storefront/useHomeRails";
import { useCollectionPalette } from "./collectionPalette";
import { rangePrices, readBound } from "./priceScale";
import { PricePlot } from "./PricePlot";
import { Act, Label, Reveal, row, spread } from "./ToolParts";

type Province = ProvinceAvailability | null;
export type PriceRangeProps = {
  catalog: Catalog; profits: Record<string, number>; hidePrices?: boolean;
  filters: CatalogueFilters; display: CatalogueDisplay; options: { key: Sort; label: string }[];
  category: string; province: Province; changeScope: (category: string, province: Province) => void;
  find: (filters: CatalogueFilters, sort: Sort, category?: string, province?: Province) => Product[];
  close: () => void; apply: (filters: CatalogueFilters, display: CatalogueDisplay) => void;
};
const titles = { sort: "الترتيب", category: "التصنيف", province: "المحافظة" };
type Panel = keyof typeof titles;

export function PriceRange({ catalog, profits, hidePrices, filters, display, options, category, province,
  changeScope, find, close, apply }: PriceRangeProps) {
  const c = useCollectionPalette(), { width, height } = useWindowDimensions(), scale = useTextScale();
  const short = height <= 710, tight = height <= 680, wide = width >= 600;
  const now = useOfferTime(), labels = useAvailabilityCatalogue();
  const [basis, setBasis] = useState<PriceDisplay>(filters.priceBase ?? "customer");
  const [minimum, setMinimum] = useState(filters.minimum == null ? "" : formatAmount(filters.minimum));
  const [maximum, setMaximum] = useState(filters.maximum == null ? "" : formatAmount(filters.maximum));
  const [onlyFavorites, favorite] = useState(filters.onlyFavorites);
  const [immediate, available] = useState(!!filters.immediate);
  const [cat, choose] = useState(category), [area, locate] = useState(province);
  const [sort, order] = useState<Sort>(hidePrices && (display.sort === "low" || display.sort === "high") ? "default" : display.sort);
  const [panel, show] = useState<Panel>();
  const ticket = useRef(0);
  const [reading, load] = useState(false), [error, fail] = useState("");
  useEffect(() => () => { ticket.current++; }, []);
  const bounded = !hidePrices && !!(minimum || maximum);
  let min: number | undefined, max: number | undefined;
  let invalid = "";
  try {
    if (!hidePrices) {
      min = readBound(minimum); max = readBound(maximum);
      if (min != null && max != null && min > max) invalid = "أقل من الحد الأدنى. صحّحي أحد الحدّين.";
    }
  } catch { invalid = "أدخلي سعراً صحيحاً من دون إشارة سالبة."; }
  const common = useMemo(() => ({ onlyFavorites, immediate, priceBase: hidePrices ? undefined : basis }),
    [onlyFavorites, immediate, hidePrices, basis]);
  const draft = { ...common, minimum: min, maximum: max };
  const unbounded = useMemo(() => hidePrices ? [] : rangePrices(find(common, "default", cat, area), profits, basis, now),
    [hidePrices, find, common, cat, area, profits, basis, now]);
  const products = invalid ? [] : find(draft, sort, cat, area);
  const picked = hidePrices ? [] : rangePrices(products, profits, basis, now);
  const note = invalid || (!products.length ? bounded && unbounded.length ? "لا نتائج ضمن هذا النطاق. جرّبي توسيعه." : "لا نتائج. جرّبي تغيير التصفية."
    : !bounded ? "تتّسع شرائح الأسعار بعد 5,000 ل.س." : basis === "customer" ? "تظهر المنتجات التي لها سعر محفوظ فقط." : "سعر القطعة قبل إضافة الربح.");
  function open(next?: Panel) {
    ++ticket.current;
    Keyboard.dismiss(); load(false); fail(""); show(next);
  }
  async function pick(id: string) {
    if (panel === "category") choose(id);
    if (panel === "sort") order(id as Sort);
    if (panel === "province") {
      if (!id) locate(null);
      else {
        const request = ++ticket.current;
        load(true); fail("");
        try {
          const result = await availabilityService.province(id);
          if (request !== ticket.current) return;
          if (!result || result.province_id !== id) throw Error();
          locate({ ...result, province_name: result.province_name || catalog.provinces.find(p => p.id === id)?.name || "" });
        } catch {
          if (request === ticket.current) { load(false); fail("تعذّر تأكيد توافُر المحافظة. اختاريها مجدّداً للمحاولة."); }
          return;
        }
      }
    }
    open();
  }
  function clear() { setMinimum(""); setMaximum(""); }
  function reset() {
    Keyboard.dismiss(); clear(); favorite(false); available(false); choose(""); locate(null); order("default"); setBasis("customer");
  }
  function submit() {
    if (invalid || reading) return;
    if (area !== province) setAvailabilityPlace(area ? { province_id: area.province_id, province_name: area.province_name || "" } : null);
    changeScope(cat, area);
    apply(draft, { ...display, sort });
  }
  const controls = {
    sort: options.filter(o => !hidePrices || (o.key !== "high" && o.key !== "low"))
      .map(o => ({ id: o.key, name: o.key === "default" ? "ترتيب المعرض" : o.label })),
    category: [{ id: "", name: "كل التصنيفات" }, ...catalog.categories],
    province: [{ id: "", name: "جميع المحافظات" }, ...catalog.provinces],
  };
  const selection = { sort, category: cat, province: area?.province_id || "" };
  const buttonTitle = "عرض النتائج" + (invalid ? "" : " (" + products.length + ")");
  const footer = <View style={{ ...row, gap: 10, paddingTop: short ? 0 : 3, paddingBottom: short ? 2 : 6 }}>
    <Act label="إعادة ضبط" onPress={reset} style={{ flex: 1, minHeight: 49, borderRadius: 15, backgroundColor: c.brandSoft }}>
      <Label bold>إعادة ضبط</Label>
    </Act>
    <Act label={buttonTitle} onPress={submit} disabled={!!invalid} testID="price-apply"
      style={{ flex: 1.46, minHeight: 49, borderRadius: 15, backgroundColor: c.brand, gap: 4 }}>
      <Label bold color={c.onBrand}>عرض النتائج</Label>
      {!invalid && <Reveal key={products.length} ms={155} dy={3}><Label bold live color={c.onBrand}>({products.length})</Label></Reveal>}
    </Act>
  </View>;
  return <Sheet title={panel ? titles[panel] : "تصفية وترتيب المنتجات"} onClose={close}
    collectionHeader={{ back: panel ? () => open() : undefined }} focusKey={panel || "prices"} resetStepScroll
    footer={!panel && height > 440 && footer}>
    {panel ? <View>
      {reading && <Label live color={c.inkSoft}>جارٍ التحقّق من التوفّر…</Label>}
      {!!error && <Label live color={c.warning}>{error}</Label>}
      {controls[panel].map(item => {
        const active = selection[panel] === item.id;
        return <Act key={item.id} label={item.name} selected={active} onPress={() => void pick(item.id)}
          style={{ ...spread, minHeight: 49, borderBottomWidth: 1, borderColor: c.line }}>
          <Label bold={active} color={active ? c.brand : c.ink}>{item.name}</Label>
          {active && <Check size={18} color={c.brand} aria-hidden />}
        </Act>;
      })}
    </View> : <View testID="price-range" style={{ marginTop: (short ? 2 : 8) - (wide ? 18 : 14), marginBottom: (tight ? 0 : 5) - (wide ? 24 : 22) }}>
      {!hidePrices && <View style={{ paddingBottom: tight ? 7 : 10, borderBottomWidth: 1, borderColor: c.line, marginBottom: tight ? 0 : 5 }}>
        <View style={{ ...spread, minHeight: 44, marginBottom: short ? 0 : 3 }}>
          <View style={{ ...row, flex: 1, gap: 8, flexWrap: "wrap" }}>
            <Label bold size={16}>نطاق السعر</Label>
            {!(width <= 370 && scale > 1) && <Label size={12.3} color={c.inkSoft}>قبل التوصيل</Label>}
          </View>
          {bounded && <Act label="مسح السعر" onPress={clear}><Label bold size={12.3} color={c.brand}>مسح السعر</Label></Act>}
        </View>
        <Basis value={basis} select={setBasis} />
        <PricePlot all={unbounded} picked={picked} min={min ?? 0} max={max ?? Infinity} high={maximum} setLow={setMinimum} setHigh={setMaximum} />
        <View style={{ ...row, gap: 10 }}>
          <Bound label="من" text={minimum} set={setMinimum} invalid={!!invalid} />
          <Bound label="إلى" text={maximum} set={setMaximum} invalid={!!invalid} />
        </View>
        {(!tight || !!invalid) && <Label size={12} live color={invalid ? c.warning : c.inkSoft} style={{ marginTop: 9 }}>{note}</Label>}
      </View>}
      {(["sort", "category", "province"] as const).map(key => {
        const value = controls[key].find(item => item.id === selection[key])?.name || controls[key][0]?.name;
        return <Act key={key} label={titles[key] + "، " + value} onPress={() => open(key)} testID={"price-" + key}
          disabled={key === "province" && (!labels || !catalog.provinces.length)}
          style={{ ...spread, minHeight: tight ? 44 : short ? 45 : 50, borderBottomWidth: 1, borderColor: c.line, gap: 8 }}>
          <Label bold size={13.76}>{titles[key]}</Label>
          <Label color={c.brand} size={13.76} style={{ flex: 1, textAlign: "left" }}>{value}</Label>
          <ChevronDown size={17} color={c.inkSoft} aria-hidden />
        </Act>;
      })}
      <Toggle label="المتوفّر فوراً فقط" active={!!area || immediate} disabled={!!area || !labels} change={available} />
      <Toggle label="المفضّلة فقط" active={onlyFavorites} change={favorite} />
      {height <= 440 && footer}
    </View>}
  </Sheet>;
}

function Bound({ label, text, set, invalid }: { label: string; text: string; set: (s: string) => void; invalid: boolean }) {
  const c = useCollectionPalette(), scale = useTextScale(), { width, height } = useWindowDimensions();
  const [focused, focus] = useState(false);
  const ref = useRef<React.ComponentRef<typeof View>>(null), reveal = useContext(KeyboardFocus);
  const small = width <= 370;
  return <View ref={ref} style={{ ...row, gap: small ? 3 : 6, flex: 1, minWidth: 0, paddingHorizontal: small ? 7 : 11,
    borderRadius: 13, minHeight: height <= 680 ? 45 : 49, backgroundColor: c.ivory,
    borderWidth: 1, borderColor: invalid ? c.warning : focused ? c.brand : c.line }}>
    <Label color={c.inkSoft} size={12.6}>{label}</Label>
    <TextInput value={text} onChangeText={set} accessibilityLabel={label} selectTextOnFocus keyboardType="decimal-pad"
      maxLength={14} autoCorrect={false} autoComplete="off" placeholderTextColor={c.inkSoft} placeholder={label === "من" ? "0" : "بلا حدّ"}
      onFocus={() => { focus(true); reveal(ref); }} onBlur={() => {
        focus(false);
        try { const n = readBound(text); if (n != null) set(formatAmount(n)); } catch { /* Leave invalid text for correction. */ }
      }}
      style={{ flex: 1, minWidth: 0, alignSelf: "stretch", fontFamily: text ? font.bold : font.regular, outlineWidth: 0, outlineStyle: "solid",
        fontSize: 16 * (small ? 1 : scale), color: c.ink, writingDirection: "ltr", textAlign: "center", padding: 0 }} />
    <Label size={11} color={c.inkSoft}>ل.س</Label>
  </View>;
}

function useSlide(on: boolean, distance: number, duration: number) {
  const reduced = useReducedMotionSetting(), t = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    const n = on ? 1 : 0;
    t.set(reduced ? n : withTiming(n, { duration, easing: Easing.bezier(.2, .8, .25, 1), reduceMotion: ReduceMotion.System }));
  }, [on, t, reduced, duration]);
  return useAnimatedStyle(() => ({ transform: [{ translateX: -distance * t.get() }] }));
}

function Basis({ value, select }: { value: PriceDisplay; select: (v: PriceDisplay) => void }) {
  const c = useCollectionPalette(), [width, measure] = useState(0);
  const distance = width / 2 - 3, slide = useSlide(value === "piece", distance, 280);
  return <View style={{ ...row, gap: 0, borderRadius: 15, padding: 3, backgroundColor: c.brandSoft }}
    onLayout={e => measure(e.nativeEvent.layout.width)}>
    {distance > 0 && <Animated.View pointerEvents="none" style={[{ position: "absolute", right: 3, top: 3, bottom: 3,
      borderRadius: 12, width: distance, backgroundColor: c.surface, shadowColor: c.ink, shadowOpacity: .13,
      shadowRadius: 5, shadowOffset: { width: 0, height: 1 }, elevation: 1 }, slide]} />}
    {(["customer", "piece"] as const).map(key => {
      const current = value === key, title = key === "customer" ? "سعر الزبون" : "سعر الشركة";
      return <Act key={key} label={title} onPress={() => select(key)} selected={current} style={{ minHeight: 42, flex: 1 }}>
        <Label bold={current} size={13.76} color={current ? c.brand : c.inkSoft}>{title}</Label>
      </Act>;
    })}
  </View>;
}

function Toggle({ label, active, change, disabled }: { label: string; active: boolean; change: (v: boolean) => void; disabled?: boolean }) {
  const c = useCollectionPalette(), slide = useSlide(active, 18, 220);
  return <Pressable accessibilityRole="switch" accessibilityState={{ checked: active, disabled }} accessibilityLabel={label}
    aria-checked={active} disabled={disabled} onPress={() => change(!active)}
    style={({ pressed }) => ({ ...spread, minHeight: 46, opacity: disabled || pressed ? .7 : 1 })}>
    <Label size={13.76}>{label}</Label>
    <View style={{ width: 43, height: 25, borderRadius: 20, padding: 3, alignItems: "flex-end", backgroundColor: active ? c.brand : c.inkSoft }}>
      <Animated.View style={[{ width: 19, height: 19, borderRadius: 10, backgroundColor: c.surface }, slide]} />
    </View>
  </Pressable>;
}
