// «رسوم التحصيل» in the shipping settings: for each company the officer ships with, the fixed fee the company deducts by
// order amount band (server: captain_shipping_fees / captain_save_shipping_fees), and an exception for any of his areas the
// company charges differently. A change applies to new orders only; the console reads and edits the same bands.
import React, { useEffect, useMemo, useState } from "react";
import { Animated, Pressable, TextInput, View } from "react-native";
import { duration, ease } from "@naturecare/ui";
import { Card, Icon, RollingNumber, Text, useTheme } from "./primitives";
import { StateButton } from "./StateButton";
import { ListLoading } from "./Loading";
import { Collapsible } from "./ShippingSwitcher";
import { FieldError, PillButton, Reveal, buzz, usePress, useStill } from "./ShippingKit";
import { useAnimatedValue } from "./animation";
import { api } from "../services/api";
import { usePendingChange } from "./PendingChanges";
import { money } from "../domain/model";
import {
  addRow, draftFromTiers, feeFor, parseAmount, removeRow, rowFrom, sameTiers, tierSummary, tiersFromDraft,
  type DraftRow, type FeeArea, type FeeSchedule, type FeeTier,
} from "../domain/shipping-fees";

const message = (e: unknown) => (e instanceof Error && e.message ? e.message : "تعذّر الاتصال بالخادم");
const group = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
const MAX_BANDS = 20;

/** A money field: digits only (Arabic digits accepted), grouped by thousands when it loses focus. */
function AmountField({ label, value, placeholder, onChange, error, testID, width }: {
  label: string; value: string; placeholder?: string; onChange: (v: string) => void; error?: string; testID?: string; width?: number;
}) {
  const { colors, s } = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={width ? { width } : { flex: 1, minWidth: 0 }}>
      <TextInput testID={testID} accessibilityLabel={label} accessibilityHint={error || undefined} keyboardType="number-pad" inputMode="numeric"
        value={value} placeholder={placeholder} placeholderTextColor={colors.muted} maxLength={15} selectTextOnFocus
        onFocus={() => setFocused(true)}
        onBlur={() => { setFocused(false); const n = parseAmount(value); if (!Number.isNaN(n)) onChange(group(n)); }}
        onChangeText={onChange}
        style={[s.input, { minHeight: 46, paddingVertical: 6, fontWeight: "700", fontVariant: ["tabular-nums"], textAlign: "right", outlineStyle: "none" } as object,
          {
          borderWidth: focused || error ? 2 : 1, borderColor: error ? colors.red : focused ? colors.primary : colors.field }]} />
    </View>
  );
}

/** One band: where it starts (derived), where it ends and its fee. */
function BandRow({ index, from, row, last, only, issues, onChange, onRemove, testID }: {
  index: number; from: number; row: DraftRow; last: boolean; only: boolean; issues: { to?: string; fee?: string };
  onChange: (r: DraftRow) => void; onRemove: () => void; testID: string;
}) {
  const { colors, s } = useTheme();
  const press = usePress(), still = useStill();
  return (
    <View testID={testID} style={{ gap: 6, paddingHorizontal: 10, paddingTop: 4, paddingBottom: 10, borderRadius: 16, borderWidth: 1, borderColor: issues.to || issues.fee ? colors.red : colors.border, backgroundColor: colors.bg }}>
      <View style={[s.row, { gap: 8 }]}>
        <View style={{ width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.soft }}>
          <Text style={{ fontSize: 13, fontWeight: "700", color: colors.primary, fontVariant: ["tabular-nums"] }}>{index + 1}</Text>
        </View>
        <Text style={{ flex: 1, fontWeight: "700" }} numberOfLines={2}>
          من {Number.isFinite(from) ? money(from) : "…"}{last && !row.to.trim() ? <Text style={[s.muted, { fontWeight: "400", fontSize: 13 }]}>{" ·\u00A0وما\u00A0فوق"}</Text> : null}
        </Text>
        {!only ? (
          <Animated.View style={{ transform: [{ scale: still ? 1 : press.scale }] }}>
            <Pressable testID={testID + "-remove"} accessibilityRole="button" accessibilityLabel={`حذف الشريحة ${index + 1}`} onPress={onRemove}
              onPressIn={press.handlers.onPressIn} onPressOut={press.handlers.onPressOut}
              hitSlop={4} style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: pressed ? colors.dangerFill : "transparent" })}>
              <Icon name="trash" size={18} color={colors.red} />
            </Pressable>
          </Animated.View>
        ) : null}
      </View>
      <View style={[s.row, { gap: 8, alignItems: "flex-start" }]}>
        <AmountField testID={testID + "-to"} label={`نهاية الشريحة ${index + 1} بالليرة`} value={row.to} placeholder={last ? "وما فوق" : "مثلاً 100,000"} error={issues.to}
          onChange={(to) => onChange({ ...row, to })} />
        <AmountField testID={testID + "-fee"} label={`رسوم تحصيل الشريحة ${index + 1} بالليرة`} value={row.fee} placeholder="مثلاً 1,500" error={issues.fee}
          onChange={(fee) => onChange({ ...row, fee })} />
      </View>
      {/* The band's problems span the whole row, so a long message never squeezes into one column. */}
      <FieldError message={[issues.to, issues.fee].filter(Boolean).join("\n")} />
    </View>
  );
}

