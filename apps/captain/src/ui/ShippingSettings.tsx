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
    <View style={{ flex: 1, gap: 4 }}>
      <Text style={[s.muted, { fontSize: 12 }]} numberOfLines={2}>{label}</Text>
      <View style={[s.row, { gap: 4 }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={label + " أكثر"} onPress={() => bump(1)} style={[s.iconButton, { width: 44, height: 44 }]}><Icon name="plus" size={16} /></Pressable>
        <TextInput testID={testID} accessibilityLabel={label} keyboardType="number-pad" maxLength={3} value={value} onChangeText={onChange} selectTextOnFocus
          style={[s.input, { flex: 1, minHeight: 44, minWidth: 48, paddingVertical: 6, paddingHorizontal: 4, textAlign: "center", fontWeight: "700", fontVariant: ["tabular-nums"], borderColor: invalid ? colors.red : colors.field }]} />
        <Pressable accessibilityRole="button" accessibilityLabel={label + " أقل"} onPress={() => bump(-1)} style={[s.iconButton, { width: 44, height: 44 }]}><Icon name="minus" size={16} /></Pressable>
      </View>
    </View>
  );
}

function AreaRow({ area, pickup, ret, onPickup, onReturn }: { area: ShippingSettingsArea; pickup: string; ret: string; onPickup: (v: string) => void; onReturn: (v: string) => void }) {
  const { colors, s } = useTheme();
  const issue = daysIssue(parseDays(pickup), parseDays(ret));
  return (
    <View testID={"shipping-area-" + area.area_id} style={{ gap: 8, padding: 12, borderRadius: 16, borderWidth: 1, borderColor: issue ? colors.red : colors.border, backgroundColor: colors.bg }}>
      <View style={[s.row, { gap: 8 }]}>
        <Icon name="pin" size={16} color={colors.primary} />
        <Text style={{ flex: 1, fontWeight: "700" }} numberOfLines={1}>{area.name}{area.province ? <Text style={[s.muted, { fontWeight: "400" }]}> · {area.province}</Text> : null}</Text>
        {area.is_default ? <Text style={[s.muted, { fontSize: 12 }]}>الافتراضي</Text> : null}
      </View>
      <View style={[s.row, { gap: 12, alignItems: "flex-start" }]}>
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

  return (
    <View style={{ gap: 12 }} testID="shipping-settings">
      <Card style={{ gap: 12 }}>
        <View style={[s.row, { gap: 8 }]}>
          <Icon name="truck" size={20} color={colors.primary} />
          <Text accessibilityRole="header" style={{ flex: 1, fontWeight: "700", fontSize: 17 }}>مواعيد الشحن لكل منطقة</Text>
        </View>
        <Text style={s.muted}>بعد اليوم الأول تظهر الشحنة في «جاهزة للاستلام» لتذكّر زبونها، وبعد اليوم الثاني في «حان موعد استردادها» لتتابع الشركة. الافتراضي 7 و14 يوماً.</Text>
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
                return <AreaRow key={a.area_id} area={a} pickup={v.p} ret={v.r}
                  onPickup={(x) => setEdit((e) => ({ ...e, [a.area_id]: { ...valueOf(a), p: x } }))} onReturn={(x) => setEdit((e) => ({ ...e, [a.area_id]: { ...valueOf(a), r: x } }))} />;
              })}
              <Collapsible open={!!areaError}><Text accessibilityRole="alert" style={{ color: colors.red }}>{areaError}</Text></Collapsible>
              <StateButton testID="shipping-days-save" label={changed.length > 1 ? `حفظ ${changed.length} مناطق` : "حفظ المواعيد"} doneLabel="حُفظت" disabled={!changed.length || invalid || readonly} onPress={saveAreas} />
            </>
          )}
      </Card>

      <ShippingFees readonly={readonly} />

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
        <View style={[s.row, { gap: 8 }]}>
          <View style={{ flex: 1 }}>
            <StateButton testID="template-save" label="حفظ الرسالة" doneLabel="حُفظت" disabled={!dirty || !text.trim() || unknown.length > 0} onPress={async () => {
              setTplError("");
              try { const stored = templateForStorage(text.trim()); await onSave({ pickupReminderTemplate: stored === defaultPickupReminderTemplate ? "" : stored }); } catch (e) { setTplError(message(e)); throw e; }
            }} />
          </View>
          <View style={{ flex: 1 }}><StateButton outline label="إلغاء التغييرات" disabled={!dirty} onPress={async () => setText(saved)} /></View>
        </View>
        <StateButton outline testID="template-reset" label="استعادة الرسالة الافتراضية" doneLabel="استُعيدت" disabled={isDefault && text === fallback} onPress={async () => {
          setTplError("");
          try { await onSave({ pickupReminderTemplate: "" }); setText(fallback); } catch (e) { setTplError(message(e)); throw e; }
        }} />
      </Card>
    </View>
  );
}
