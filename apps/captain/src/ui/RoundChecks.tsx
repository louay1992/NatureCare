// The goods that are with him against the record: a comparison for himself while he closes his round. It changes no balance.
import React, { useMemo, useState } from "react";
import { View } from "react-native";
import { Field, L, LeafButton, Row, Rows, SearchField, StateWord } from "@naturecare/ui";
import { MoneyWindow } from "./MoneyKit";
import type { Stock } from "../domain/types";
import { actualCount, stockReview, type Counts } from "../domain/round-review";
import { countAr, PRODUCTS } from "../domain/arabic";

export function RoundStock({ stock }: { stock: Stock[] }) {
  const [open, setOpen] = useState(false), [counts, setCounts] = useState<Counts>({}), [search, setSearch] = useState("");
  const [selected, select] = useState<string>(), [input, setInput] = useState(""), [limit, setLimit] = useState(10);
  const { rows, reviewed, stale, gaps } = useMemo(() => stockReview(stock, counts), [stock, counts]);
  const query = search.trim().toLowerCase();
  const filtered = useMemo(() => query ? rows.filter((r) => [r.products.name, r.category, r.barcode].join(" ").toLowerCase().includes(query))
    : [...stale, ...gaps, ...rows.filter((r) => !stale.includes(r) && !gaps.includes(r))], [rows, query, stale, gaps]);
  const line = rows.find((r) => r.product_id === selected), count = actualCount(input, true);
  const close = () => { setOpen(false); select(undefined); setSearch(""); setLimit(10); };
  const told = [`عددت ${reviewed.length} من ${rows.length}`, gaps.length && `والفروقات ${gaps.length}`, stale.length && `وتغيّر ${stale.length}`].filter(Boolean).join("، ");
  const detail = stale.length ? `تغيّر المسجّل، فأعد عدّ ${countAr(stale.length, PRODUCTS)}` : gaps.length ? `الفروقات ${gaps.length}` : reviewed.length ? `عددت ${reviewed.length} من ${rows.length}` : "عدّ ما معك وقارنه بالمسجّل، لنفسك وحدك";
  if (!rows.length) return null;
  const save = () => { if (count !== null && selected && line) { setCounts((all) => ({ ...all, [selected]: { count, expected: line.qty } })); select(undefined); } };
  return (
    <>
      <Row testID="round-stock" icon="boxes" title="البضاعة التي معك" note={detail} onPress={() => setOpen(true)} />
      {open && (
        <MoneyWindow testID="round-stock-window" title={line ? line.products.name : "طابق بضاعتك"} detail={line ? `المسجّل ${line.qty}` : "لهذه الجولة وحدها، ولا تغيّر المخزون"} onClose={close}
          footer={line ? <View style={{ gap: 8 }}><LeafButton testID="round-stock-save" label="احفظ العدد" icon="check" soft={count === null} onPress={save} /><LeafButton kind="text" label="رجوع إلى الأصناف" onPress={() => select(undefined)} /></View>
            : <LeafButton kind="second" label="حسناً" onPress={close} />}>
          {line ? (
            <View style={{ gap: 10 }}>
              <Field testID="round-stock-input" label="العدد الموجود معك" help="مع المحجوز لطلباتك" error={input !== "" && count === null ? "اكتب عدداً صحيحاً" : undefined} figures keyboardType="number-pad" inputMode="numeric" value={input} maxLength={12} autoFocus onChangeText={setInput} placeholder="0" onSubmitEditing={save} />
              {input !== "" && count !== null && <View accessibilityLiveRegion="polite"><StateWord icon={count === line.qty ? "check" : "swap"} tone={count === line.qty ? "good" : "warn"} label={count === line.qty ? "مطابق" : (count > line.qty ? "زيادة " : "نقص ") + Math.abs(count - line.qty)} /></View>}
            </View>
          ) : (
            <View style={{ gap: 10 }}>
              <SearchField label="ابحث عن صنف" value={search} onChange={(text) => { setSearch(text); setLimit(10); }} placeholder="اسم أو تصنيف أو باركود" />
              <L size={14} weight={600} accessibilityLiveRegion="polite">{told}</L>
              {!filtered.length && <L>لا يوجد صنف بهذا الاسم.</L>}
              <Rows>{filtered.slice(0, limit).map((r) => {
                const id = r.product_id!, checked = counts[id], gap = checked ? checked.count - r.qty : 0, old = !!checked && checked.expected !== r.qty;
                return (
                  <Row key={id} title={r.products.name} note={[r.category, r.barcode].filter(Boolean).join("، ") || undefined} end={!checked ? String(r.qty) : undefined} label={`${r.products.name}، المسجّل ${r.qty}`} onPress={() => { select(id); setInput(checked?.expected === r.qty ? String(checked.count) : ""); }}>
                    {!!checked && <StateWord icon={old ? "refresh" : gap ? "swap" : "check"} tone={old || gap ? "warn" : "good"} label={old ? "تغيّر المسجّل، أعد العدّ" : !gap ? "مطابق" : (gap > 0 ? "زيادة " : "نقص ") + Math.abs(gap)} />}
                  </Row>
                );
              })}</Rows>
              {filtered.length > limit && <LeafButton kind="second" label="اعرض المزيد" onPress={() => setLimit((x) => x + 10)} />}
            </View>
          )}
        </MoneyWindow>
      )}
    </>
  );
}
