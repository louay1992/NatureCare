import React, { useMemo, useState } from "react";
import { View, PanResponder } from "react-native";
import { Banknote, Percent, Search, Sparkles, ChevronLeft, ArrowLeft, ArrowRight, Plus } from "lucide-react-native";
import { Button, Card, Chip, Field, Txt } from "../../design/kit";
import { usePalette } from "../../design/Theme";
import { formatMoney as money, formatAmount } from "../../design/format";
import { cents, type Product } from "../model";
import { IconButton, rtlRow } from "./controls";
import { ComparePicker, methods } from "./PricingControls";
import { decimal } from "./personalPricePlan";
import { type PlanBook, type Method, tierLabel, tierAt } from "./galleryPlans";
import { goals, kinds, quote, recommend, type Picked, type Target } from "./guidedPricing";
import { Piece, Hit, Check, row, between, bold } from "./GuideKit";

export function Methods({ choose, assist }: { choose: (v: Method) => void; assist: () => void }) {
  const c = usePalette();
  return (
    <>
      <Txt kind="title" accessibilityRole="header">
        كيف بتحبّي تحسبي ربحكِ؟
      </Txt>
      <Txt tone="soft">خلّينا نجرّب على نفس القطعة. سعرها عند الشركة {money(1500)}.</Txt>
      {kinds.map((method) => {
        const pct = method === "percent",
          Icon = pct ? Percent : Banknote;
        return (
          <Hit id={"method-" + method} key={method} onPress={() => choose(method)}>
            <View style={between}>
              <View style={[rtlRow, { gap: 8, flex: 1 }]}>
                <View style={{ backgroundColor: pct ? c.brandSoft : c.goldSoft, padding: 10, borderRadius: 14 }}>
                  <Icon color={pct ? c.brand : c.goldInk} size={23} aria-hidden />
                </View>
                <Txt kind="heading" style={{ flex: 1 }}>
                  {pct ? "شرائح بنسبة مئوية" : "شرائح بمبلغ ثابت"}
                </Txt>
              </View>
              <ChevronLeft color={c.brand} size={22} aria-hidden />
            </View>
            <Txt kind="small" tone="soft">
              {pct ? "مثلاً، بتاخدي 10٪ من سعر الشركة بهالشريحة." : "مثلاً، بتربحي 200 ل.س على كل قطعة بهالشريحة."}
            </Txt>
            <View style={[between, { borderTopWidth: 1, borderColor: c.line, paddingTop: 9 }]}>
              <Txt tone="success" style={bold}>
                ربحكِ {money(pct ? 150 : 200)}
              </Txt>
              <Txt>الزبون {money(pct ? 1650 : 1700)}</Txt>
            </View>
          </Hit>
        );
      })}
      <Button
        testID="pricing-assist"
        title="محتارة؟ ساعديني أختار"
        icon={Sparkles}
        variant="secondary"
        onPress={assist}
      />
      <Txt tone="soft" kind="caption">
        سعر الشركة بيحدّد الشريحة بالطريقتين. اضغطي على البطاقة لتشوفي خططها.
      </Txt>
    </>
  );
}
export type Examples = { pool: Product[]; sample: Product[]; p?: Product; change: (p: Product) => void };
export function Example({ ctx }: { ctx: Examples }) {
  const [picker, open] = useState(false);
  const { p, sample, change, pool } = ctx;
  const move = (by: number) => () => {
    if (sample.length) change(sample[(Math.max(0, sample.indexOf(p!)) + by + sample.length) % sample.length]);
  };
  const swipe = PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 22 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
    onPanResponderRelease: (_, g) => {
      if (Math.abs(g.dx) > 35) move(g.dx > 0 ? 1 : -1)();
    },
  });
  if (!p) return <Txt tone="warning">ما في قطعة متاحة للمقارنة حالياً.</Txt>;
  return (
    <Card style={{ padding: 12, gap: 3 }}>
      <View {...swipe.panHandlers}>
        <Piece p={p} />
      </View>
      <View style={between}>
        <View style={rtlRow}>
          <IconButton icon={ArrowRight} label="القطعة السابقة" disabled={sample.length < 2} onPress={move(-1)} />
          <Txt kind="small">{sample.includes(p) ? sample.indexOf(p) + 1 + " / " + sample.length : "اختياركِ"}</Txt>
          <IconButton icon={ArrowLeft} label="القطعة التالية" disabled={sample.length < 2} onPress={move(1)} />
        </View>
        <Button
          title="قطعة أخرى"
          testID="comparison-product"
          variant="ghost"
          small
          icon={Search}
          onPress={() => open(true)}
        />
      </View>
      {picker && (
        <ComparePicker
          items={pool}
          close={() => open(false)}
          choose={(id) => {
            const found = pool.find((v) => v.id === id);
            if (found) change(found);
            open(false);
          }}
        />
      )}
    </Card>
  );
}
export function Assistant({
  book,
  ctx,
  step,
  accept,
  custom,
  goal,
  setGoal,
  targets,
  update,
  reverse,
  setReverse,
}: {
  book: PlanBook;
  ctx: Examples;
  step: number;
  accept: (c: Picked) => void;
  custom: (c: Picked) => void;
  reverse: { text: string; sell: boolean };
  setReverse: (v: { text: string; sell: boolean }) => void;
  goal: number;
  setGoal: (i: number) => void;
  targets: Target[];
  update: (t: Target[]) => void;
}) {
  const { sell, text } = reverse,
    edit = (text: string) => setReverse({ sell, text });
  const p = ctx.p;
  const gain = p ? cents(decimal(text) - (sell ? p.price : 0)) : NaN;
  const valid = !!p && Number.isFinite(gain) && gain >= 0;
  const active = useMemo(
    () => (p && valid ? [...targets.filter((t) => t.product.id !== p.id).slice(0, 2), { product: p, gain }] : targets),
    [targets, p, gain, valid],
  );
  const advice = useMemo(
    () => (goal < 0 ? undefined : recommend(book, goal, ctx.pool, step, active)),
    [book, goal, ctx.pool, step, active],
  );
  const shown = advice && p ? quote(p, advice.choice, step) : null;
  return (
    <>
      <Txt kind="title">شو الأهم إلكِ بالتسعير؟</Txt>
      {goals.map((label, i) => (
        <Hit key={i} id={"goal-" + i} active={i === goal} onPress={() => setGoal(i)}>
          <View style={rtlRow}>
            <Txt style={{ flex: 1 }}>{label}</Txt>
            <Check on={i === goal} />
          </View>
        </Hit>
      ))}
      {goal === 3 && p && (
        <>
          <Example
            ctx={{
              ...ctx,
              change: (item) => {
                edit("");
                ctx.change(item);
              },
            }}
          />
          <View style={row}>
            {["ربحي", "سعر البيع"].map((t, i) => (
              <Chip
                radio
                key={i}
                title={t}
                active={sell === !!i}
                onPress={() => {
                  setReverse({ sell: !!i, text: "" });
                }}
              />
            ))}
          </View>
          <Field
            testID="reverse-input"
            label={sell ? "بكم بدّك تبيعيها؟" : "قديش بدّك تربحي بالقطعة؟"}
            value={text}
            keyboardType="decimal-pad"
            suffix="ل.س"
            onChangeText={edit}
            error={text && !valid ? "أدخلي مبلغاً صحيحاً يغطي سعر الشركة." : undefined}
          />
          {valid && (
            <>
              <Txt tone="brand" style={bold}>
                ربح {money(gain)} · {formatAmount(cents((100 * gain) / p.price))}٪ · البيع{" "}
                {money(cents(gain + p.price))}
              </Txt>
              {gain > p.max_profit && (
                <Txt tone="warning">الربح المطلوب فوق السقف {money(p.max_profit)}. نقارن بالربح المسموح.</Txt>
              )}
            </>
          )}
          {targets.map((t) => (
            <Chip
              key={t.product.id}
              title={t.product.name + " · " + money(t.gain) + " ×"}
              active
              onPress={() => update(targets.filter((v) => v !== t))}
            />
          ))}
          {active.length < 3 && ctx.sample.some((x) => !active.some((t) => t.product.id === x.id)) && valid && (
            <Button
              title="جرّبي قطعة من سعر تاني"
              variant="secondary"
              onPress={() => {
                const rest = ctx.sample.filter((x) => !active.some((t) => t.product.id === x.id));
                const plan = advice!.choice.plan;
                update(active);
                ctx.change(rest.find((x) => tierAt(plan, x.price) !== tierAt(plan, p.price)) ?? rest[0]);
                edit("");
              }}
            />
          )}
        </>
      )}
      {goal >= 0 && !p && <Txt>لا توجد منتجات متاحة للمقارنة حالياً. اختاري طريقة الربح للمتابعة.</Txt>}
      {p && advice && shown && !(goal === 3 && text && !valid) && (
        <Card>
          <Txt kind="heading" tone="brand">
            جرّبي «{advice.choice.plan.name}»
          </Txt>
          <Txt>
            {methods[advice.choice.method]} ·{" "}
            {goal === 3
              ? "أقرب خطة لهدفكِ. متوسط الفرق " + money(advice.gap)
              : ["الأقرب لأقل سعر", "الأقرب لوسط النتائج", "الأقرب لأعلى ربح"][goal] +
                " بعد مقارنة الخطط الست على " +
                advice.count +
                " قطعة."}
          </Txt>
          <Txt kind="small">
            {p.name} · ربحكِ {money(shown.amount)} · البيع {money(shown.sale)}
          </Txt>
          <Txt kind="caption" tone="soft">
            الحسبة للقطعة الواحدة. المبيعات الفعلية بتختلف.
          </Txt>
          <Button
            testID="accept-advice"
            title="اختيار الخطة ومقارنتها"
            onPress={() => {
              if (goal === 3) update(active);
              accept(advice.choice);
            }}
          />
          {goal === 3 && (
            <Button
              title="أنشئي خطة شخصية"
              variant="secondary"
              onPress={() => {
                update(active);
                custom(advice.choice);
              }}
            />
          )}
        </Card>
      )}
      <Button title="رجوع لطريقة الربح" variant="ghost" onPress={() => setGoal(-1)} />
    </>
  );
}

