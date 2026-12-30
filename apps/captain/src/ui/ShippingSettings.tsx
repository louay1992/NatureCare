// The shipping officer's settings, in the captain's preferences: per shipping area, after how many days a parcel at the
// company becomes «جاهزة للاستلام» and «حان موعد استردادها» (server: captain_shipping_settings), each company's collection
// fees by amount band (ShippingFees), and the editable pickup
// reminder WhatsApp message (kept in the captain's preferences) with a live preview and a reset.
import React, { useEffect, useMemo, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { Card, Icon, Text, useTheme } from "./primitives";
import { StateButton } from "./StateButton";
import { ListLoading } from "./Loading";
import { Collapsible } from "./ShippingSwitcher";
import { ShippingFees } from "./ShippingFees";
import { usePendingChange } from "./PendingChanges";
import { money } from "../domain/model";
import { tierSummary, type FeeSchedule } from "../domain/shipping-fees";
import { api } from "../services/api";
import { defaultPickupReminderTemplate, renderTemplate } from "../domain/shipping";
import { daysIssue, parseDays, reminderPlaceholders, templateForDisplay, templateForStorage, unknownPlaceholders } from "../domain/shipping-settings";
import { type ShippingSettings as Settings, type ShippingSettingsArea } from "../domain/shipping-stock";
import type { Preferences } from "../domain/preferences";

const message = (e: unknown) => (e instanceof Error && e.message ? e.message : "تعذّر الاتصال بالخادم");
const placeholders = reminderPlaceholders;

function Stepper({ label, value, onChange, invalid, testID }: { label: string; value: string; onChange: (v: string) => void; invalid: boolean; testID: string }) {
  const { colors, s } = useTheme();
  const n = parseDays(value);
  const bump = (by: number) => onChange(String(Math.max(1, Math.min(120, (Number.isNaN(n) ? 0 : n) + by))));
  return (
    // At least 152 wide (48 + 4 + 48 + 4 + 48): two fit side by side on a 390 screen, and they stack on narrower phones
    // instead of overlapping, so a «+» never sits on the other stepper's «−».
    <View style={{ flexGrow: 1, flexBasis: 152, gap: 4 }}>
      <Text style={[s.muted, { fontSize: 12 }]} numberOfLines={2}>{label}</Text>
      <View style={[s.row, { gap: 4 }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={label + " أكثر"} onPress={() => bump(1)} style={[s.iconButton, { backgroundColor: colors.paper }]}><Icon name="plus" size={16} /></Pressable>
        <TextInput testID={testID} accessibilityLabel={label} keyboardType="number-pad" maxLength={3} value={value} onChangeText={onChange} selectTextOnFocus
          style={[s.input, { flex: 1, minHeight: 48, minWidth: 48, paddingVertical: 6, paddingHorizontal: 4, textAlign: "center", fontWeight: "700", fontVariant: ["tabular-nums"], borderColor: invalid ? colors.red : colors.field }]} />
        <Pressable accessibilityRole="button" accessibilityLabel={label + " أقل"} onPress={() => bump(-1)} style={[s.iconButton, { backgroundColor: colors.paper }]}><Icon name="minus" size={16} /></Pressable>
      </View>
    </View>
  );
}

/** The collection fees that apply to an area: its own exception, else its company's bands. */
function areaFees(area: ShippingSettingsArea, fees: FeeSchedule[] | null): string {
  if (!fees) return "…";
  const company = fees.find((c) => c.company_id === area.company_id);
  const exception = company?.exceptions.find((e) => e.area_id === area.area_id);
  if (exception) return "استثناء المنطقة · " + tierSummary(exception.tiers);
  return company ? tierSummary(company.tiers) : "لم تُحدَّد بعد";
}

function Fact({ label, value, tone }: { label: string; value: string; tone?: string }) {
  const { s } = useTheme();
  return (
    <View style={[s.row, { gap: 8, alignItems: "flex-start" }]}>
      <Text style={[s.muted, { flexShrink: 0, fontSize: 13 }]}>{label}</Text>
      <Text selectable style={{ flex: 1, fontSize: 13, fontWeight: "700", color: tone, fontVariant: ["tabular-nums"], textAlign: "left" }}>{value}</Text>
    </View>
  );
}

function AreaRow({ area, pickup, ret, onPickup, onReturn, fees }: { area: ShippingSettingsArea; pickup: string; ret: string; onPickup: (v: string) => void; onReturn: (v: string) => void; fees: FeeSchedule[] | null }) {
  const { colors, s } = useTheme();
  const issue = daysIssue(parseDays(pickup), parseDays(ret));
  const feeLine = areaFees(area, fees);
  return (
    <View testID={"shipping-area-" + area.area_id} style={{ gap: 8, padding: 12, borderRadius: 16, borderWidth: 1, borderColor: issue ? colors.red : colors.border, backgroundColor: colors.card }}>
      {/* Province first: a province can mix delivery and shipping areas, so «حمص · الزهرة» says which one ships. */}
      <View style={[s.row, { gap: 8 }]}>
        <Icon name="pin" size={16} color={colors.primary} />
        <Text style={{ flex: 1, fontWeight: "700" }} numberOfLines={2}>{area.province ? area.province + " · " : ""}{area.name}</Text>
        {area.company ? (
          <View style={[s.row, { gap: 4, paddingHorizontal: 8, minHeight: 26, borderRadius: 13, backgroundColor: colors.soft }]}>
            <Icon name="truck" size={13} color={colors.primary} />
            <Text style={{ fontSize: 12, fontWeight: "700", color: colors.primary }} numberOfLines={1}>{area.company}</Text>
          </View>
        ) : null}
      </View>
      <View testID={"shipping-area-terms-" + area.area_id} style={{ gap: 4, padding: 10, borderRadius: 12, backgroundColor: colors.paper }}>
        <Fact label="أجرة الشحن على الزبون" value={area.delivery_fee == null ? "—" : money(Number(area.delivery_fee) + Number(area.officer_fee ?? 0))} />
        <Fact label="منها أجرك لكل شحنة" value={area.officer_fee == null || Number(area.officer_fee) === 0 ? "—" : money(area.officer_fee)} />
        <Fact label="رسوم تحصيل الشركة" value={feeLine} tone={feeLine === "لم تُحدَّد بعد" ? colors.warning : undefined} />
        <Text style={[s.muted, { fontSize: 11 }]}>يدفع الزبون أجرك ضمن أجرة الشحن، فيبقى معك مما تدفعه الشركة. الأجرتان تحددهما الإدارة، ورسوم التحصيل تحددها أنت أدناه.</Text>
      </View>
      {area.is_default ? <Text style={[s.muted, { fontSize: 12 }]}>المواعيد على الافتراضي</Text> : null}
      <View style={[s.row, { gap: 12, rowGap: 10, flexWrap: "wrap", alignItems: "flex-start" }]}>
        <Stepper testID={"pickup-days-" + area.area_id} label="بعد كم يوماً يصير جاهزاً للاستلام" value={pickup} onChange={onPickup} invalid={!!issue} />
        <Stepper testID={"return-days-" + area.area_id} label="بعد كم يوماً يحين موعد استرداده" value={ret} onChange={onReturn} invalid={!!issue} />
      </View>
      {issue ? <Text accessibilityRole="alert" style={{ color: colors.red, fontSize: 13 }}>{issue}</Text> : null}
    </View>
  );
}

export function ShippingSettings({ prefs, readonly, onSave }: { prefs: Preferences; readonly: boolean; onSave: (changes: Partial<Preferences>) => Promise<unknown> }) {
  const { colors, s } = useTheme();
  // ---- days per area ----
  const [load, setLoad] = useState<{ status: "loading" | "ready" | "error"; data: Settings | null; error: string }>({ status: readonly ? "error" : "loading", data: null, error: readonly ? "الإعدادات تحتاج اتصالاً بالخادم" : "" });
  const [edit, setEdit] = useState<Record<string, { p: string; r: string }>>({});
  const [areaError, setAreaError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (readonly) return;
    let live = true;
    api.captainShippingSettings().then((data) => { if (live) setLoad({ status: "ready", data, error: "" }); }).catch((e) => { if (live) setLoad({ status: "error", data: null, error: message(e) }); });
    return () => { live = false; };
  }, [readonly, attempt]);
  const areas = load.data?.areas ?? [];
  const valueOf = (a: ShippingSettingsArea) => edit[a.area_id] ?? { p: String(a.pickup_days), r: String(a.return_days) };
  const changed = areas.filter((a) => { const v = valueOf(a); return parseDays(v.p) !== a.pickup_days || parseDays(v.r) !== a.return_days; });
  const invalid = changed.some((a) => { const v = valueOf(a); return daysIssue(parseDays(v.p), parseDays(v.r)) !== null; });
  // The companies' bands, reported by the fees card: each area shows the collection fees that apply to it.
  const [fees, setFees] = useState<FeeSchedule[] | null>(null);
  const daysPooled = usePendingChange("shipping-days", { count: changed.length, apply: () => saveAreas(), discard: () => setEdit({}),
    problem: invalid ? "صحّح أيام المناطق المعلّمة بالأحمر قبل الاعتماد." : null, section: "shipping" });
  const saveAreas = async () => {
    setAreaError("");
    try {
      const data = await api.captainShippingSettings({ areas: changed.map((a) => ({ area_id: a.area_id, pickup_days: parseDays(valueOf(a).p), return_days: parseDays(valueOf(a).r) })) });
      setLoad({ status: "ready", data, error: "" });
      setEdit({});
    } catch (e) { setAreaError(message(e)); throw e; }
  };

  // ---- the reminder message ----
  // The box shows the Arabic names of the placeholders; the stored message keeps {name} {company} {waybill} {days}.
  const saved = templateForDisplay(prefs.pickupReminderTemplate || defaultPickupReminderTemplate);
  const fallback = templateForDisplay(defaultPickupReminderTemplate);
  const [text, setText] = useState(saved);
  const [sel, setSel] = useState({ start: saved.length, end: saved.length });
  const [tplError, setTplError] = useState("");
  useEffect(() => { queueMicrotask(() => setText(saved)); }, [saved]);
  const preview = useMemo(() => renderTemplate(templateForStorage(text), { name: "سارة", company: "شركة الأمل للشحن", waybill: "AB12345", days: 8 }), [text]);
  const unknown = unknownPlaceholders(templateForStorage(text));
  const dirty = text.trim() !== saved;
  const isDefault = !prefs.pickupReminderTemplate;
  const saveTemplate = async () => {
    setTplError("");
    try { const stored = templateForStorage(text.trim()); await onSave({ pickupReminderTemplate: stored === defaultPickupReminderTemplate ? "" : stored }); }
    catch (e) { setTplError(message(e)); throw e; }
  };
  const tplPooled = usePendingChange("shipping-template", { count: dirty ? 1 : 0, apply: saveTemplate, discard: () => setText(saved),
    problem: !text.trim() ? "اكتب نص رسالة التذكير قبل الاعتماد." : unknown.length ? "في رسالة التذكير متغير غير معروف؛ استخدم الأزرار." : null, section: "shipping" });

  return (
    <View style={{ gap: 12 }} testID="shipping-settings">
      <Card style={{ gap: 12 }}>
        <View style={[s.row, { gap: 8 }]}>
          <Icon name="truck" size={20} color={colors.primary} />
          <Text accessibilityRole="header" style={{ flex: 1, fontWeight: "700", fontSize: 17 }}>مناطق الشحن</Text>
        </View>
        <Text style={s.muted}>لكل منطقة شركتها وأجورها، ومواعيدها: بعد اليوم الأول تصير الشحنة «تم الوصول» و«جاهزة للاستلام» لتذكّر زبونها، وبعد اليوم الثاني «حان موعد استردادها». الافتراضي 7 و14 يوماً.</Text>
        {load.status === "loading" ? <ListLoading label="جارٍ جلب إعدادات الشحن" count={2} lines={2} amount={false} testID="shipping-settings-loading" />
          : load.status === "error" ? (
            <View testID="shipping-settings-error" style={{ gap: 8, alignItems: "flex-start" }}>
              <Text accessibilityRole="alert" style={{ color: colors.red }}>{load.error}</Text>
              {!readonly ? <StateButton outline label="إعادة المحاولة" onPress={async () => { setLoad((l) => ({ ...l, status: "loading" })); setAttempt((n) => n + 1); }} /> : null}
            </View>
          ) : areas.length === 0 ? (
            <Text style={[s.muted, { paddingVertical: 8 }]}>لا مناطق شحن مربوطة بحسابك بعد؛ تضيفها الإدارة.</Text>
          ) : (
            <>
              {areas.map((a) => {
                const v = valueOf(a);
                return <AreaRow key={a.area_id} area={a} pickup={v.p} ret={v.r} fees={fees}
                  onPickup={(x) => setEdit((e) => ({ ...e, [a.area_id]: { ...valueOf(a), p: x } }))} onReturn={(x) => setEdit((e) => ({ ...e, [a.area_id]: { ...valueOf(a), r: x } }))} />;
              })}
              <Collapsible open={!!areaError}><Text accessibilityRole="alert" style={{ color: colors.red }}>{areaError}</Text></Collapsible>
              {!daysPooled ? <StateButton testID="shipping-days-save" label={changed.length > 1 ? `حفظ ${changed.length} مناطق` : "حفظ المواعيد"} doneLabel="حُفظت" disabled={!changed.length || invalid || readonly} onPress={saveAreas} /> : null}
            </>
          )}
      </Card>

      <ShippingFees readonly={readonly} onLoaded={setFees} />

      <Card style={{ gap: 10 }} testID="pickup-template">
        <View style={[s.row, { gap: 8 }]}>
          <Icon name="wa" size={20} color={colors.primary} />
          <Text accessibilityRole="header" style={{ flex: 1, fontWeight: "700", fontSize: 17 }}>رسالة تذكير الاستلام</Text>
        </View>
        <Text style={s.muted}>تُفتح في واتساب لكل زبون حان وقت استلامه، ولا تُرسل وحدها أبداً.</Text>
        <TextInput accessibilityLabel="نص رسالة تذكير الاستلام" multiline value={text} maxLength={600} onChangeText={setText} onSelectionChange={(e) => setSel(e.nativeEvent.selection)}
          style={[s.input, { minHeight: 130, textAlignVertical: "top", lineHeight: 24, paddingTop: 10 }]} />
        <View style={[s.row, { gap: 6, flexWrap: "wrap" }]}>
          {placeholders.map(([p, label]) => (
            <Pressable key={p} accessibilityRole="button" accessibilityLabel={"إدراج " + label} onPress={() => setText((t) => t.slice(0, sel.start) + `{${label}}` + t.slice(sel.end))} style={[s.chip, { minHeight: 44, backgroundColor: colors.soft }]}>
              <Icon name="plus" size={14} color={colors.primary} />
              <Text style={{ fontSize: 13, fontWeight: "700", color: colors.primary }}>{label}</Text>
            </Pressable>
          ))}
        </View>
        <View style={{ gap: 4, padding: 10, borderRadius: 14, backgroundColor: colors.soft }}>
          <Text style={[s.muted, { fontSize: 12 }]}>معاينة (زبون: سارة، منذ 8 أيام)</Text>
          <Text testID="template-preview" style={{ fontSize: 14, lineHeight: 23 }}>{preview}</Text>
          {unknown.length ? <Text style={{ color: colors.red, fontSize: 12 }}>متغير غير معروف: {unknown.join(" ")}؛ استخدم الأزرار أعلاه.</Text> : null}
        </View>
        {!!tplError && <Text accessibilityRole="alert" style={{ color: colors.red }}>{tplError}</Text>}
        {!tplPooled ? (
          <View style={[s.row, { gap: 8 }]}>
            <View style={{ flex: 1 }}>
              <StateButton testID="template-save" label="حفظ الرسالة" doneLabel="حُفظت" disabled={!dirty || !text.trim() || unknown.length > 0} onPress={saveTemplate} />
            </View>
            <View style={{ flex: 1 }}><StateButton outline label="إلغاء التغييرات" disabled={!dirty} onPress={async () => setText(saved)} /></View>
          </View>
        ) : null}
        {tplPooled ? (
          // Brings the default text into the box; the screen's bar approves it.
          <StateButton outline testID="template-reset" label="استعادة الرسالة الافتراضية" disabled={text === fallback} onPress={async () => setText(fallback)} />
        ) : (
          <StateButton outline testID="template-reset" label="استعادة الرسالة الافتراضية" doneLabel="استُعيدت" disabled={isDefault && text === fallback} onPress={async () => {
            setTplError("");
            try { await onSave({ pickupReminderTemplate: "" }); setText(fallback); } catch (e) { setTplError(message(e)); throw e; }
          }} />
        )}
      </Card>
    </View>
  );
}
