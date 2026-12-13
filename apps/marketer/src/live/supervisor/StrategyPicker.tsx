// Three smooth profiles, plus a six-band editor for a team or a category.
// Exact saving is always a separate server review. These examples only compare.
import React, { useMemo, useRef, useState } from "react";
import { ScrollView, View } from "react-native";
import { BookmarkPlus, CheckCircle2, Circle, LockKeyhole, SlidersHorizontal, Sparkles } from "lucide-react-native";
import { PumpCounter, ScreenTransition, Segmented } from "@naturecare/ui";
import { ActionPressable } from "../../design/ActionPressable";
import { formatAmount, formatMoney } from "../../design/format";
import { Banner, Button, Card, Txt } from "../../design/kit";
import { usePalette } from "../../design/Theme";
import { font, radius, space } from "../../design/tokens";
import { SwitchRow } from "../goals/parts";
import { rtlRow } from "../storefront/controls";
import { BandPicker, bandDraft, bandRule } from "./BandPicker";
import { MarginField } from "./MarginField";
import { marginHint, parseMargin } from "./teamSettings";
import { priceAt, pricingExamples, profitAt, ruleRate, strategies, type BandRule, suggestedRate, unitsForSameProfit,
  type PricingBook, type PricingPlan, type PricingRow, type PricingRule, type Strategy } from "./pricing";

const modes = [{ key: "quick" as const, label: "نسبة سريعة" }, { key: "help" as const, label: "ساعدني" }];
type Props = {
  book: PricingBook; category: string; mode: "quick" | "help" | "bands"; initialRule?: BandRule; hidden: boolean; busy: boolean;
  onSelectProducts: () => void;
  onReview: (plan: PricingPlan) => void; onTemplate: (rule: PricingRule) => void;
};

function SaleExample({ row, rate }: { row: PricingRow; rate: number }) {
  const c = usePalette();
  const price = priceAt(row.base, rate);
  const earning = profitAt(row.base, rate);
  if (earning < 0 || price > 9999999999) return <Banner tone="warning" message={"راجعي نسبة «" + row.name + "». السعر بعد التقريب خارج الحدود."} />;
  const before = row.before;
  const difference = before == null ? 0 : Math.round((price - before) * 100) / 100;
  const equivalent = before == null ? null : unitsForSameProfit(before - row.base, earning);
  return (
    <View style={{ gap: space.sm }} testID={"prices-example-" + row.id}>
      <View style={[rtlRow, { alignItems: "center", gap: space.sm }]}>
        <Txt style={{ flex: 1, fontFamily: font.bold }}>{row.name}</Txt>
        <Txt tone="brand" numeric>{formatAmount(rate)}%</Txt>
      </View>
      <Txt kind="caption" tone="soft">سعر الإدارة {formatMoney(row.base)}</Txt>
      <View style={[rtlRow, { flexWrap: "wrap", gap: space.sm }]}>
        {([["ربحكِ للقطعة", earning], ["سعر المسوّقة", price]] as const).map(([label, amount]) => (
          <View key={label} style={{ gap: space.xs, flex: 1, minWidth: amount >= 100000 ? 158 : 111 }}>
            <Txt kind="small" tone="soft">{label}</Txt>
            <View style={[rtlRow, { alignItems: "center" }]}>
              <PumpCounter value={amount} size={amount >= 10000 ? 16 : 18} color={c.brand} pace="brisk" accessibilityLabel={label + " " + formatMoney(amount)} />
            </View>
          </View>
        ))}
      </View>
      {before != null && <Txt kind="small" tone="brand">{difference === 0 ? "يبقى سعر المسوّقة كما هو."
        : (difference < 0 ? "ينخفض" : "يرتفع") + " سعر المسوّقة بمقدار " + formatMoney(Math.abs(difference)) + "."}</Txt>}
      {difference !== 0 && equivalent != null && equivalent !== 10 && (
        <Txt kind="small" tone="soft">لمعادلة ربح 10 قطع بالسعر السابق، تحتاجين لبيع {equivalent === 1 ? "قطعة واحدة" : equivalent === 2 ? "قطعتين" : equivalent + (equivalent < 11 ? " قطع" : " قطعة")} بالسعر الجديد.</Txt>
      )}
      {earning === 0 && <Txt kind="small" tone="soft">بهذا السعر لا تربحين من القطعة.</Txt>}
    </View>
  );
}

