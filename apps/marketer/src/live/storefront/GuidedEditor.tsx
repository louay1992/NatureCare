import React, { useMemo, useState } from "react";
import { View } from "react-native";
import { Button, Card, Field, Txt } from "../../design/kit";
import { formatMoney as money } from "../../design/format";
import type { Product } from "../model";
import { analyse, drop, quote, split, validate, type Draft, type Params, type Snapshot } from "./guidedPricing";
import { Hint, between, row, bold } from "./GuideKit";

export function Editor({
  draft,
  edit,
  items,
  d,
  a,
  save,
}: {
  draft: Draft;
  edit: (d: Draft) => void;
  items: Product[];
  d: Snapshot;
  a: Params;
  save: () => void;
}) {
  const [show, select] = useState(-1),
    [page, move] = useState(0);
  const { plan, error, errors, bad } = useMemo(() => validate(draft), [draft]);
  const choice = { method: a.choice.method, plan };
  const stats = useMemo(
    () => (error ? undefined : analyse(items, d, { ...a, choice: { method: a.choice.method, plan }, op: "plan" })),
    [items, d, a, plan, error],
  );
  const inv = stats?.inversion,
    pct = choice.method === "percent";
  function field(k: "limits" | "values", i: number) {
    return (
      <Field
        testID={k + "-" + i}
        label={k === "limits" ? "حتى سعر الشركة (شامل)" : pct ? "نسبة الربح" : "ربح القطعة"}
        keyboardType="decimal-pad"
        suffix={k === "limits" || !pct ? "ل.س" : "٪"}
        value={draft[k][i]}
        error={k === "limits" ? errors[i] : bad[i]}
        onChangeText={(v) => {
          move(0);
          edit({ ...draft, [k]: draft[k].map((x, j) => (i === j ? v : x)) });
        }}
      />
    );
  }
  return (
    <>
      <Txt kind="heading">خصّصي شرائحكِ</Txt>
      <Txt kind="small">
        الخطة اسم لمجموعة شرائح. كل شريحة بتحدّد ربحكِ ضمن مجال من أسعار الشركة. تعديلكِ ما بيغيّر خطة الإدارة.
      </Txt>
      <Field
        label="اسم الخطة"
        testID="plan-name"
        maxLength={40}
        value={draft.name}
        onChangeText={(name) => edit({ ...draft, name })}
        error={!draft.name.trim() ? "اكتبي اسماً للخطة" : undefined}
      />
      {inv && (
        <Hint>
          انتبهي للفرق! {inv.high.name} أغلى عند الشركة بس رح ينباع بـ {money(inv.after)}، أقل من {inv.low.name} بسعر{" "}
          {money(inv.before)}. راجعي حدود الشرائح.
        </Hint>
      )}
      {draft.values.map((_, i) => {
        const t = stats?.tiers[i],
          list = t?.items ?? [],
          p = list[0],
          q = p && quote(p, choice, a.step);
        return (
          <Card key={i}>
            <View style={between}>
              <Txt style={bold}>
                شريحة {i + 1} · {i ? "فوق " + draft.limits[i - 1] : "من البداية"}
                {i === draft.limits.length ? " وما فوق" : ""}
              </Txt>
              {t && (
                <Button
                  small
                  variant="secondary"
                  title={list.length + " منتج · يتغيّر " + t.changed}
                  disabled={!list.length}
                  onPress={() => {
                    select(i === show ? -1 : i);
                    move(0);
                  }}
                />
              )}
            </View>
            {i > 0 && (
              <Txt tone="soft" kind="caption">
                البداية تتبع نهاية الشريحة السابقة مباشرة. عدّليها من فوق.
              </Txt>
            )}
            {i < draft.limits.length && field("limits", i)}
            {field("values", i)}
            {q && (
              <Txt kind="small" tone="brand">
                {p.name} · الشركة {money(p.price)} · ربح {money(q.amount)} · البيع {money(q.sale)}
              </Txt>
            )}
            {show === i && (
              <>
                {list.slice(page * 8, page * 8 + 8).map((v) => (
                  <Txt key={v.id}>
                    {v.name} · {money(v.price)}
                  </Txt>
                ))}
                {list.length > 8 && (
                  <View style={row}>
                    <Button small title="السابق" disabled={!page} onPress={() => move(page - 1)} />
                    <Button
                      small
                      title="التالي"
                      disabled={(page + 1) * 8 >= list.length}
                      onPress={() => move(page + 1)}
                    />
                  </View>
                )}
              </>
            )}
            <View style={row}>
              <Button
                small
                title="+ إضافة شريحة"
                variant="secondary"
                disabled={draft.values.length >= 24}
                onPress={() => {
                  select(-1);
                  edit(split(draft, i));
                }}
              />
              <Button
                small
                title="حذف"
                variant="ghost"
                disabled={draft.values.length <= 2}
                onPress={() => {
                  select(-1);
                  edit(drop(draft, i));
                }}
              />
            </View>
          </Card>
        );
      })}
      {!!error && <Txt tone="danger">{error}</Txt>}
      <Button
        variant="secondary"
        testID="save-plan"
        title="حفظ الخطة على جهازي ومعاينتها"
        disabled={!!error}
        onPress={save}
      />
    </>
  );
}