/** The band list editor with a «try an amount» check and its own save button. */
function BandEditor({ initial, saveLabel, readonly, onSave, onCancel, testID, trialBox = true, fresh = false }: {
  initial: FeeTier[]; saveLabel: string; readonly: boolean; onSave: (tiers: FeeTier[]) => Promise<unknown>; onCancel?: () => void; testID: string;
  /** The «try an amount» check; shown on the company's bands only, to keep the nested exception editors short. */
  trialBox?: boolean;
  /** A new exception: saving it is a change even before a band is edited. */
  fresh?: boolean;
}) {
  const { colors, s } = useTheme();
  const [rows, setRows] = useState<DraftRow[]>(() => (initial.length ? draftFromTiers(initial) : addRow([])));
  // The first rows arrive with the opening card (its height animates): only a band added later rises in, so the
  // opening is one motion, not one per row.
  const [firstKeys] = useState(() => new Set(rows.map((r) => r.key)));
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [trial, setTrial] = useState("");
  const [error, setError] = useState("");
  const { tiers, issues } = useMemo(() => tiersFromDraft(rows), [rows]);
  // An empty company's single blank band is not a change until something is typed in it.
  const blank = rows.every((r) => !r.to.trim() && !r.fee.trim());
  const dirty = fresh || (initial.length ? !sameTiers(tiers, initial) || rows.length !== initial.length : !blank);
  const run = async () => {
    setError("");
    try { await onSave(tiers); buzz("success"); } catch (e) { setError(message(e)); buzz("error"); throw e; }
  };
  // In the preferences, the screen's bar approves it with the other changes; elsewhere it keeps its own button.
  const pooled = usePendingChange(testID, {
    count: dirty && !readonly ? 1 : 0, apply: run, section: "shipping",
    discard: () => { if (onCancel) onCancel(); else { setRows(initial.length ? draftFromTiers(initial) : addRow([])); setTouched({}); } },
    problem: issues.length ? "أكمل شرائح رسوم التحصيل: لكل شريحة نهايتها ورسومها، والأخيرة وحدها «وما فوق»." : null,
    // Pressing the bar while a band is incomplete marks every field to fix, not only the ones already typed in.
    reveal: () => setTouched(Object.fromEntries(rows.flatMap((r) => [[r.key + "to", true], [r.key + "fee", true]]))),
  });
  const shown = (i: number, field: "to" | "fee") => {
    const issue = issues.find((x) => x.row === i && x.field === field);
    return issue && touched[rows[i].key + field] ? issue.message : undefined;
  };
  const trialAmount = parseAmount(trial), trialFee = issues.length || Number.isNaN(trialAmount) ? null : feeFor(tiers, trialAmount);
  const change = (i: number, r: DraftRow) => {
    setRows((list) => list.map((x, j) => (j === i ? r : x)));
    setTouched((t) => ({ ...t, [r.key + "to"]: t[r.key + "to"] || r.to !== rows[i].to, [r.key + "fee"]: t[r.key + "fee"] || r.fee !== rows[i].fee }));
  };
  return (
    <View style={{ gap: 8 }} testID={testID}>
      <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[s.row, { gap: 8, paddingHorizontal: 11 }]}>
        <Text style={[s.muted, { flex: 1, fontSize: 12, fontWeight: "700" }]} numberOfLines={1}>إلى (ل.س)</Text>
        <Text style={[s.muted, { flex: 1, fontSize: 12, fontWeight: "700" }]} numberOfLines={1}>الرسوم (ل.س)</Text>
      </View>
      {rows.map((r, i) => (
        <Reveal key={r.key} kind="rise" ms={200} instant={firstKeys.has(r.key)}>
          <BandRow testID={`${testID}-band-${i}`} index={i} from={rowFrom(rows, i)} row={r} last={i === rows.length - 1} only={rows.length === 1}
            issues={{ to: shown(i, "to"), fee: shown(i, "fee") }} onChange={(x) => change(i, x)}
            onRemove={() => { buzz("select"); setRows((list) => removeRow(list, i)); }} />
        </Reveal>
      ))}
      <PillButton testID={testID + "-add"} kind="outline" icon="plus" label="إضافة شريحة" disabled={readonly || rows.length >= MAX_BANDS}
        onPress={() => {
          buzz("select");
          // The open last band needs an end now: show its field as required right away.
          const last = rows[rows.length - 1];
          if (last) setTouched((t) => ({ ...t, [last.key + "to"]: true }));
          setRows(addRow);
        }} />
      {trialBox ? <View style={{ gap: 6, padding: 12, borderRadius: 14, backgroundColor: colors.soft }}>
        <View style={[s.row, { gap: 8, alignItems: "center" }]}>
          <Icon name="cash" size={18} color={colors.primary} />
          <Text style={{ fontWeight: "700" }} numberOfLines={1}>جرّب مبلغاً</Text>
          <AmountField testID={testID + "-trial"} label="مبلغ طلب للتجربة" value={trial} onChange={setTrial} placeholder="مثلاً 165,000" />
        </View>
        <View accessibilityLiveRegion="polite" style={[s.row, { gap: 6, minHeight: 24 }]}>
          {!trial.trim() ? <Text style={[s.muted, { fontSize: 13 }]}>اكتب مبلغ طلب لترى رسوم تحصيله.</Text>
            : issues.length ? <Text style={[s.muted, { fontSize: 13 }]}>أكمل الشرائح أولاً.</Text>
            : trialFee === null ? <Text style={{ fontSize: 13, color: colors.warning, fontWeight: "700" }}>لا توجد شريحة تغطي هذا المبلغ.</Text>
            : <>
                <Text style={{ fontSize: 13 }}>رسوم التحصيل:</Text>
                <RollingNumber value={trialFee} format={(n) => money(n)} style={{ fontSize: 15, fontWeight: "700", color: colors.primary, fontVariant: ["tabular-nums"] }} />
              </>}
        </View>
      </View> : null}
      {error ? <Text accessibilityRole="alert" style={{ color: colors.red, fontSize: 13 }}>{error}</Text> : null}
      {dirty && issues.length ? <Text style={[s.muted, { fontSize: 12 }]}>أكمل لكل شريحة نهايتها ورسومها؛ الأخيرة وحدها تبقى «وما فوق».</Text>
        : dirty && pooled ? <Text style={{ fontSize: 12, color: colors.info }}>تُعتمد مع باقي التغييرات من الشريط أسفل الشاشة.</Text> : null}
      {(dirty && !pooled) || onCancel ? (
        <Reveal kind="rise" ms={180}>
          {/* Stacked, so the save label is never cut beside «إلغاء» in a nested editor. */}
          <View style={{ gap: 8 }}>
            {!pooled ? <StateButton testID={testID + "-save"} label={saveLabel} doneLabel="حُفظت" disabled={readonly || issues.length > 0} onPress={run} /> : null}
            {onCancel ? <StateButton outline label={pooled ? "إلغاء الاستثناء الجديد" : "إلغاء"} onPress={async () => onCancel()} /> : null}
          </View>
        </Reveal>
      ) : null}
    </View>
  );
}

