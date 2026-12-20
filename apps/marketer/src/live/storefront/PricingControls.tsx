import React, { useMemo, useState } from "react";
import { View } from "react-native";
import { Button, Field, Txt } from "../../design/kit";
import { formatMoney } from "../../design/format";
import type { Product } from "../model";
import { rtlRow, Sheet } from "./controls";
import { fold } from "./catalogue";
export const methods = { percent: "شرائح مئوية", amount: "شرائح مبلغ ثابت" };
export const wrap = [rtlRow, { gap: 6, flexWrap: "wrap" as const }];

export function ComparePicker({
  items,
  choose,
  close,
}: {
  items: Product[];
  choose: (id: string) => void;
  close: () => void;
}) {
  const [query, find] = useState("");
  const [page, move] = useState(0);
  const results = useMemo(() => {
    const q = fold(query);
    return q ? items.filter((p) => fold(p.name).includes(q)) : items;
  }, [items, query]);
  return (
    <Sheet title="منتج المقارنة" onClose={close}>
      <Txt kind="small">قارني ربح قطعة واحدة. لن يتغيّر تحديدكِ.</Txt>
      <Field
        label="بحث في منتجات المقارنة"
        value={query}
        onChangeText={(s) => {
          find(s);
          move(0);
        }}
      />
      {results.slice(page * 8, page * 8 + 8).map((p) => (
        <Button
          variant="secondary"
          key={p.id}
          title={p.name + " · " + formatMoney(p.price)}
          onPress={() => choose(p.id)}
        />
      ))}
      {!results.length && <Txt>لا توجد نتائج</Txt>}
      {results.length > 8 && (
        <View style={wrap}>
          <Button title="السابق" variant="ghost" disabled={!page} onPress={() => move(page - 1)} />
          <Button
            title="التالي"
            variant="ghost"
            disabled={page * 8 + 8 >= results.length}
            onPress={() => move(page + 1)}
          />
        </View>
      )}
    </Sheet>
  );
}