export function Tiers({ choice, price }: { choice: Picked; price?: number }) {
  const i = price != null ? tierAt(choice.plan, price) : -1;
  return (
    <View style={{ gap: 5 }}>
      {choice.plan.values.map((v, j) => (
        <View style={between} key={j}>
          <Txt kind="small" tone={j === i ? "brand" : "soft"} style={j === i ? bold : undefined}>
            {tierLabel(choice.plan, j)} ل.س
          </Txt>
          <Txt style={bold} tone={j === i ? "success" : "ink"}>
            {choice.method === "amount" ? money(v) : formatAmount(v) + "٪"}
          </Txt>
        </View>
      ))}
    </View>
  );
}
export function PlanCards({
  book,
  ctx,
  choice,
  choose,
  step,
  custom,
  personal,
  remove,
  preview,
}: {
  book: PlanBook;
  ctx: Examples;
  choice: Picked;
  choose: (p: Picked) => void;
  step: number;
  custom: (p: Picked, create: boolean) => void;
  personal: Picked[];
  remove: (p: Picked) => void;
  preview: () => void;
}) {
  const method = choice.method,
    p = ctx.p;
  const plans = book[method].map((plan, slot) => ({ method, plan, slot }));
  const values = p ? plans.map((x) => quote(p, x, step)) : [],
    low = Math.min(...values.map((x) => x.amount)),
    high = Math.max(...values.map((x) => x.amount));
  const [expanded, expand] = useState(false);
  const selected = choice.slot == null;
  return (
    <>
      <Txt kind="heading">أيّ خطة بتناسبكِ؟</Txt>
      <Example ctx={ctx} />
      {plans.map((v, i) => {
        const active = choice.slot === i,
          q = values[i];
        return (
          <Hit
            id={"pricing-plan-" + i}
            key={i}
            active={active}
            onPress={() => {
              choose(v);
              expand(true);
            }}
          >
            <View style={between}>
              <Txt style={[bold, { flexShrink: 1 }]} tone="brand">
                {v.plan.name}
              </Txt>
              <View style={rtlRow}>
                <Txt kind="caption" tone="soft">
                  {!q
                    ? ""
                    : low === high
                      ? "نفس النتيجة"
                      : q.amount === low
                        ? "سعر أقل"
                        : q.amount === high
                          ? "ربح أكبر"
                          : "بين الخيارين"}{" "}
                </Txt>
                <Check on={active} />
              </View>
            </View>
            {q && (
              <View style={between}>
                <Txt style={bold} tone="success">
                  ربحكِ {money(q.amount)}
                </Txt>
                <Txt kind="small">البيع {money(q.sale)}</Txt>
              </View>
            )}
          </Hit>
        );
      })}
      <View style={between}>
        <Button
          title={"شرائح «" + choice.plan.name + "»"}
          testID="view-tiers"
          small
          variant="ghost"
          onPress={() => expand(!expanded)}
        />
        <Button
          small
          title="تخصيص الخطة"
          testID="custom-plan"
          variant="secondary"
          onPress={() => custom(choice, false)}
        />
      </View>
      {(expanded || selected) && (
        <Card>
          <Tiers choice={choice} price={p?.price} />
        </Card>
      )}
      <Button
        title="إنشاء خطة جديدة"
        testID="create-plan"
        icon={Plus}
        variant="secondary"
        onPress={() => custom(choice, true)}
      />
      {!!personal.length && <Txt kind="heading">خططي الشخصية</Txt>}
      {personal.map((v, i) => (
        <Card key={v.plan.name + i}>
          <Txt style={bold}>{v.plan.name}</Txt>
          {p && (
            <Txt>
              ربحكِ {money(quote(p, v, step).amount)} · البيع {money(quote(p, v, step).sale)}
            </Txt>
          )}
          <View style={row}>
            <Button
              small
              title="استخدام الخطة"
              onPress={() => {
                choose(v);
                expand(true);
              }}
            />
            <Button small title="تعديل" variant="secondary" onPress={() => custom(v, false)} />
            <Button small variant="ghost" title="حذف" onPress={() => remove(v)} />
          </View>
        </Card>
      ))}
      {selected && <Button title={"معاينة " + choice.plan.name} onPress={preview} />}
    </>
  );
}
