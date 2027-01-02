import React, { useEffect, useState } from "react";
import { Keyboard, Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from "react-native";
import { Check, ChevronLeft, CircleAlert, Clock3, Info, MapPin, Minus, Search, X } from "lucide-react-native";
import Svg, { Ellipse, Path } from "react-native-svg";
import { Landing } from "@naturecare/ui";
import { Banner, Button, Chip, Txt } from "../../design/kit";
import { font } from "../../design/tokens";
import { useTextScale } from "../../design/Theme";
import { useCollectionPalette } from "../collection/collectionPalette";
import type { Catalog, Product } from "../model";
import { Photo, coverOf } from "../parts";
import { lineView, type CheckLine } from "./availability";
import {
  availabilityService,
  requestAvailabilityRecheck,
  setAvailabilityPlace,
  useAvailabilityCheck,
  useAvailabilityPlace,
} from "./availabilityService";
import { matchingProvinces, checkedLine, readProvinceInquiry } from "./provinceInquiry";
import { rtlRow, SearchClear, useSheetClose } from "./controls";

const labels = {
  immediate: "متاح الآن",
  on_request: "بانتظار التوريد",
  needs_area: "حسب المنطقة",
  blocked: "البيع موقوف",
  unavailable: "غير متاح",
  hidden: "لم يعد معروضاً",
  no_coverage: "خارج التغطية",
};
type Status = CheckLine | null | undefined;
const status = (line: Status) =>
  line === undefined
    ? "جارٍ التحقّق…"
    : !line
      ? "تعذّر التحقّق"
      : line.state === "blocked" && line.decision === "out"
        ? "نفدت الكمية"
        : labels[line.state];
const tone = (line: Status, c: ReturnType<typeof useCollectionPalette>) =>
  line === undefined
    ? c.inkSoft
    : line?.state === "immediate"
      ? c.success
      : line?.state === "on_request"
        ? c.warning
        : line?.state === "needs_area"
          ? c.info
          : c.danger;

function Mark({ line, small = false }: { line: Status; small?: boolean }) {
  const c = useCollectionPalette(),
    ink = tone(line, c);
  const Icon =
    line === null
      ? CircleAlert
      : line?.state === "immediate"
        ? Check
        : line?.state === "needs_area"
          ? MapPin
          : line === undefined || line?.state === "on_request"
            ? Clock3
            : Minus;
  const size = small ? 18 : 24;
  return (
    <View style={[styles.center, { height: size, width: size, borderRadius: size / 2, backgroundColor: ink + "19" }]}>
      <Icon color={ink} size={small ? 12 : 16} strokeWidth={small ? 2.6 : 2.1} aria-hidden />
    </View>
  );
}

export function InquiryButton({
  count,
  open,
  fallback,
  line,
}: {
  count: number;
  open: () => void;
  fallback: React.ReactNode;
  line: Status;
}) {
  const place = useAvailabilityPlace(),
    c = useCollectionPalette();
  const narrow = useWindowDimensions().width < 360;
  const label = place ? [place.province_name, place.area_name].filter(Boolean).join(" · ") : "استعلام التوفّر";
  const spoken = place ? label + "، " + status(line) : "استعلام التوفّر حسب المحافظة، " + count + " محافظة";
  return (
    <Pressable
      testID="availability-inquiry"
      accessibilityRole="button"
      onPress={open}
      accessibilityLabel={spoken}
      style={({ pressed }) => [
        rtlRow,
        styles.inquiry,
        { borderColor: c.line },
        { gap: narrow ? 4 : 7 },
        pressed && { backgroundColor: c.brandSoft, transform: [{ scale: 0.986 }] },
      ]}
    >
      <Svg viewBox="0 0 42 46" width={narrow ? 29 : 36} height={41} fill="none" aria-hidden>
        <Ellipse cx={21} cy={40} rx={13} ry={3} stroke={c.brand} opacity={0.27} strokeWidth={1.5} />
        <Path d="M37 18q0 8-16 22Q5 26 5 18a16 16 0 1 1 32 0Z" fill={c.brand} />
        <Path d="M21 25C17 16 23 10 31 9c.4 8-1 14-10 16Z" fill="#efcb7d" />
        <Path d="M19.5 24C12 24 11 18 11 14c6 0 10 4 8.5 10Z" fill="#fff4cc" />
        <Path d="M20 30c0-6 2-11 7-16m-7 12c-1-3-3-6-5-7" stroke={c.brand} strokeWidth={1.3} strokeLinecap="round" />
      </Svg>
      <View style={styles.flex}>
        <Txt kind="small" style={styles.bold}>
          {label}
        </Txt>
        <Txt kind="caption" style={{ color: c.brand }}>
          {place ? "تغيير المحافظة أو المنطقة" : "في " + count + " محافظة"}
        </Txt>
      </View>
      <View style={[rtlRow, { maxWidth: "44%", gap: 5 }]}>
        {place ? (
          <>
            <Mark line={line} small />
            <Txt kind="caption" style={[styles.bold, { flexShrink: 1, color: tone(line, c) }]}>
              {status(line)}
            </Txt>
          </>
        ) : (
          fallback
        )}
      </View>
      <ChevronLeft size={17} color={c.brand} aria-hidden />
    </Pressable>
  );
}

type Inquiry = { product: Product; catalog: Catalog; qty: number };
/** The sheet is keyed by product, paid quantity and refresh generation. The selected
 * area is checked separately, without firing another request for every province. */
export function ProvinceInquiry({ product, catalog, qty }: Inquiry) {
  const close = useSheetClose(),
    place = useAvailabilityPlace();
  const c = useCollectionPalette(),
    scale = useTextScale();
  const { width, height } = useWindowDimensions();
  const compact = height < 695 || scale > 1.18;
  const [results, setResults] = useState<Record<string, Status>>({});
  const [attempt, retry] = useState(0);
  const [query, search] = useState("");
  const [filter, setFilter] = useState(0);
  const [province, select] = useState(place?.province_id ?? "");
  const [area, selectArea] = useState(place?.area_id ?? "");
  const ids = catalog.provinces.map((p) => p.id).join("|");
  useEffect(() => {
    let live = true;
    const read = async (id: string) =>
      checkedLine(await availabilityService.check(id, null, [{ product_id: product.id, qty }]), product.id);
    void readProvinceInquiry(
      ids ? ids.split("|") : [],
      product.id,
      qty,
      availabilityService.checkProvinces,
      read,
      () => live,
      (results) => setResults((before) => ({ ...before, ...results })),
    );
    return () => {
      live = false;
    };
  }, [ids, product.id, qty, attempt]);

  const selected = catalog.provinces.find((p) => p.id === province);
  const areas = catalog.areas.filter((a) => a.province_id === province);
  const areaDoc = areas.find((a) => a.id === area);
  const byArea = useAvailabilityCheck(areaDoc ? province : "", area, [{ product_id: product.id, qty }]);
  const detail = areaDoc ? (byArea.loading ? undefined : checkedLine(byArea.check, product.id)) : results[province];
  const view = detail && lineView(detail, { province: selected?.name, product: product.name });
  const read = (id: string) => (id === province ? detail : results[id]);
  const matches = matchingProvinces(catalog.provinces, catalog.areas, query);
  const counts = [matches.length, 0, 0];
  const list = matches.filter((p) => {
    const state = read(p.id);
    const group = state === undefined ? -1 : state?.state === "immediate" ? 1 : 2;
    if (group > 0) counts[group]++;
    return !filter || group === filter;
  });
  const errors = Object.values(results).some((r) => r === null);
  const refresh = () => { setResults({}); retry((x) => x + 1); };
  function apply() {
    if (!selected || !detail || detail.state === "needs_area") return;
    setAvailabilityPlace({
      province_id: selected.id,
      province_name: selected.name,
      area_id: areaDoc?.id ?? null,
      area_name: areaDoc?.name ?? null,
    });
    if (place?.province_id === selected.id && (place.area_id ?? null) === (areaDoc?.id ?? null)) requestAvailabilityRecheck();
    close();
  }
  const picked = selected ? (
    <Landing key={selected.id} from={{ y: 10 }} start={0.32} ms={235} style={[styles.picked, { borderColor: c.line }]}>
      <View style={styles.row}>
        <Txt kind="small" style={[styles.flex, styles.bold]}>
          {selected.name}
          {areaDoc ? " · " + areaDoc.name : detail?.state !== "needs_area" && areas.length ? " · المنطقة اختيارية" : ""}
        </Txt>
        <Pressable
          onPress={() => {
            select("");
            selectArea("");
          }}
          accessibilityRole="button"
          accessibilityLabel="مسح اختيار المحافظة"
          hitSlop={6}
          style={({ pressed }) => [styles.center, styles.close, pressed && styles.dim]}
        >
          <X size={17} color={c.ink} />
        </Pressable>
      </View>
      {!!areas.length && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          style={{ flexGrow: 0 }}
          contentContainerStyle={styles.chips}
        >
          {areas.map((a) => (
            <Chip key={a.id} active={a.id === area} title={a.name} onPress={() => selectArea(a.id === area ? "" : a.id)} />
          ))}
        </ScrollView>
      )}
      {detail === null ? (
        <Banner tone="warning" message={status(detail)} action={{ title: "إعادة المحاولة", onPress: areaDoc ? byArea.retry : refresh }} />
      ) : (
        <View style={styles.row} accessibilityLiveRegion="polite">
          <Mark line={detail} />
          <Txt kind="caption" style={[styles.flex, { color: tone(detail, c) }]}>
            {[
              view?.title ?? status(detail),
              view?.partial,
              view?.body,
              detail?.state === "immediate" ? "يتحدّد موعد التوصيل عند مراجعة الطلب." : view?.waits ? "أكّدي الانتظار عند المراجعة." : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </Txt>
        </View>
      )}
      <Button
        title={detail?.state === "needs_area" ? "اختاري المنطقة" : "عرض النتيجة على المنتج"}
        icon={ChevronLeft}
        disabled={!detail || detail.state === "needs_area"}
        onPress={apply}
        testID="apply-province-inquiry"
      />
    </Landing>
  ) : (
    <View style={styles.row}>
      <Info size={17} color={c.inkSoft} />
      <Txt kind="caption" tone="soft" style={styles.flex}>
        اختيار المحافظة هنا لا يغيّر عنوان الزبونة.
      </Txt>
      {place && (
        <Button
          title="مسح الاختيار"
          small
          variant="ghost"
          onPress={() => {
            setAvailabilityPlace(null);
            close();
          }}
        />
      )}
    </View>
  );

  return (
    <View style={[styles.flex, { gap: compact ? 4 : 8, paddingHorizontal: width < 360 ? 13 : 18, paddingTop: 8, paddingBottom: 12 }]}>
      {!compact && (
        <View style={[styles.row, { gap: 12 }]}>
          <View style={{ width: 53 }}>
            <Photo product={product} uri={coverOf(product)} label={product.name} height={53} />
          </View>
          <View style={styles.flex}>
            <Txt numberOfLines={1} kind="small" style={styles.bold}>
              {product.name}
            </Txt>
            <Txt kind="caption" tone="soft">
              الكمية {qty} · {catalog.provinces.length} محافظة
            </Txt>
          </View>
        </View>
      )}
      <View style={[styles.row, styles.search, { backgroundColor: c.surfaceAlt }]}>
        <Search size={19} color={c.inkSoft} />
        <TextInput
          testID="inquiry-search"
          value={query}
          onChangeText={search}
          accessibilityLabel="بحث باسم المحافظة أو المنطقة"
          style={[styles.field, { fontSize: 15 * scale, color: c.ink }]}
          autoCorrect={false}
          returnKeyType="search"
          placeholder="ابحثي عن محافظة أو منطقة"
          placeholderTextColor={c.inkSoft}
        />
        <SearchClear query={query} clear={() => search("")} />
      </View>
      <View style={[styles.row, { gap: 4 }]}>
        {["الكل", "متاح الآن", "باقي الحالات"].map((title, i) => (
          <Pressable
            key={title}
            accessibilityRole="button"
            accessibilityState={{ selected: filter === i }}
            testID={"inquiry-filter-" + i}
            style={({ pressed }) => [
              styles.filter,
              styles.center,
              { backgroundColor: filter === i ? c.brandSoft : c.surfaceAlt },
              pressed && styles.dim,
            ]}
            onPress={() => setFilter(i)}
          >
            <Txt
              kind="caption"
              style={{
                fontFamily: font.bold,
                textAlign: "center",
                fontSize: (width < 360 ? 11.2 : 12.5) * scale,
                color: filter === i ? c.brand : c.inkSoft,
              }}
            >
              {title} {counts[i]}
            </Txt>
          </Pressable>
        ))}
      </View>
      <ScrollView style={styles.flex} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.grid}>
        {list.map((p, i) => {
          const line = read(p.id),
            active = p.id === province;
          return (
            <Landing
              key={p.id}
              ms={205}
              delay={Math.min(7, Math.floor(i / 2)) * 15}
              from={{ y: 4 }}
              start={0.42}
              style={{ width: scale > 1.25 ? "100%" : "50%", padding: 3 }}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                testID={"inquiry-province-" + p.id}
                onPress={() => {
                  Keyboard.dismiss();
                  select(p.id);
                  selectArea(p.auto ?? (active ? area : ""));
                }}
                style={({ pressed }) => [
                  styles.row,
                  styles.zone,
                  { borderColor: active ? c.brand : c.line, backgroundColor: active ? c.brandSoft : c.surface, gap: width < 360 ? 4 : 7 },
                  pressed && styles.dim,
                ]}
              >
                <Mark line={line} small={width < 360} />
                <View style={styles.flex}>
                  <Txt kind="small" style={styles.bold}>
                    {p.name}
                  </Txt>
                  <Txt kind="caption" style={{ color: tone(line, c) }}>
                    {p.hint ? p.hint + " · " : ""}
                    {status(line)}
                  </Txt>
                </View>
                {active && width >= 380 && <Check size={16} color={c.brand} />}
              </Pressable>
            </Landing>
          );
        })}
        {!list.length && (
          <View style={[styles.center, { width: "100%", paddingVertical: 16 }]}>
            <Txt kind="small">{filter && matches.some((p) => read(p.id) === undefined) ? "جارٍ التحقّق…" : "لا نتائج لهذا الاختيار"}</Txt>
            <Button
              small
              variant="secondary"
              title="عرض جميع المحافظات"
              onPress={() => {
                setFilter(0);
                search("");
              }}
            />
          </View>
        )}
        {errors && (
          <View style={{ width: "100%" }}>
            <Button small variant="ghost" title="إعادة المحاولة" onPress={refresh} />
          </View>
        )}
      </ScrollView>
      <ScrollView style={{ flexGrow: 0, maxHeight: selected ? "50%" : "25%" }} keyboardShouldPersistTaps="handled">
        {picked}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { ...rtlRow, gap: 8 },
  bold: { fontFamily: font.bold },
  center: { alignItems: "center", justifyContent: "center" },
  flex: { flex: 1, minWidth: 0 },
  inquiry: { borderBottomWidth:1, minHeight: 59, paddingVertical: 5, borderRadius: 12 },
  search: { minHeight: 45, paddingHorizontal: 12, borderRadius: 14 },
  field: { flex: 1, textAlign: "right", minWidth: 0, minHeight: 44, fontFamily: font.regular },
  chips: { ...rtlRow, gap: 6, flexGrow: 1 },
  picked: { borderTopWidth: 1, gap: 6, paddingTop: 4 },
  close: { width: 34, height: 34 },
  filter: { flexGrow: 1, borderRadius: 13, minHeight: 40, paddingHorizontal: 3 },
  grid: { flexDirection: "row-reverse", flexWrap: "wrap", paddingBottom: 5 },
  zone: { minHeight: 64, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 15, borderWidth: 1, flex: 1 },
  dim: { opacity: 0.64 },
});
