import React, { useRef, useState } from "react";
import { View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { CheckCircle2, Circle, RefreshCw, Search, Tags } from "lucide-react-native";
import { ScreenTransition, Segmented, StatePanel } from "@naturecare/ui";
import { ActionPressable } from "../../design/ActionPressable";
import { useNotify } from "../../design/Feedback";
import { usePalette } from "../../design/Theme";
import { Banner, Button, Txt, Field } from "../../design/kit";
import { font, radius, space, touch } from "../../design/tokens";
import { rpc } from "../api";
import { Sheet, rtlRow } from "../storefront/controls";
import { MarginField } from "./MarginField";
import { FilterRail, Line, Loading, Problem, money, message } from "./parts";
import { pricingSelection, teamSettings, type Catalog, type PriceRow, type PriceScope, type PricingReview } from "./teamSettings";
import { useLoad } from "./useLoad";

const settings = teamSettings(rpc);
const pageSize = 12;
const options: { key: PriceScope; label: string; testID: string }[] = [
  { key: "default", label: "الافتراضي", testID: "prices-default" },
  { key: "selected", label: "تخصيص", testID: "prices-selected" },
  { key: "inherit", label: "استعادة", testID: "prices-inherit" },
];

function TeamBand({ data }: { data: Catalog }) {
  const c = usePalette();
  const custom = data.products.filter(p => p.custom).length;
  return (
    <LinearGradient colors={[c.heroFrom, c.heroTo]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }}
      style={[rtlRow, { flexWrap: "wrap", padding: space.lg, borderRadius: radius.lg, gap: space.md }]}>
      <Tags size={24} color={c.heroAccent} aria-hidden />
      <View style={{ flex: 1, minWidth: 105 }}>
        <Txt tone="onHero" style={{ fontFamily: font.bold }}>{data.team}</Txt>
        <Txt kind="small" style={{ color: c.heroMuted }}>منتجات بهامش خاص · {custom}</Txt>
      </View>
      <View>
        <Txt kind="small" style={{ color: c.heroMuted }}>هامش الفريق</Txt>
        <Txt kind="title" style={{ color: c.heroAccent }} numeric>{data.margin}%</Txt>
      </View>
    </LinearGradient>
  );
}

function Product({ row, hidden, selected, toggle, locked }: {
  row: PriceRow; hidden: boolean; selected: boolean; toggle?: () => void; locked: boolean;
}) {
  const c = usePalette();
  const price = (amount: number | null) => amount === null ? "خارج الحدود" : hidden ? "••••" : money(amount);
  const title = row.name + (row.family ? " · كل الخيارات" : "");
  const margin = (row.after !== null ? "الهامش السابق " : row.custom ? "هامش خاص " : "هامش الفريق ") + row.margin + "%";
  const content = <>
    <View style={[rtlRow, { gap: space.sm }]}>
      {toggle && (selected ? <CheckCircle2 size={22} color={c.brand} aria-hidden /> : <Circle size={22} color={c.fieldLine} aria-hidden />)}
      <Txt style={{ flex: 1, fontFamily: font.bold }}>{title}</Txt>
    </View>
    <View style={[rtlRow, { flexWrap: "wrap", justifyContent: "space-between", columnGap: space.sm }]}>
      <Txt kind="small" tone={row.custom ? "gold" : "soft"}>{margin}</Txt>
      <Txt kind="small" tone="soft">سعر الإدارة · {price(row.base)}</Txt>
    </View>
    {row.after === null
      ? <Line label="سعر المسوّقة" value={price(row.before)} tone={row.before === null ? "danger" : undefined} strong />
      : <View style={[rtlRow, { gap: space.sm, flexWrap: "wrap" }]}>
        <View style={{ flexGrow: 1 }}>
          <Txt kind="small" tone="soft">قبل التغيير</Txt>
          <Txt numeric>{price(row.before)}</Txt>
        </View>
        <View style={{ flexGrow: 1, backgroundColor: c.brandSoft, borderRadius: radius.sm, paddingHorizontal: space.sm, paddingVertical: space.xs }}>
          <Txt kind="small" tone="brand">بعد التغيير</Txt>
          <Txt numeric tone="brand" style={{ fontFamily: font.bold }}>{price(row.after)}</Txt>
        </View>
      </View>}
  </>;
  const style = {
    minHeight: touch, gap: space.xs, padding: space.md, borderRadius: radius.md, borderWidth: 1,
    borderColor: selected ? c.brand : c.line, backgroundColor: selected ? c.brandSoft : c.surface,
  };
  if (!toggle) return <View style={style}>{content}</View>;
  return (
    <ActionPressable accessibilityRole="checkbox" accessibilityState={{ checked: selected, disabled: locked }}
      accessibilityLabel={[title, margin, "سعر الإدارة " + price(row.base), "سعر المسوّقة " + price(row.before)].join("، ")}
      onPress={toggle} disabled={locked} style={({ pressed }) => [style, pressed && { backgroundColor: c.surfaceAlt }]}
      testID={"prices-product-" + row.id}>
      {content}
    </ActionPressable>
  );
}