export function StrategyPicker({ book, category, mode, initialRule, hidden, busy, onSelectProducts, onReview, onTemplate }: Props) {
  const c = usePalette();
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [active, choose] = useState<"quick" | "help">(mode === "quick" ? "quick" : "help");
  const [rate, setRate] = useState("");
  const [selected, select] = useState<Strategy>("balanced");
  const [bands, openBands] = useState(mode === "bands");
  const [draft, update] = useState(() => bandDraft(book, initialRule));
  const [coreOnly, focus] = useState(!!initialRule?.coreOnly);
  const [lowerOnly, lower] = useState(!!initialRule?.lowerOnly);
  const showBands = (visible: boolean) => {
    openBands(visible);
    scroll.current?.scrollTo({ y: 0, animated: false });
  };
  const name = category ? book.catalog.categories.find((item) => item.id === category)?.name ?? "التصنيف المحدّد" : "كل المنتجات";
  const parsed = parseMargin(rate, book);
  const rule = useMemo<PricingRule | null>(() => {
    if (active === "quick") return parsed == null ? null : { kind: "percent", rate: parsed };
    const plan = bands ? bandRule(draft, book) : { kind: "strategy" as const, strategy: selected };
    return plan && { ...plan, ...(coreOnly ? { coreOnly } : {}), ...(lowerOnly ? { lowerOnly } : {}) };
  }, [active, selected, coreOnly, lowerOnly, parsed, draft, book, bands]);
  const { samples, unlocked, pinned, coreCount, total, excluded, clamped, blocked } = useMemo(() => pricingExamples(book, category, rule), [book, category, rule]);
  const reference = useMemo(() => pricingExamples(book, category, { kind: "strategy", strategy: selected, coreOnly }).samples, [book, category, selected, coreOnly]);
  const middle = reference.reduce<PricingRow | undefined>((pick, row) =>
    !pick || Math.abs(row.base - 1750) < Math.abs(pick.base - 1750) ? row : pick, undefined);
  const sampleRate = (row: PricingRow, strategy: Strategy) => suggestedRate(row.base, strategy, book);
  const fixed = book.min === book.max;
  return (
    <View style={{ flex: 1 }}>
      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, gap: space.md }}>
        <Txt kind="heading" accessibilityRole="header">{name}</Txt>
        <View style={[rtlRow, { gap: space.sm, flexWrap: "wrap", alignItems: "center" }]}>
          <Txt kind="small" tone="soft">قابل للتعديل · {unlocked}</Txt>
          {!!pinned && <View style={[rtlRow, { alignItems: "center", gap: space.xs }]}>
            <LockKeyhole color={c.goldInk} size={16} aria-hidden />
            <Txt kind="small" tone="gold">مثبّت · {pinned}</Txt>
          </View>}
        </View>
        {!bands && <Segmented label="طريقة التسعير" value={active} onChange={choose} options={modes} disabled={busy} />}
        <ScreenTransition kind="rise" fill={false} transitionKey={bands ? "bands" : active} duration={190}>
          {active === "quick" ? (
            <Card style={{ gap: space.sm }}>
              <MarginField label="نسبة الربح" limits={book} value={rate} onChange={setRate} testID="prices-margin" disabled={busy} />
              <Txt kind="small" tone="soft">{category ? "تسري النسبة على منتجات هذا التصنيف فقط." : "تصبح هذه النسبة افتراضية للفريق وتشمل المنتجات الجديدة."} تبقى الأسعار المثبّتة دون تغيير.</Txt>
              <Button small title="تحديد منتجات بالاسم" variant="ghost" disabled={busy} onPress={onSelectProducts} testID="prices-select-products" />
            </Card>
          ) : (
            <View style={{ gap: space.sm }}>
              {bands ? <>
                <BandPicker book={book} category={category} draft={draft} rule={rule?.kind === "bands" ? rule : null}
                  hidden={hidden} busy={busy} onChange={update} />
                <Button title="اختيار خطة أخرى" variant="ghost" disabled={busy} onPress={() => showBands(false)} />
              </> : <>
              <View style={[rtlRow, { gap: space.sm, alignItems: "center" }]}>
                <Sparkles color={c.goldInk} size={18} aria-hidden />
                <Txt kind="small" tone="soft" style={{ flex: 1 }}>{fixed ? "حدّدت الإدارة نسبة واحدة. ستتساوى الاقتراحات." : "كلما ارتفع سعر المنتج، خفّضنا نسبة الربح المقترحة."} {marginHint(book)}</Txt>
              </View>
              {!!middle && !hidden && <Txt kind="small" tone="soft">قارني ربحكِ على «{middle.name}» بسعر إدارة {formatMoney(middle.base)}</Txt>}
              <View accessibilityRole="radiogroup" style={{ gap: space.sm }}>
                {strategies.map(({ key, title, caption }) => {
                  const picked = selected === key;
                  const Mark = picked ? CheckCircle2 : Circle;
                  const rates = reference.map((row) => sampleRate(row, key));
                  const range = rates.length && !hidden ? rates[0] === rates[rates.length - 1]
                    ? formatAmount(rates[0]) + "%" : "من " + formatAmount(rates[0]) + "% إلى " + formatAmount(rates[rates.length - 1]) + "%" : "";
                  const referencePrice = middle && priceAt(middle.base, sampleRate(middle, key));
                  const example = middle && !hidden && referencePrice != null ? referencePrice < middle.base || referencePrice > 9999999999
                    ? "تحتاج النسبة إلى مراجعة" : "ربح القطعة " + formatMoney(profitAt(middle.base, sampleRate(middle, key))) : "";
                  return (
                    <ActionPressable key={key} accessibilityRole="radio" aria-checked={picked} accessibilityState={{ checked: picked, disabled: busy }}
                      disabled={busy} onPress={() => select(key)} testID={"prices-help-" + key}
                      accessibilityLabel={[title, range, example, picked ? caption : ""].filter(Boolean).join("، ")}
                      style={({ pressed }) => ({ gap: space.xs, padding: space.md, borderRadius: radius.md, borderWidth: 1,
                        backgroundColor: pressed || picked ? c.brandSoft : c.surface, borderColor: picked ? c.brand : c.line })}>
                      <View style={[rtlRow, { alignItems: "center", gap: space.sm, flexWrap: "wrap" }]}>
                        <Mark color={picked ? c.brand : c.inkSoft} size={21} aria-hidden />
                        <Txt style={{ flexGrow: 1, fontFamily: font.bold }}>{title}</Txt>
                        {!!example && <Txt tone="brand" kind="small" numeric>{example}</Txt>}
                      </View>
                      {!!range && <Txt kind="caption" tone="soft" numeric>{range}</Txt>}
                      {picked && <ScreenTransition kind="rise" fill={false} transitionKey={key} duration={170}>
                        <Txt kind="small">{caption}</Txt>
                      </ScreenTransition>}
                    </ActionPressable>
                  );
                })}
              </View>
              <ActionPressable accessibilityRole="button" disabled={busy} onPress={() => showBands(true)} testID="prices-help-bands"
                accessibilityLabel="التحكم الذكي، اختاري نسب الربح لست شرائح سعرية"
                style={({ pressed }) => ({ gap: space.xs, padding: space.md, borderRadius: radius.md, borderWidth: 1,
                  backgroundColor: pressed ? c.brandSoft : c.surface, borderColor: c.goldInk })}>
                <View style={[rtlRow, { alignItems: "center", gap: space.sm }]}>
                  <SlidersHorizontal color={c.goldInk} size={21} aria-hidden />
                  <Txt style={{ flex: 1, fontFamily: font.bold }}>التحكم الذكي</Txt>
                  <Txt tone="gold" kind="small">6 شرائح</Txt>
                </View>
                <Txt kind="small" tone="soft">جرّبي باقات الإدارة أو اختاري نسبة لكل شريحة واحفظي باقتكِ.</Txt>
              </ActionPressable>
              </>}
              {total > 0 && !hidden && <Card style={{ gap: space.sm }}>
                <SwitchRow title="ركّزي على 1,500 إلى 2,000 ل.س" label="ركّزي على الفئة السعرية الأكثر انتشاراً"
                  detail={coreCount ? `يشمل ${coreCount} من ${total} ضمن هذا النطاق. تبقى بقية الأسعار كما هي.` : "لا توجد منتجات في هذه الفئة السعرية هنا."}
                  value={coreOnly} onChange={focus} busy={busy || (!coreCount && !coreOnly)} testID="prices-core-only" />
                <View style={{ height: 1, backgroundColor: c.line }} />
                <SwitchRow title="خفّضي فقط" detail="تجاهلي أي منتج لن ينخفض سعره للمسوّقة." value={lowerOnly}
                  onChange={lower} busy={busy} testID="prices-lower-only" />
              </Card>}
            </View>
          )}
        </ScreenTransition>
        {!!excluded && !hidden && <Txt kind="small" tone="soft">استُبعد لعدم انخفاض السعر · {excluded}</Txt>}
        {!!clamped && !hidden && <Txt kind="small" tone="soft">اقتراحات عُدّلت لتبقى ضمن حدود الإدارة · {clamped}</Txt>}
        {!!blocked && <Banner tone="warning" message={"سعر المسوّقة بعد التقريب خارج الحدود في " + blocked + " من المنتجات. راجعي النسبة أو نطاق الخطة قبل المتابعة."} />}
        {!unlocked && !blocked && <Banner tone="warning" message={excluded ? "لا أسعار تنخفض مع هذه الخطة. جرّبي خطة أخرى أو ألغِي «خفّضي فقط»." : pinned ? "كل المنتجات مثبّتة. أزيلي التثبيت أولاً لتعديل الربح." : "لا منتجات متاحة للتسعير هنا."} />}
        {!!rule && !!unlocked && !hidden && (
          <Card style={{ gap: space.md }}>
            <Txt kind="heading">{samples.length === 1 ? "مثال من منتجاتكِ" : "أمثلة من منتجاتكِ"}</Txt>
            {samples.map((row, index) => (
              <View key={row.id} style={index ? { borderTopWidth: 1, borderTopColor: c.line, paddingTop: space.md } : undefined}>
                <SaleExample row={row} rate={ruleRate(row.base, rule, book)} />
              </View>
            ))}
            <Txt kind="caption" tone="soft">نقرّب سعر المسوّقة لأقرب ليرة لكل قطعة قبل ضرب الكمية. الأمثلة قبل العروض. حجم المبيعات يتأثر أيضاً بالطلب والسعر الذي تختاره المسوّقة.</Txt>
          </Card>
        )}
        <Button title={category ? "حفظ كقالب للتصنيف" : "حفظ كقالب لكل المنتجات"} testID="prices-template-save" icon={BookmarkPlus} variant="secondary"
          onPress={() => rule && onTemplate(rule)} disabled={!rule || busy} />
      </ScrollView>
      <View style={{ padding: space.md, borderTopColor: c.line, borderTopWidth: 1 }}>
        <Button title="مراجعة الأسعار" testID="prices-review" loading={busy} disabled={!rule || !unlocked || !!blocked || busy}
          onPress={() => rule && onReview({ ...rule, category: category || null })} />
      </View>
    </View>
  );
}
