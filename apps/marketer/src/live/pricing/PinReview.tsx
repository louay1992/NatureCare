import { PlanButton as Button } from "./PlanButton";
import React, { useState } from "react";
import { FlatList, View, Keyboard, StyleSheet, useWindowDimensions } from "react-native";
import { Pin, PinOff, Check, ArrowLeft, CircleCheck, Search } from "lucide-react-native";
import { Landing } from "@naturecare/ui";
import { ActionPressable } from "../../design/ActionPressable";
import { Field, Txt } from "../../design/kit";
import { font } from "../../design/tokens";
import { formatMoney } from "../../design/format";
import { useFeedback } from "../../design/Feedback";
import { CardPhoto } from "../imageCache/CardPhoto";
import { cardImage } from "../storefront/productsHome";
import { Sheet, rtlRow } from "../storefront/controls";
import { chosenPins, type PinQuote, type Releases } from "./desk";
import { changeText, changedText } from "./words";
import { usePlanColors } from "./PlanSlider";
import type { Answer } from "./service";

export type Review = {
  items: PinQuote[];
  name: string;
  scope: string;
  count: number;
  save: boolean;
  inspect?: boolean;
  commit: (pins: Releases) => void;
};
export type Receipt = { answer: Pick<Answer, "count" | "changed_products" | "released" | "saved">; name: string; remaining: number; close: () => void; undo?: () => void };
function Callout({ title, body, kind }: { title: string; body: string; kind: "pin" | "off" | "done" }) {
  const c = usePlanColors(),
    Icon = kind === "pin" ? Pin : kind === "off" ? PinOff : CircleCheck,
    done = kind === "done";
  return (
    <View style={[rtlRow, { backgroundColor: c.soft, borderRadius: 16, padding: 12, gap: 12 }]}>
      <Landing ms={360}>
        <View style={[s.icon, { backgroundColor: done ? c.successSoft : c.honey }]}>
          <Icon size={24} color={done ? c.success : c.gold} />
        </View>
      </Landing>
      <View style={s.fill}>
        <Txt style={s.bold}>{title}</Txt>
        <Txt kind="small" tone="soft" numeric>
          {body}
        </Txt>
      </View>
    </View>
  );
}
export function PlanReceipt({ value: { answer, name, remaining, close, undo } }: { value: Receipt }) {
  const n = answer.changed_products ?? answer.count ?? 0;
  return (
    <Sheet
      title="تمّ التطبيق"
      onClose={close}
      footer={
        <>
          <Button title="تمّ" testID="pin-done" onPress={close} />
          {undo && <Button variant="secondary" title="التراجع عن التطبيق" testID="pin-undo" onPress={undo} />}
        </>
      }
    >
      <Callout
        title={"خطة «" + name + "»"}
        kind="done"
        body={(n ? changedText(n) : "لم تتغيّر الأسعار") + " · أُلغي التثبيت عن " + (answer.released ?? 0) + " · بقي مثبّتاً " + remaining}
      />
      {answer.saved && (
        <Txt kind="small" tone="success">
          حُفظ القالب في «قوالبي».
        </Txt>
      )}
    </Sheet>
  );
}
export function PinReview({ review: r, close, hidden }: { review: Review; close: () => void; hidden?: boolean }) {
  const [step, set] = useState<"alert" | "list" | "confirm">(r.inspect ? "list" : "alert"),
    [query, search] = useState(""),
    [ids, select] = useState(new Set<string>());
  const tick = useFeedback(),
    c = usePlanColors(),
    short = useWindowDimensions().height < 510;
  const rows = r.items.filter((v) => v.name.toLowerCase().includes(query.trim().toLowerCase())),
    eligible = rows.filter((v) => !v.blocked);
  const every = eligible.every((x) => ids.has(x.id)),
    n = r.items.length;
  const pick = (options: PinQuote[], remove: boolean) => {
    const copy = new Set(ids);
    for (const q of options)
      if (!q.blocked) {
        if (remove) copy.delete(q.id);
        else copy.add(q.id);
      }
    select(copy);
    tick();
  };
  const list = step === "list",
    first = step === "alert";
  const next = (v: typeof step) => {
    Keyboard.dismiss();
    tick();
    set(v);
  };
  const back = () => {
    if (step === "confirm") next("list");
    else if (list && !r.inspect) {
      select(new Set());
      next("alert");
    } else close();
  };
  return (
    <Sheet
      title={first ? "عندكِ أسعار مثبّتة" : list ? "الأسعار المثبّتة" : "تأكيد فكّ التثبيت"}
      onClose={close}
      expanded={list}
      selfScrolling={list}
      focusKey={step}
      holdClose={(via) => {
        if (via === "back" && !first) {
          back();
          return true;
        }
        return false;
      }}
      footer={
        <View style={short ? rtlRow : { gap: 8 }}>
          {first ? (
            <>
              <Button
                style={short ? s.fill : undefined}
                title={"عرض المنتجات المثبّتة (" + n + ")"}
                testID="pin-inspect"
                onPress={() => next("list")}
              />
              <Button
                style={short ? s.fill : undefined}
                variant="secondary"
                title={r.count ? "تطبيق الخطة وإبقاء التثبيت" : r.save ? "حفظ القالب وإبقاء التثبيت" : "إبقاء التثبيت"}
                testID="pin-keep"
                onPress={() => (r.count || r.save ? r.commit({}) : close())}
              />
            </>
          ) : (
            <>
              <Button
                style={short ? s.fill : undefined}
                testID={list ? "pin-review" : "pin-release"}
                disabled={!ids.size}
                title={!list ? "فكّ التثبيت وتطبيق الخطة" : ids.size ? "مراجعة فكّ التثبيت (" + ids.size + ")" : "اختاري منتجاً لفكّ تثبيته"}
                onPress={() => (list ? next("confirm") : r.commit(chosenPins(r.items, ids)))}
              />
              <Button
                style={short ? s.fill : undefined}
                variant="secondary"
                title={list ? "العودة دون فكّ التثبيت" : "تعديل الاختيار"}
                onPress={back}
              />
            </>
          )}
        </View>
      }
    >
      {first ? (
        <View style={{ gap: 12 }}>
          <Callout kind="pin" title={"عدد الأسعار المثبّتة · " + n} body="أسعارها ما رح تتغيّر إلا إذا فكّيتي التثبيت." />
          <Txt kind="small" tone="soft" numeric>
            خطة «{r.name}» · {r.scope}
            {"\n"}
            {r.count ? changeText(r.count) : "ما في أسعار تانية رح تتغيّر"}. اختاري أيّ منتجات مثبّتة بدكِ تشملها الخطة.
          </Txt>
        </View>
      ) : list ? (
        <View style={{ flex: 1, paddingHorizontal: 16 }}>
          {!short && (
            <Txt kind="small" tone="soft">
              حدّدي ما تريدين فكّ تثبيته وتسعيره. الباقي سيبقى مثبّتاً.
            </Txt>
          )}
          <View style={[rtlRow, { gap: 6 }]}>
            <Search color={c.inkSoft} size={18} />
            <View style={s.fill}>
              <Field label="" placeholder="البحث بين المثبّتات" testID="pin-search" value={query} onChangeText={search} />
            </View>
          </View>
          <View style={[rtlRow, { justifyContent: "space-between", minHeight: 40 }]}>
            <Txt kind="small" numeric>
              {ids.size} محدّد من {n}
            </Txt>
            {eligible.length > 0 && (
              <ActionPressable
                accessibilityRole="button"
                testID="pin-all"
                style={({ pressed }) => ({ minHeight: 40, justifyContent: "center", opacity: pressed ? 0.62 : 1 })}
                onPress={() => pick(eligible, every)}
              >
                <Txt kind="small" style={{ color: c.brand, fontFamily: font.bold }}>
                  {every ? "إلغاء التحديد" : query ? "تحديد النتائج" : "تحديد الكل"}
                </Txt>
              </ActionPressable>
            )}
          </View>
          <FlatList
            data={rows}
            extraData={ids}
            style={s.fill}
            keyExtractor={(q) => q.id}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            ListEmptyComponent={
              <Txt kind="small" tone="soft">
                ما في منتج مطابق. جرّبي اسماً آخر.
              </Txt>
            }
            renderItem={({ item: q }) => {
              const active = ids.has(q.id),
                uri = q.card?.media && cardImage(q.card);
              return (
                <ActionPressable
                  testID={"pin-item-" + q.id}
                  disabled={!!q.blocked}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: active, disabled: !!q.blocked }}
                  aria-checked={active}
                  onPress={() => pick([q], active)}
                  style={({ pressed }) => [rtlRow, { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.line, paddingVertical: 11, gap: 10 }, pressed && { backgroundColor: c.track }]}
                >
                  {uri && q.card ? (
                    <CardPhoto product={q.card} uri={uri} name="" visible={false} reduced style={s.icon} onError={() => {}} />
                  ) : (
                    <View style={[s.icon, { backgroundColor: c.track }]}>
                      <Pin size={18} color={c.brand} />
                    </View>
                  )}
                  <View style={[s.fill, { gap: 3 }]}>
                    <Txt kind="small" style={s.bold}>
                      {q.name}
                    </Txt>
                    {q.blocked ? (
                      <Txt kind="caption" tone="soft">
                        {q.blocked}
                      </Txt>
                    ) : (
                      !hidden && (
                        <View style={[rtlRow, { gap: 5, flexWrap: "wrap" }]}>
                          <Txt kind="caption" tone="soft" numeric>
                            الحالي {q.before === null ? "غير متاح" : formatMoney(q.before)}
                          </Txt>
                          <ArrowLeft size={15} color={c.inkSoft} />
                          <Txt kind="caption" style={[s.bold, { color: c.success }]} numeric>
                            بالخطة {formatMoney(q.after)}
                          </Txt>
                        </View>
                      )
                    )}
                  </View>
                  {!q.blocked && (
                    <View
                      style={{
                        width: 23,
                        height: 23,
                        alignItems: "center",
                        justifyContent: "center",
                        borderRadius: 8,
                        borderWidth: 1,
                        borderColor: active ? c.success : c.inkSoft,
                        backgroundColor: active ? c.success : c.surface,
                      }}
                    >
                      {active && (
                        <Landing ms={180}>
                          <Check size={16} color={c.surface} />
                        </Landing>
                      )}
                    </View>
                  )}
                </ActionPressable>
              );
            }}
          />
        </View>
      ) : (
        <Callout
          kind="off"
          title={"فكّ تثبيت " + ids.size + " من " + n}
          body={"سيُطبّق عليها تسعير «" + r.name + "»، وستشملها الخطط القادمة." + (ids.size < n ? " باقي الأسعار المثبّتة لن تتغيّر." : "")}
        />
      )}
    </Sheet>
  );
}
const s = StyleSheet.create({
  fill: { flex: 1 },
  bold: { fontFamily: font.bold },
  icon: { width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center" },
});