/** A chevron that turns with the open state. */
function Chevron({ open }: { open: boolean }) {
  const still = useStill();
  const t = useAnimatedValue(open ? 1 : 0);
  useEffect(() => {
    if (still) { t.setValue(open ? 1 : 0); return; }
    // A two-way state change: the kit's ease-in-out, not React Native's default curve.
    const run = Animated.timing(t, { toValue: open ? 1 : 0, duration: duration.feedback, easing: ease.inOut, useNativeDriver: true });
    run.start();
    return () => run.stop();
  }, [open, still, t]);
  return (
    <Animated.View style={{ transform: [{ rotate: t.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "180deg"] }) }] }}>
      <Icon name="chev" size={18} />
    </Animated.View>
  );
}

/** One company: a header that opens its bands, then the area exceptions. */
function CompanyFees({ item, readonly, startOpen, onSaved }: { item: FeeSchedule; readonly: boolean; startOpen: boolean; onSaved: (list: FeeSchedule[]) => void }) {
  const { colors, s } = useTheme();
  const [open, setOpen] = useState(startOpen);
  const [openArea, setOpenArea] = useState<string | null>(null);
  const [adding, setAdding] = useState<"pick" | FeeArea | null>(null);
  const [notice, setNotice] = useState<{ scope: string; text: string; at: number } | null>(null);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice((n) => (n && n.at === notice.at ? null : n)), 3200);
    return () => clearTimeout(timer);
  }, [notice]);
  const areas = item.areas ?? [];
  const free = areas.filter((a) => !item.exceptions.some((e) => e.area_id === a.area_id));
  // The editor remounts with the saved bands, so the confirmation lives here and stays a moment after the save.
  const save = (area: string | null, tiers: FeeTier[], text = "حُفظت · تسري على الطلبات الجديدة") =>
    api.captainSaveShippingFees(item.company_id, area, tiers).then((list) => { onSaved(list); setNotice({ scope: area ?? "company", text, at: Date.now() }); });
  const savedNote = (scope: string) => notice?.scope === scope ? (
    <Reveal key={notice.at} kind="rise" ms={200}>
      <View accessibilityLiveRegion="polite" testID={"fees-saved-" + scope} style={[s.row, { gap: 6, alignSelf: "flex-start", minHeight: 32, paddingHorizontal: 12, borderRadius: 16, backgroundColor: colors.successFill }]}>
        <Icon name="checkc" size={16} color={colors.green} />
        <Text style={{ fontSize: 13, fontWeight: "700", color: colors.green }}>{notice.text}</Text>
      </View>
    </Reveal>
  ) : null;
  const extra = item.exceptions.length ? ` · ${item.exceptions.length === 1 ? "استثناء واحد" : item.exceptions.length === 2 ? "استثناءان" : `${item.exceptions.length} استثناءات`}` : "";
  return (
    <View testID={"fees-" + item.company_id} style={{ borderRadius: 18, borderWidth: 1, borderColor: open ? colors.primary : colors.border, backgroundColor: colors.card, overflow: "hidden" }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`${item.company}، ${tierSummary(item.tiers)}${extra}`}
        onPress={() => { buzz("select"); setOpen((v) => !v); }}
        style={({ pressed }) => [s.row, { gap: 10, minHeight: 64, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: pressed ? colors.soft : "transparent" }]}>
        <View style={{ width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: colors.soft }}>
          <Icon name="truck" size={20} color={colors.primary} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={{ fontWeight: "700", fontSize: 16 }} numberOfLines={1}>{item.company}</Text>
          <Text style={[s.muted, { fontSize: 13, color: item.tiers.length ? colors.muted : colors.warning }]} numberOfLines={2}>{tierSummary(item.tiers)}{extra}</Text>
        </View>
        <Chevron open={open} />
      </Pressable>
      <Collapsible open={open} keepMounted>
        <View style={{ gap: 12, paddingHorizontal: 12, paddingBottom: 14 }}>
          {item.updated_by_admin ? (
            <View style={[s.row, { gap: 6 }]}>
              <Icon name="sliders" size={14} color={colors.info} />
              <Text style={{ fontSize: 12, color: colors.info }}>آخر تعديل من لوحة التحكم.</Text>
            </View>
          ) : null}
          <BandEditor key={(item.updated_at || "new") + item.tiers.length} testID={"fees-" + item.company_id + "-company"} initial={item.tiers} readonly={readonly}
            saveLabel={item.tiers.length ? "حفظ رسوم الشركة" : "اعتماد رسوم الشركة"} onSave={(tiers) => save(null, tiers)} />
          {savedNote("company")}

          <View style={{ gap: 8, paddingTop: 4 }}>
            <View style={[s.row, { gap: 8 }]}>
              <Icon name="pin" size={16} color={colors.primary} />
              <Text accessibilityRole="header" style={{ flex: 1, fontWeight: "700" }}>استثناءات المناطق</Text>
            </View>
            <Text style={[s.muted, { fontSize: 12 }]}>منطقة تتقاضى فيها {item.company} رسوماً مختلفة عن شرائحها العامة.</Text>
            {item.exceptions.map((e) => {
              const isOpen = openArea === e.area_id;
              return (
                <View key={e.area_id} testID={"fees-exception-" + e.area_id} style={{ borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg }}>
                  <Pressable accessibilityRole="button" accessibilityState={{ expanded: isOpen }} accessibilityLabel={`استثناء ${e.name}، ${tierSummary(e.tiers)}`}
                    onPress={() => setOpenArea(isOpen ? null : e.area_id)}
                    style={({ pressed }) => [s.row, { gap: 8, minHeight: 52, paddingHorizontal: 12, borderRadius: 14, backgroundColor: pressed ? colors.soft : "transparent" }]}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={{ fontWeight: "700" }} numberOfLines={1}>{e.province ? e.province + " · " : ""}{e.name}</Text>
                      <Text style={[s.muted, { fontSize: 12 }]} numberOfLines={1}>{tierSummary(e.tiers)}</Text>
                    </View>
                    <Chevron open={isOpen} />
                  </Pressable>
                  <Collapsible open={isOpen} keepMounted>
                    <View style={{ gap: 10, padding: 12, paddingTop: 0 }}>
                      <BandEditor key={(e.updated_at || "") + e.tiers.length} testID={"fees-exception-" + e.area_id + "-editor"} initial={e.tiers} readonly={readonly} trialBox={false}
                        saveLabel={`حفظ استثناء ${e.name}`} onSave={(tiers) => save(e.area_id, tiers)} />
                      {savedNote(e.area_id)}
                      <StateButton outline danger icon="trash" label={`إزالة استثناء ${e.name}`} savingLabel="جارٍ الإزالة…" doneLabel="أُزيل" disabled={readonly}
                        onPress={async () => { await save(e.area_id, [], `أُزيل استثناء ${e.name}`); setNotice({ scope: "removed", text: `أُزيل استثناء ${e.name}`, at: Date.now() }); setOpenArea(null); }} />
                    </View>
                  </Collapsible>
                </View>
              );
            })}
            {savedNote("removed")}
            {savedNote("added")}
            {adding === null ? (
              free.length ? <PillButton testID={"fees-" + item.company_id + "-add-exception"} kind="outline" icon="plus" label="استثناء لمنطقة" disabled={readonly}
                onPress={() => { buzz("select"); setAdding(free.length === 1 ? free[0] : "pick"); }} />
              : areas.length ? <Text style={[s.muted, { fontSize: 12 }]}>كل مناطقك مع هذه الشركة لها استثناء.</Text> : null
            ) : adding === "pick" ? (
              <Reveal kind="rise" ms={200}>
                <View style={{ gap: 8 }}>
                  <Text style={{ fontWeight: "700" }}>اختر المنطقة</Text>
                  <View style={[s.row, { gap: 8, flexWrap: "wrap" }]}>
                    {free.map((a) => (
                      <Pressable key={a.area_id} testID={"fees-pick-" + a.area_id} accessibilityRole="button" accessibilityLabel={`استثناء لمنطقة ${a.name}`} onPress={() => { buzz("select"); setAdding(a); }}
                        style={({ pressed }) => [s.chip, { minHeight: 44, gap: 6, backgroundColor: pressed ? colors.soft : colors.card, borderWidth: 1, borderColor: colors.border }]}>
                        <Icon name="pin" size={14} color={colors.primary} />
                        <Text style={{ fontWeight: "700", color: colors.primary }}>{a.province ? a.province + " · " : ""}{a.name}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <PillButton kind="outline" label="إلغاء" onPress={() => setAdding(null)} />
                </View>
              </Reveal>
            ) : (
              <Reveal kind="rise" ms={200}>
                <View style={{ gap: 8, padding: 12, borderRadius: 14, borderWidth: 2, borderColor: colors.primary, backgroundColor: colors.bg }}>
                  <Text style={{ fontWeight: "700" }}>استثناء جديد · {adding.province ? adding.province + " · " : ""}{adding.name}</Text>
                  <Text style={[s.muted, { fontSize: 12 }]}>بدأنا من شرائح الشركة؛ عدّل ما يختلف في هذه المنطقة.</Text>
                  <BandEditor fresh testID={"fees-" + item.company_id + "-new-exception"} initial={item.tiers} readonly={readonly} trialBox={false} saveLabel={`حفظ استثناء ${adding.name}`}
                    onCancel={() => setAdding(null)}
                    onSave={async (tiers) => { const a = adding; await save(a.area_id, tiers); setNotice({ scope: "added", text: `أُضيف استثناء ${a.name}`, at: Date.now() }); setAdding(null); setOpenArea(null); }} />
                </View>
              </Reveal>
            )}
          </View>
        </View>
      </Collapsible>
    </View>
  );
}

export function ShippingFees({ readonly, onLoaded }: { readonly: boolean; /** Each new list of bands, for the areas card's summaries. */ onLoaded?: (list: FeeSchedule[]) => void }) {
  const { colors, s } = useTheme();
  const [load, setLoad] = useState<{ status: "loading" | "ready" | "error"; data: FeeSchedule[]; error: string }>(
    { status: readonly ? "error" : "loading", data: [], error: readonly ? "رسوم التحصيل تحتاج اتصالاً بالخادم" : "" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (readonly) return;
    let live = true;
    api.captainShippingFees().then((data) => { if (live) setLoad({ status: "ready", data, error: "" }); })
      .catch((e) => { if (live) setLoad({ status: "error", data: [], error: message(e) }); });
    return () => { live = false; };
  }, [readonly, attempt]);
  useEffect(() => { if (load.status === "ready") onLoaded?.(load.data); }, [load, onLoaded]);
  return (
    <Card style={{ gap: 12 }} testID="shipping-fees">
      <View style={[s.row, { gap: 8 }]}>
        <Icon name="receipt" size={20} color={colors.primary} />
        <Text accessibilityRole="header" style={{ flex: 1, fontWeight: "700", fontSize: 17 }}>رسوم التحصيل لكل شركة</Text>
      </View>
      <Text style={s.muted}>مبلغ ثابت تقتطعه شركة الشحن حسب قيمة الطلب. التعديل يسري على الطلبات الجديدة فقط؛ كل طلب يحتفظ برسوم وقت إنشائه.</Text>
      {load.status === "loading" ? <ListLoading label="جارٍ جلب رسوم التحصيل" count={2} lines={2} amount={false} testID="shipping-fees-loading" />
        : load.status === "error" ? (
          <View testID="shipping-fees-error" style={{ gap: 8, alignItems: "flex-start" }}>
            <Text accessibilityRole="alert" style={{ color: colors.red }}>{load.error}</Text>
            {!readonly ? <StateButton outline label="إعادة المحاولة" onPress={async () => { setLoad((l) => ({ ...l, status: "loading" })); setAttempt((n) => n + 1); }} /> : null}
          </View>
        ) : !load.data.length ? (
          <Text style={[s.muted, { paddingVertical: 8 }]}>لا شركات شحن مربوطة بمناطقك بعد؛ تربطها الإدارة.</Text>
        ) : load.data.map((item) => (
          <CompanyFees key={item.company_id} item={item} readonly={readonly} startOpen={load.data.length === 1}
            onSaved={(data) => setLoad({ status: "ready", data, error: "" })} />
        ))}
    </Card>
  );
}
