// «استبدال المستلم»: give a parcel nobody collected to a new, confirmed order for the same items instead of returning it.
// Journey (inside a Sheet): the server's candidates for this order (role "source": this order holds the parcel, pick the new
// order that takes it; role "target": this order is the new one, pick the parcel at the company) -> a strong confirmation
// that says in plain Arabic what happens and that it cannot be undone -> saving -> success with what to do at the company
// -> close. Loading, nothing-to-offer, error, saving failure and success have their own designed states.
import React, { useCallback, useEffect, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { DirectionalSwap } from "./ShippingSwitcher";
import { StateButton } from "./StateButton";
import { ListLoading } from "./Loading";
import { NatureLogoLoader, ShippingGlyph } from "./ShippingMotion";
import { Button, Icon, Text, toneColors, useTheme } from "./primitives";
import { api } from "../services/api";
import { shippingStages } from "../domain/shipping";
import { money } from "../domain/model";
import type { ReassignCandidates, ReassignSourceRow, ReassignTargetRow } from "../domain/shipping-stock";
import type { Order } from "../domain/types";

const message = (e: unknown) => (e instanceof Error && e.message ? e.message : "تعذّر الاتصال بالخادم");
type Row = (ReassignTargetRow | ReassignSourceRow) & { kind: "target" | "source" };

function Chip({ text, tone }: { text: string; tone: "success" | "info" | "warning" | "neutral" }) {
  const { colors } = useTheme();
  const t = toneColors(colors, tone);
  return <View style={{ borderRadius: 10, paddingHorizontal: 8, backgroundColor: t.fill }}><Text style={{ fontSize: 12, lineHeight: 22, fontWeight: "700", color: t.ink }}>{text}</Text></View>;
}

function Candidate({ row, currency, onPick }: { row: Row; currency: string; onPick: () => void }) {
  const { colors, s } = useTheme();
  const parcel = row.kind === "source" ? (row as ReassignSourceRow) : null;
  return (
    <Pressable
      testID={"reassign-row-" + row.id}
      accessibilityRole="button"
      accessibilityLabel={`${parcel ? "شحنة" : "طلب"} ${row.order_no}، ${row.customer_name}${row.area ? "، " + row.area : ""}${row.same_area ? "، في المنطقة نفسها" : ""}، ${money(row.total, currency)}`}
      onPress={onPick}
      style={({ pressed }) => [{ gap: 6, padding: 12, minHeight: 64, borderRadius: 16, backgroundColor: pressed ? colors.soft : colors.card, borderWidth: row.same_area ? 2 : 1, borderColor: row.same_area ? colors.green : colors.border }]}
    >
      <View style={[s.row, { gap: 8 }]}>
        <Text numberOfLines={1} style={{ flex: 1, fontWeight: "700", fontSize: 16 }}>{row.customer_name}</Text>
        <Text style={{ fontWeight: "700", fontVariant: ["tabular-nums"] }}>{money(row.total, currency)}</Text>
      </View>
      <View style={[s.row, { gap: 6, flexWrap: "wrap" }]}>
        <Text style={[s.muted, { fontSize: 12 }]}>#{row.order_no}</Text>
        {row.area ? <Chip text={row.area} tone={row.same_area ? "success" : "neutral"} /> : null}
        {row.same_area ? <Chip text="نفس المنطقة" tone="success" /> : null}
        {parcel ? <Chip text={shippingStages[parcel.stage]?.label ?? parcel.stage} tone={shippingStages[parcel.stage]?.tone === "warning" ? "warning" : "info"} /> : null}
        {parcel ? <Text style={[s.muted, { fontSize: 12 }]}>{parcel.days <= 0 ? "وصلت للشركة اليوم" : `عند الشركة منذ ${parcel.days} يوماً`}{parcel.waybill_no ? " · بوليصة " + parcel.waybill_no : ""}</Text> : null}
      </View>
    </Pressable>
  );
}

export function ShippingReassign({ order, currency, onConfirm, onClose }: {
  order: Order;
  currency: string;
  /** Does the reassign (source = the order whose parcel moves, target = the new confirmed order). Throws the server's message. */
  onConfirm: (source: string, target: string, note: string) => Promise<unknown>;
  onClose: () => void;
}) {
  const { colors, s } = useTheme();
  const [load, setLoad] = useState<{ status: "loading" | "ready" | "error"; data: ReassignCandidates | null; error: string }>({ status: "loading", data: null, error: "" });
  const [picked, setPicked] = useState<Row | null>(null);
  const [ack, setAck] = useState(false);
  const [note, setNote] = useState("");
  const [saveError, setSaveError] = useState("");
  const [done, setDone] = useState(false);

  const fetchRows = useCallback(async () => {
    setLoad((l) => ({ ...l, status: "loading", error: "" }));
    try { setLoad({ status: "ready", data: await api.shippingReassignCandidates(order.id), error: "" }); }
    catch (e) { setLoad({ status: "error", data: null, error: message(e) }); }
  }, [order.id]);
  useEffect(() => { queueMicrotask(() => void fetchRows()); }, [fetchRows]);

  const role = load.data?.role ?? "none";
  const rows: Row[] = !load.data ? [] : load.data.role === "source"
    ? load.data.rows.map((r) => ({ ...r, kind: "target" as const })) : load.data.role === "target" ? load.data.rows.map((r) => ({ ...r, kind: "source" as const })) : [];
  const step = done ? 2 : picked ? 1 : 0;
  // The two orders as the server wants them: source = the one whose parcel moves.
  const source = picked ? (role === "source" ? order.id : picked.id) : "";
  const target = picked ? (role === "source" ? picked.id : order.id) : "";
  const sourceNo = role === "source" ? order.order_no : picked?.order_no;
  const targetNo = role === "source" ? picked?.order_no : order.order_no;

  const confirm = async () => {
    setSaveError("");
    try { await onConfirm(source, target, note); setDone(true); }
    catch (e) { setSaveError(message(e)); throw e; }
  };

  return (
    <View style={{ gap: 12 }} testID="shipping-reassign">
      <DirectionalSwap index={step}>
        {step === 2 && picked ? (
          <View testID="reassign-success" style={{ alignItems: "center", gap: 12, paddingVertical: 10 }}>
            <NatureLogoLoader variant="done" size={72} label="تم تحويل الشحنة" />
            <Text accessibilityLiveRegion="polite" style={{ fontWeight: "700", fontSize: 18, textAlign: "center" }}>تم تحويل الشحنة إلى الطلب #{targetNo}</Text>
            <View style={{ alignSelf: "stretch", gap: 8, padding: 14, borderRadius: 16, backgroundColor: colors.warningFill }}>
              <Text style={{ fontWeight: "700", color: colors.warning }}>بقي عليك خطوتان عند الشركة</Text>
              <Text style={{ lineHeight: 25 }}>١. حدّث اسم المستلم على البوليصة ليصير اسم الزبون الجديد ({role === "source" ? picked.customer_name : order.customer_name}).</Text>
              <Text style={{ lineHeight: 25 }}>٢. صوّر الإشعار المعدّل وارفعه من صفحة الطلب #{targetNo}.</Text>
            </View>
            <Text style={[s.muted, { textAlign: "center" }]}>الطلب #{sourceNo} أُلغي كـ«حُوّلت لطلب آخر» دون إرجاع ولا خسارة.</Text>
            <View style={{ alignSelf: "stretch" }}><Button testID="reassign-close" label="تم" onPress={onClose} /></View>
          </View>
        ) : step === 1 && picked ? (
          <View testID="reassign-confirm" style={{ gap: 12 }}>
            <View style={[s.row, { gap: 10, padding: 12, borderRadius: 16, backgroundColor: colors.soft }]}>
              <ShippingGlyph name="return" size={26} color={colors.primary} />
              <Text style={{ flex: 1, fontWeight: "700", lineHeight: 25 }}>الشحنة من الطلب #{sourceNo} تذهب إلى الطلب #{targetNo} ({role === "source" ? picked.customer_name : order.customer_name})</Text>
            </View>
            <View style={{ gap: 6 }}>
              <Text style={{ fontWeight: "700" }}>ماذا سيحدث</Text>
              {[
                `الطلب القديم #${sourceNo} يُلغى كـ«حُوّلت لطلب آخر»، بلا إرجاع ولا خسارة.`,
                "الشحنة تبقى ببوليصتها ومرحلتها عند الشركة، وتنتقل إلى الطلب الجديد.",
                "عليك بعدها تحديث اسم المستلم عند الشركة وتصوير الإشعار المعدّل.",
              ].map((t, i) => (
                <View key={i} style={[s.row, { gap: 8, alignItems: "flex-start" }]}>
                  <Icon name="check" size={16} color={colors.green} />
                  <Text style={{ flex: 1, lineHeight: 24 }}>{t}</Text>
                </View>
              ))}
            </View>
            <View accessibilityRole="alert" style={{ gap: 4, padding: 12, borderRadius: 14, backgroundColor: colors.dangerFill }}>
              <Text style={{ fontWeight: "700", color: colors.red }}>لا يمكن التراجع عن هذا من التطبيق</Text>
              <Text style={{ color: colors.red, lineHeight: 23, fontSize: 14 }}>تأكد أن الزبون الجديد أكّد معلوماته ومبلغه، وأن الزبون الأول لن يحضر لاستلام الشحنة.</Text>
            </View>
            <TextInput accessibilityLabel="ملاحظة اختيارية" placeholder="ملاحظة (اختيارية)" placeholderTextColor={colors.muted} value={note} onChangeText={setNote} maxLength={300}
              style={[s.input, { minHeight: 52 }]} />
            <Pressable testID="reassign-ack" accessibilityRole="checkbox" accessibilityState={{ checked: ack }} accessibilityLabel="فهمت أن التحويل لا رجعة فيه" onPress={() => setAck((v) => !v)}
              style={[s.row, { gap: 10, minHeight: 52, paddingHorizontal: 12, borderRadius: 14, borderWidth: ack ? 2 : 1, borderColor: ack ? colors.red : colors.border, backgroundColor: colors.card }]}>
              <Icon name={ack ? "checkc" : "xc"} size={22} color={ack ? colors.red : colors.muted} />
              <Text style={{ flex: 1, fontWeight: "700" }}>فهمت أن التحويل لا رجعة فيه</Text>
            </Pressable>
            {saveError ? <Text testID="reassign-error" accessibilityRole="alert" style={{ color: colors.red, lineHeight: 23 }}>{saveError}</Text> : null}
            <StateButton testID="reassign-do" danger label="حوّل الشحنة إلى هذا الطلب" savingLabel="جارٍ التحويل…" doneLabel="تم التحويل" disabled={!ack} onPress={confirm} />
            <Button label="رجوع إلى القائمة" outline onPress={() => { setPicked(null); setAck(false); setSaveError(""); }} />
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            <Text style={s.muted}>
              {role === "source"
                ? `شحنة الطلب #${order.order_no} لم يستلمها أحد. اختر الطلب الجديد المؤكّد مع زبونه (المنتجات والكميات نفسها) ليأخذها بدل إرجاعها.`
                : role === "target"
                  ? `الطلب #${order.order_no} مؤكّد مع زبونه. اختر شحنة عند الشركة (المنتجات والكميات نفسها) لم يستلمها أحد لتُعطى له.`
                  : ""}
            </Text>
            {load.status === "loading" ? (
              <View style={{ gap: 10 }}>
                <View style={[s.row, { gap: 8 }]}><NatureLogoLoader variant="fetch" size={22} label="جارٍ البحث عن شحنة مطابقة" /><Text style={s.muted}>جارٍ البحث عن مطابق…</Text></View>
                <ListLoading label="جارٍ البحث عن شحنة مطابقة" count={2} lines={2} testID="reassign-loading" />
              </View>
            ) : load.status === "error" ? (
              <View testID="reassign-load-error" style={{ gap: 10, alignItems: "center", paddingVertical: 14 }}>
                <Icon name="refresh" size={30} color={colors.red} />
                <Text accessibilityRole="alert" style={{ fontWeight: "700" }}>تعذّر جلب الشحنات المطابقة</Text>
                <Text style={[s.muted, { textAlign: "center" }]}>{load.error}</Text>
                <Button label="إعادة المحاولة" icon="refresh" onPress={() => void fetchRows()} />
              </View>
            ) : rows.length === 0 ? (
              <View testID="reassign-none" style={{ gap: 8, alignItems: "center", paddingVertical: 18 }}>
                <ShippingGlyph name="parcel" size={36} color={colors.muted} />
                <Text style={{ fontWeight: "700" }}>لا شحنة مطابقة الآن</Text>
                <Text style={[s.muted, { textAlign: "center" }]}>
                  يشترط التحويل المنتجات والكميات نفسها، وشركة الشحن والمحافظة ومسؤول الشحن نفسه، وطلباً جديداً أكّد زبونه معلوماته ومبلغه.
                </Text>
                <Button label="إغلاق" outline onPress={onClose} />
              </View>
            ) : (
              <View style={{ gap: 8 }}>
                <Text accessibilityRole="header" style={{ fontWeight: "700" }}>{role === "source" ? "الطلبات الجديدة المطابقة" : "الشحنات المطابقة عند الشركة"} ({rows.length})</Text>
                {rows.map((r) => <Candidate key={r.id} row={r} currency={currency} onPick={() => { setPicked(r); setAck(false); setSaveError(""); }} />)}
              </View>
            )}
          </View>
        )}
      </DirectionalSwap>
    </View>
  );
}
