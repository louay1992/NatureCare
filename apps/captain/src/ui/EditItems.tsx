// Edit an order's products: quantities and removals keep their saved prices; an added product on a marketer order
// takes her price and saved profit, or waits for her approval. The server re-checks prices, stock and status.
// Since 2 December 2026 (owner) the changes collect in the shared «N تغييرات · تجاهل · مراجعة» bar: «مراجعة» lists
// each product before ← after with its own undo, then the reason and «حفظ التعديل». Closing with changes asks first.
import React, { useEffect, useMemo, useState } from "react";
import { ChangeRow, ChangesBar, changesCount } from "@naturecare/ui";
import { Image, Pressable, TextInput, View } from "react-native";
import { Button, Icon, Text, useTheme } from "./primitives";
import { api } from "../services/api";
import { money, ascii } from "../domain/model";
import { addedUnitPrice, editChangeList, editLines, editProblem, editSummary, undoEditLine, type EditLine } from "../domain/operations";
import type { CatalogProduct, Order } from "../domain/types";
import { ListLoading } from "./Loading";

export function EditItemsForm({
  order,
  currency,
  readonly,
  onSave,
  onHold,
  onLeave,
}: {
  order: Order;
  currency: string;
  readonly: boolean;
  onSave: (items: { product_id: string; qty: number }[], note: string) => Promise<void>;
  /** Registers the question asked before the sheet closes with changes not saved (true keeps it open). */
  onHold?: (hold: (() => boolean) | null) => void;
  /** Closes the sheet without saving. */
  onLeave?: () => void;
}) {
  const { colors, s } = useTheme();
  const [draft, setDraft] = useState<EditLine[]>(() => editLines(order)),
    [catalog, setCatalog] = useState<CatalogProduct[] | null>(null),
    [picking, setPicking] = useState(false),
    [query, setQuery] = useState(""),
    [error, setError] = useState(""),
    [note, setNote] = useState(""),
    [saving, setSaving] = useState(false),
    [step, setStep] = useState<"edit" | "review">("edit"),
    [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (!picking || catalog || readonly) return;
    let live = true;
    api
      .catalog(order.id)
      .then((v) => live && setCatalog(v))
      .catch((e) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [picking, catalog, order.id, readonly]);
  const summary = useMemo(() => editSummary(order, draft), [order, draft]);
  const changes = useMemo(() => editChangeList(order, draft), [order, draft]);
  useEffect(() => {
    onHold?.(changes.length ? () => { setLeaving(true); return true; } : null);
    return () => onHold?.(null);
  }, [changes.length, onHold]);
  const discard = () => { setDraft(editLines(order)); setStep("edit"); setLeaving(false); };
  const undo = (key: string) => {
    const next = undoEditLine(order, draft, key);
    setDraft(next);
    if (!editChangeList(order, next).length) setStep("edit");
  };
  const problem = editProblem(draft);
  const set = (id: string, qty: number) => {
    setLeaving(false);
    setDraft((d) => (qty <= 0 ? d.filter((l) => l.product_id !== id) : d.map((l) => (l.product_id === id ? { ...l, qty } : l))));
  };
  const add = (p: CatalogProduct) => {
    setDraft((d) =>
      d.some((l) => l.product_id === p.id)
        ? d.map((l) => (l.product_id === p.id ? { ...l, qty: l.qty + 1 } : l))
        : [...d, { product_id: p.id, name: p.name, qty: 1, unit_price: addedUnitPrice(order, p), existing: false }],
    );
    setPicking(false);
    setQuery("");
  };
  const shown = (catalog || []).filter((p) => {
    const q = ascii(query.trim()).toLowerCase();
    return !q || p.name.toLowerCase().includes(q) || (p.code || "").includes(q);
  });
  return (
    <View style={{ gap: 12 }}>
      {step === "edit" && <>
      {draft.map((l) => (
        <View key={l.product_id} style={[s.card, { padding: 12, gap: 8 }]} testID={"edit-line-" + l.product_id}>
          <View style={s.row}>
            <Text style={{ fontWeight: "700", flex: 1 }}>{l.name}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={"إزالة " + l.name}
              onPress={() => set(l.product_id, 0)}
              style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}
            >
              <Icon name="x" size={20} color={colors.red} />
            </Pressable>
          </View>
          <View style={s.row}>
            <Stepper value={l.qty} onChange={(q) => set(l.product_id, q)} label={l.name} />
            <Text style={[s.muted, { flex: 1 }]}>
              {l.unit_price == null ? "بانتظار تسعير المسوّقة" : money(l.unit_price, currency) + " للقطعة"}
            </Text>
          </View>
        </View>
      ))}
      {picking ? (
        <View style={{ gap: 8 }}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            autoFocus
            placeholder="ابحث عن منتج"
            placeholderTextColor={colors.muted}
            accessibilityLabel="ابحث عن منتج لإضافته"
            style={s.input}
          />
          {error ? (
            <Text style={{ color: colors.red }}>{error}</Text>
          ) : catalog === null ? (
            <ListLoading label="جارٍ تحميل المنتجات" count={3} lines={1} />
          ) : (
            shown.slice(0, 40).map((p) => {
              const price = addedUnitPrice(order, p);
              return (
                <Pressable
                  key={p.id}
                  accessibilityRole="button"
                  accessibilityLabel={"إضافة " + p.name}
                  testID={"add-" + p.id}
                  onPress={() => add(p)}
                  style={[s.row, { paddingVertical: 10, borderBottomWidth: 1, borderColor: colors.border }]}
                >
                  {p.image ? (
                    <Image source={{ uri: p.image }} style={{ width: 40, height: 40, borderRadius: 10 }} />
                  ) : (
                    <View style={{ width: 40, height: 40, borderRadius: 10, backgroundColor: colors.soft }} />
                  )}
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: "700" }}>{p.name}</Text>
                    <Text style={s.muted}>
                      {price == null ? "يحتاج موافقة المسوّقة على ربحها" : money(price, currency)} · المتاح {p.available}
                    </Text>
                  </View>
                  <Icon name="plus" size={20} />
                </Pressable>
              );
            })
          )}
          <Button label="إغلاق البحث" outline onPress={() => setPicking(false)} />
        </View>
      ) : (
        <Button label="إضافة منتج" icon="plus" outline disabled={readonly} onPress={() => setPicking(true)} testID="edit-add" />
      )}
      </>}
      <View style={[s.notice, { gap: 4 }]}>
        <Text style={{ fontWeight: "700" }}>الإجمالي بعد التعديل {money(summary.total, currency)}</Text>
        {summary.pending > 0 && (
          <Text style={s.muted}>
            {summary.pending === 1 ? "منتج واحد ينتظر" : summary.pending + " منتجات تنتظر"} موافقة المسوّقة على ربحها، ولن
            يُضاف للإجمالي قبل موافقتها.
          </Text>
        )}
      </View>
      {!!problem && <Text style={{ color: colors.red }}>{problem}</Text>}
      {leaving && changes.length ? (
        <View testID="edit-leave" style={{ gap: 8 }}>
          <Text style={s.muted} accessibilityLiveRegion="polite">{`لم يُحفظ تعديلك بعد (${changesCount(changes.length)}). مراجعته وحفظه قبل الخروج؟`}</Text>
          <Button label="مراجعة التعديل" onPress={() => { setLeaving(false); setStep("review"); }} />
          <Button label="الخروج دون حفظ" outline onPress={() => onLeave?.()} />
          <Pressable accessibilityRole="button" accessibilityLabel="متابعة التعديل" onPress={() => setLeaving(false)}
            style={({ pressed }) => ({ alignSelf: "center", minHeight: 44, justifyContent: "center", paddingHorizontal: 12, opacity: pressed ? 0.6 : 1 })}>
            <Text style={{ color: colors.primary, fontWeight: "700", textDecorationLine: "underline" }}>متابعة التعديل</Text>
          </Pressable>
        </View>
      ) : step === "edit" ? (
        <ChangesBar count={changes.length} disabled={readonly} onDiscard={discard} onReview={() => setStep("review")}
          idle={<Text style={[s.muted, { textAlign: "center" }]}>غيّر الكميات أو أضف منتجاً، ثم راجع التعديل قبل حفظه.</Text>} />
      ) : (
        <View testID="edit-review" style={{ gap: 10 }}>
          <Text style={{ fontWeight: "700", fontSize: 16 }} accessibilityRole="header">مراجعة التعديل</Text>
          {changes.map((change, index) => <ChangeRow key={change.key} change={change} index={index} onUndo={undo} disabled={saving} />)}
          <TextInput
            value={note}
            onChangeText={setNote}
            maxLength={500}
            placeholder="سبب التعديل (اختياري)"
            placeholderTextColor={colors.muted}
            accessibilityLabel="سبب التعديل"
            style={s.input}
          />
          <Button
            label="حفظ التعديل"
            icon="check"
            testID="edit-save"
            disabled={readonly || saving || !!problem || !changes.length}
            onPress={() => {
              setSaving(true);
              void onSave(
                draft.map((l) => ({ product_id: l.product_id, qty: l.qty })),
                note,
              ).finally(() => setSaving(false));
            }}
          />
          <Button label="رجوع للتعديل" outline disabled={saving} onPress={() => setStep("edit")} />
        </View>
      )}
    </View>
  );
}

export function Stepper({ value, onChange, label }: { value: number; onChange: (v: number) => void; label: string }) {
  const { colors, s } = useTheme();
  const box = { minWidth: 44, minHeight: 44, borderRadius: 22, alignItems: "center" as const, justifyContent: "center" as const, backgroundColor: colors.soft };
  return (
    <View style={[s.row, { gap: 6 }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={"زيادة " + label} onPress={() => onChange(value + 1)} style={box}>
        <Icon name="plus" size={18} />
      </Pressable>
      <Text style={{ fontWeight: "700", minWidth: 28, textAlign: "center", fontVariant: ["tabular-nums"] }} accessibilityLabel={`الكمية ${value}`}>
        {value}
      </Text>
      <Pressable accessibilityRole="button" accessibilityLabel={"إنقاص " + label} onPress={() => onChange(value - 1)} style={box}>
        <Icon name="minus" size={18} />
      </Pressable>
    </View>
  );
}
