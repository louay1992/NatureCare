// The goods that are with him against the record: a comparison for himself while he closes his round. It changes no balance.
import React, { useMemo, useState } from "react";
import { Modal, Pressable, TextInput, View } from "react-native";
import type { Stock } from "../domain/types";
import { actualCount, stockReview, type Counts } from "../domain/round-review";
import { Button, Icon, Sheet, Text, useTheme } from "./primitives";
import { RoundRow } from "./RoundParts";

export function RoundStock({ stock, first }: { stock: Stock[]; first?: boolean }) {
  const { colors, s } = useTheme();
  const [open, setOpen] = useState(false), [counts, setCounts] = useState<Counts>({}), [search, setSearch] = useState("");
  const [selected, select] = useState<string>(), [input, setInput] = useState(""), [limit, setLimit] = useState(10);
  const { rows, reviewed, stale, gaps } = useMemo(() => stockReview(stock, counts), [stock, counts]);
  const query = search.trim().toLowerCase();
  const filtered = useMemo(() => query ? rows.filter((r) => [r.products.name, r.category, r.barcode].join(" ").toLowerCase().includes(query))
    : [...stale, ...gaps, ...rows.filter((r) => !stale.includes(r) && !gaps.includes(r))], [rows, query, stale, gaps]);
  const line = rows.find((r) => r.product_id === selected), count = actualCount(input, true);
  const close = () => { setOpen(false); select(undefined); setSearch(""); setLimit(10); };
  const detail = stale.length ? `تغيّر المسجّل، فأعد عدّ ${stale.length} منها` : gaps.length ? `الفروقات ${gaps.length}` : reviewed.length ? `عددت ${reviewed.length} من ${rows.length}` : "عدّ ما معك وقارنه بالمسجّل، لنفسك وحدك";
  if (!rows.length) return null;
  return (
    <>
      <RoundRow first={first} testID="round-stock" icon="boxes" label="البضاعة التي معك" detail={detail} onPress={() => setOpen(true)} />
      {open && (
        <Modal visible transparent onRequestClose={close}>
          <Sheet edge title="مطابقة البضاعة" onClose={close}>
            <Text style={s.muted}>عدّ الموجود فعلاً مع المحجوز. المقارنة لهذه الجولة وحدها، ولا تغيّر المخزون.</Text>
            {line && selected ? (
              <>
                <Text style={{ fontWeight: "700" }}>{line.products.name}، المسجّل {line.qty}</Text>
                <TextInput testID="round-stock-input" accessibilityLabel="العدد الموجود معك" keyboardType="number-pad" inputMode="numeric" value={input} maxLength={12} autoFocus
                  onChangeText={setInput} placeholder="العدد الموجود معك" placeholderTextColor={colors.muted} style={[s.input, { minHeight: 52, fontSize: 18, textAlign: "center" }]} />
                {input !== "" && <Text accessibilityLiveRegion="polite" style={{ fontWeight: "700", color: count === null ? colors.red : count === line.qty ? colors.green : colors.warning }}>
                  {count === null ? "اكتب عدداً صحيحاً" : count === line.qty ? "مطابق" : (count > line.qty ? "زيادة " : "نقص ") + Math.abs(count - line.qty)}
                </Text>}
                <Button testID="round-stock-save" label="احفظ العدد" icon="check" disabled={count === null} onPress={() => { if (count !== null) { setCounts((c) => ({ ...c, [selected]: { count, expected: line.qty } })); select(undefined); } }} />
                <Button outline label="رجوع إلى الأصناف" onPress={() => select(undefined)} />
              </>
            ) : (
              <>
                <Text accessibilityLiveRegion="polite" style={{ fontWeight: "700" }}>عددت {reviewed.length} من {rows.length}{gaps.length ? `، والفروقات ${gaps.length}` : ""}{stale.length ? `، وتغيّر ${stale.length}` : ""}</Text>
                <TextInput accessibilityLabel="ابحث عن صنف" value={search} onChangeText={(t) => { setSearch(t); setLimit(10); }}
                  placeholder="اسم أو تصنيف أو باركود" placeholderTextColor={colors.muted} style={s.input} />
                {!filtered.length && <Text style={s.muted}>لا توجد أصناف مطابقة.</Text>}
                <View>
                  {filtered.slice(0, limit).map((r) => {
                    const id = r.product_id!, checked = counts[id], gap = checked ? checked.count - r.qty : 0;
                    return (
                      <Pressable key={id} accessibilityRole="button" onPress={() => { select(id); setInput(checked?.expected === r.qty ? String(checked.count) : ""); }}
                        style={({ pressed }) => [s.row, { gap: 8, minHeight: 56, borderBottomWidth: 1, borderColor: colors.border, opacity: pressed ? 0.65 : 1 }]}>
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontWeight: "700" }}>{r.products.name}</Text>
                          <Text style={[s.muted, { fontSize: 13 }]}>{[r.category, r.barcode].filter(Boolean).join(" · ")}</Text>
                        </View>
                        <Text style={{ fontWeight: checked ? "700" : "400", color: checked && checked.expected === r.qty && !gap ? colors.green : gap || (checked && checked.expected !== r.qty) ? colors.warning : colors.primary }}>
                          {!checked ? "المسجّل " + r.qty : checked.expected !== r.qty ? "تغيّر، أعد العدّ" : !gap ? "مطابق" : (gap > 0 ? "زيادة " : "نقص ") + Math.abs(gap)}
                        </Text>
                        <Icon name="leftArrow" size={14} color={colors.muted} />
                      </Pressable>
                    );
                  })}
                </View>
                {filtered.length > limit && <Button outline label="عرض المزيد" onPress={() => setLimit((x) => x + 10)} />}
              </>
            )}
          </Sheet>
        </Modal>
      )}
    </>
  );
}