export function PricingSheet({ team, hidden, onClose, onChanged }: {
  team: string; hidden: boolean; onClose: () => void; onChanged: () => void;
}) {
  const read = useLoad(() => settings.catalog(team), team);
  const catalog = read.data;
  const [scope, setScope] = useState<PriceScope>("default");
  const [rate, setRate] = useState("");
  const [ids, setIds] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [limit, setLimit] = useState(pageSize);
  const [review, setReview] = useState<PricingReview>();
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const close = useRef<(() => void) | null>(null);
  const notify = useNotify();
  const choice = catalog && pricingSelection(catalog, scope, ids, rate);
  const doc = review?.document;
  const available = (catalog?.products ?? []).filter(p => scope === "inherit" ? p.custom : scope !== "default" || !p.custom);
  const categories = [...new Set(available.map(p => p.category))];
  const query = search.trim().toLowerCase();
  const rows = doc?.products ?? available.filter(p => (!category || p.category === category) && p.name.toLowerCase().includes(query));
  const selected = new Set(ids);
  const selectedAll = rows.length > 0 && rows.every(p => selected.has(p.id));
  const editable = scope !== "default" && !doc;
  const invalidDefault = catalog && (catalog.margin < catalog.min || catalog.margin > catalog.max);
  const step = saved ? "saved" : review ? "review" : "form";
  const changeScope = (next: PriceScope) => {
    setScope(next); setIds([]); setRate(""); setSearch(""); setCategory(""); setLimit(pageSize); setError("");
  };
  const edit = () => { setReview(undefined); setLimit(pageSize); setError(""); };
  const reload = () => { edit(); changeScope(scope); read.reload(); };
  const pick = (next: string[]) => { setIds(next); setError(""); };
  const selectResults = () => {
    const matches = new Set(rows.map(p => p.id));
    pick(selectedAll ? ids.filter(id => !matches.has(id)) : [...new Set([...ids, ...matches])]);
  };
  const next = async () => {
    if (lock.current || !choice || read.loading || read.error) return;
    lock.current = true;
    setBusy(true); setError("");
    try {
      if (!review) {
        setReview(await settings.review(team, choice));
        setLimit(pageSize);
      } else {
        await settings.apply(review);
        setSaved(true); notify(true); onChanged();
      }
    } catch (problem) {
      notify(false); setError(message(problem));
      // A lost save response may mean the team was updated. Refresh its host
      // independently of this review, which can never be applied to a new version.
      if (review) onChanged();
    } finally { lock.current = false; setBusy(false); }
  };

  return (
    <Sheet title={saved ? "حُفظ التسعير" : doc ? "مراجعة الأسعار" : "تسعير المنتجات"} expanded busy={busy} onClose={onClose}
      closeRef={close} focusKey={step} resetStepScroll
      holdClose={(via) => { if (!review || saved || via !== "back") return false; edit(); return true; }}
      footer={saved ? <Button title="تم" onPress={() => close.current?.()} testID="prices-done" />
        : !!catalog && !read.error && !read.loading && <View style={{ gap: space.sm }}>
          {!!error && <Banner tone="danger" message={error} action={{ title: "تحديث القائمة", onPress: reload }} />}
          {editable && <Txt kind="small" tone={ids.length > 1000 ? "danger" : "soft"} accessibilityLiveRegion="polite">
            {ids.length > 1000 ? "اختاري 1000 منتج على الأكثر." : "المنتجات المحدّدة · " + ids.length}
          </Txt>}
          <Button title={doc ? "تأكيد التسعير" : "معاينة الأسعار"} testID={doc ? "prices-apply" : "prices-review"}
            disabled={!choice} loading={busy} onPress={next} />
          {!!doc && <Button title="تعديل الاختيار" variant="ghost" disabled={busy} onPress={edit} testID="prices-edit" />}
        </View>}>
      {read.error ? <Problem message={read.error} retry={reload} />
        : !catalog || read.loading ? <Loading label="جارٍ تحميل أسعار الفريق" count={3} />
        : <ScreenTransition kind={saved ? "pop" : doc ? "forward" : "back"} transitionKey={step} initial={false} fill={false} style={{ gap: space.md }}>
          {doc ? <>
            <Txt kind="heading">{doc.team}</Txt>
            <Line label={scope === "default" ? "الهامش الافتراضي الجديد" : scope === "inherit" ? "العودة إلى هامش الفريق" : "الهامش الخاص"}
              value={doc.proposed + "%"} strong />
            <Line label="المنتجات المشمولة" value={String(rows.length)} />
            <Banner tone={saved ? "success" : "info"} announce
              message={(saved ? "حُفظ التغيير للطلبات الجديدة فقط." : "ستبقى أسعار الطلبات السابقة كما هي.")
                + (scope === "default" ? " تبقى الهوامش الخاصة كما هي." : scope === "inherit" ? " ستتبع هذه المنتجات هامش الفريق تلقائياً." : "")} />
          </> : <>
            <TeamBand data={catalog} />
            <Segmented label="نوع التغيير" value={scope} onChange={changeScope} options={options} disabled={busy} />
            <Txt kind="small" tone="soft">{scope === "default" ? "يتغيّر هامش الفريق وتبقى المنتجات ذات الهامش الخاص كما هي."
              : scope === "selected" ? "اختاري منتجاً أو مجموعة. يبقى هامشها الخاص ثابتاً عند تغيير هامش الفريق."
              : "اختاري المنتجات التي تريدين إعادتها إلى هامش الفريق الحالي وتتبّع تغيّراته."}</Txt>
            {scope !== "inherit" ? <MarginField label={scope === "default" ? "هامش الفريق الجديد" : "الهامش الخاص"}
              value={rate} limits={catalog} onChange={v => { setRate(v); setError(""); }} testID="prices-rate" disabled={busy} />
              : invalidDefault && <Banner tone="warning" message="عدّلي هامش الفريق ضمن حدود الإدارة أولاً." />}
            {editable && available.length > 0 && <>
              <Field label="البحث عن منتج" placeholder="ابحثي باسم المنتج" hideLabel icon={Search} value={search} editable={!busy}
                onChangeText={v => { setSearch(v); setLimit(pageSize); }} testID="prices-search" />
              {categories.length > 1 && <FilterRail prefix="prices-category" value={category}
                options={[{ key: "", label: "الكل" }, ...categories.map(name => ({ key: name, label: name }))]}
                onChange={v => { if (!busy) { setCategory(v); setLimit(pageSize); } }} />}
              {!!rows.length && <View style={[rtlRow, { justifyContent: "space-between", flexWrap: "wrap", gap: space.sm }]}>
                <Button small variant="secondary" title={(selectedAll ? "إلغاء تحديد النتائج" : "تحديد النتائج") + " (" + rows.length + ")"}
                  testID="prices-pick-all" onPress={selectResults} disabled={busy} />
                {!!ids.length && <Button small title="مسح التحديد" variant="ghost" onPress={() => pick([])} disabled={busy} />}
              </View>}
            </>}
          </>}
          {!!rows.length && <>
            <Txt kind="small" tone="soft">سعر المسوّقة الأساسي قبل العروض وربحها والتوصيل. لا يتغيّر سعر بيعكِ الشخصي.</Txt>
            {hidden && <Banner tone="info" message="المبالغ مخفيّة. لإظهارها غيّري خيار إخفاء المبالغ في حسابكِ." />}
          </>}
          <ScreenTransition kind="fade" fill={false} initial={false} transitionKey={scope} style={{ gap: space.sm }}>
            {rows.slice(0, limit).map(row => <Product key={row.id} row={row} hidden={hidden} selected={editable && selected.has(row.id)}
              locked={busy} toggle={editable ? () => pick(selected.has(row.id) ? ids.filter(i => i !== row.id) : [...ids, row.id]) : undefined} />)}
            {rows.length > limit && <Button variant="ghost" title="عرض المزيد" onPress={() => setLimit(n => n + pageSize)} />}
            {!rows.length && <StatePanel title={available.length ? "لا نتائج" : scope === "inherit" ? "لا هوامش خاصة" : "لا منتجات حالياً"}
              body={available.length ? "جرّبي اسماً أو تصنيفاً آخر." : scope === "default" ? "يُطبّق الهامش على المنتجات الجديدة تلقائياً."
                : scope === "inherit" ? "كل المنتجات تتبع هامش الفريق." : "ستظهر المنتجات هنا عند نشرها."} />}
          </ScreenTransition>
          {!doc && <Button variant="ghost" small title="تحديث الأسعار" icon={RefreshCw} onPress={reload} disabled={busy} testID="prices-refresh" />}
        </ScreenTransition>}
    </Sheet>
  );
}
