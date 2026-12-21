import React, { useMemo, useState } from "react";
import { Button, Card, Field, Txt } from "../../design/kit";
import { formatMoney as money } from "../../design/format";
import type { Product } from "../model";
import { catalogueResults, defaultFilters, fold } from "../storefront/catalogue";
import { expiredDiscount } from "../storefront/offers";
import { assess, policy } from "../storefront/priceGuidance";
import { plans, quote, type Snapshot } from "../storefront/guidedPricing";
import { blankChoice, type CheckoutOptions } from "../storefront/checkoutOptions";
import { copyReply } from "./Manual";
import { amount, related, sellable, withinBudget } from "./followup";
import { empty, type Selection } from "./message";
import { saleService, type Calculation } from "./saleService";
import { followupService } from "./followupService";
import { publicSummary, replyFor, ReviewProblem } from "./review";
import { Pick, Delivery, Destination } from "./SalesCards";
import { Evidence, Message, type Tools } from "./FollowupKit";
const labels = { usage: "طريقة الاستخدام", ingredients: "المكوّنات", warnings: "التحذيرات" } as const;
function Facts({ p, t, second }: { p: Product; t: Tools; second?: Product }) {
  return (
    <>
      <Txt kind="heading">{second ? "مقارنة العبوتين" : "عن هالمنتج"}</Txt>
      {(Object.keys(labels) as (keyof typeof labels)[]).map((k) => (
        <Card key={k} style={{ gap: 7 }}>
          <Txt tone="brand">{labels[k]}</Txt>
          {[p, ...(second ? [second] : [])].map((row) => (
            <React.Fragment key={row.id}>
              <Txt kind="small" tone="soft">
                {row.name}
              </Txt>
              <Txt>{row[k]?.trim() || "هالتفصيل مو مذكور ببطاقة المنتج."}</Txt>
            </React.Fragment>
          ))}
        </Card>
      ))}
      <Txt>المصدر بطاقات المعرض. للحالات الصحية الخاصة راجعي طبيب أو صيدلي.</Txt>
      {[p, ...(second ? [second] : [])].map((row) => (
        <Button
          key={row.id}
          variant="secondary"
          title={"المصدر · " + row.name}
          onPress={() => t.desk.viewProduct(row.id)}
        />
      ))}
      <Evidence t={t} topic="products.usage" />
      <Evidence t={t} topic="products.warnings" />
    </>
  );
}
function Pricing({ p, t, d }: { p: Product; t: Tools; d: Snapshot }) {
  const [amountText, set] = useState("");
  const [mode, pick] = useState<"help" | "quick" | "manual" | "uniform">("help");
  const settings = policy({ ...t.desk.catalog, price_guidance: d.guidance });
  const existing = d.prefs[p.id]?.[0];
  function preview(gain: number, capped = false) {
    if (!Number.isFinite(gain) || gain < 0 || (!settings.open.has(p.id) && gain > p.max_profit))
      return <Txt>هالقيمة خارج الحدود المسموحة.</Txt>;
    const a = assess(settings, p, gain);
    return (
      <>
        <Txt>
          سعر الزبونة {money(p.price + gain)} · ربحك {money(gain)}
        </Txt>
        {existing != null && <Txt kind="small">فرق الربح عن المحفوظ · {money(gain - existing)}</Txt>}
        {capped && <Txt tone="brand">طبّقنا سقف الربح على التجربة.</Txt>}
        {a && a.grade !== "normal" && <Txt>تنبيه ربح مرتفع · فيكي تراجعي اقتراح {money(a.proposed)}.</Txt>}
      </>
    );
  }
  return (
    <>
      <Txt kind="heading">جرّبي التسعير</Txt>
      <Txt>
        سعر الشركة {money(p.price)} ·{" "}
        {existing != null ? "ربحك المحفوظ " + money(existing) : "ما في ربح محفوظ"}
      </Txt>
      <Txt>
        {settings.open.has(p.id) ? "هالعبوة بلا سقف ربح." : "السقف " + money(p.max_profit)} تنبيه الربح العالي
        للمراجعة.
      </Txt>
      {(["help", "quick", "uniform", "manual"] as const).map((id, i) => (
        <Pick
          key={id}
          title={["ساعدني", "تسعير سريع", "سعر موحّد", "تسعير يدوي"][i]}
          selected={mode === id}
          sub={
            ["٣ خطط نسبة و٣ مبلغ حسب الشريحة", "تجربة ربح لمجموعة", "جرّبي نفس سعر البيع", "جرّبي ربح هالعبوة"][
              i
            ]
          }
          onPress={() => {
            pick(id);
            set("");
          }}
        />
      ))}
      {mode === "help" ? (
        plans(d.book).map((c) => {
          const q = quote(
            settings.open.has(p.id) ? { ...p, open_profit: true, max_profit: Number.MAX_SAFE_INTEGER } : p,
            c,
            0,
          );
          return (
            <Card key={c.method + c.slot} style={{ gap: 6 }}>
              <Txt tone="brand">
                {c.plan.name} · {c.method === "percent" ? q.rate + "٪" : money(q.rate)}
              </Txt>
              {preview(q.amount, q.capped)}
            </Card>
          );
        })
      ) : (
        <Card style={{ gap: 7 }}>
          <Field
            keyboardType="number-pad"
            label={mode === "uniform" ? "سعر الزبونة" : "الربح على القطعة"}
            value={amountText}
            onChangeText={set}
            maxLength={9}
          />
          {!!amountText &&
            (amount(amountText) ? (
              preview(amount(amountText) - (mode === "uniform" ? p.price : 0))
            ) : (
              <Txt>اكتبي مبلغ صحيح وموجب.</Txt>
            ))}
        </Card>
      )}
      <Txt>تجربة على هالعبوة لزبائنك قبل التوصيل. راجعي العروض والنطاق بشاشة التسعير قبل الحفظ.</Txt>
      <Button title="افتحي أداة التسعير" onPress={() => t.desk.openPricing(mode)} />
      <Evidence t={t} topic="sales.pricing" />
    </>
  );
}
type Action = "compare" | "price" | "gift" | "alternative" | "complement" | "card" | "watch";
type Result = { selection: Selection; quote: Calculation; title: string; delta?: string };
const names = {
  compare: "شو الفرق بينهن؟",
  price: "جرّبي التسعير",
  gift: "هدية ضمن ميزانية",
  alternative: "بديل معتمد",
  complement: "مكمّل اختياري",
  card: "بطاقة اليوم",
  watch: "نبّهيني وقت يتوفّر",
};
export function ProductDesk({
  t,
  gift,
  giftOptions,
}: {
  t: Tools;
  gift: boolean;
  giftOptions?: CheckoutOptions | null;
}) {
  const { desk, index } = t;
  const { catalog, supervisor, io = saleService } = desk;
  const [query, search] = useState("");
  const deferredQuery = React.useDeferredValue(query);
  const [cap, budget] = useState(gift && t.initial?.state.budget ? String(t.initial.state.budget) : "");
  const [page, show] = useState(6);
  const [id, select] = useState(t.product);
  const [second, compare] = useState("");
  const [action, choose] = useState<Action | undefined>(gift ? "gift" : undefined);
  const [pricing, setPricing] = useState<Snapshot>();
  const [area, where] = useState(gift && giftOptions ? (t.initial?.state.area ?? "") : "");
  const [qty, quantity] = useState("1");
  const [choice, change] = useState(blankChoice);
  const [options, setOptions] = useState<CheckoutOptions | null>(gift && giftOptions ? giftOptions : null);
  const [results, display] = useState<Result[]>();
  const [offset, skip] = useState(0);
  const [info, notify] = useState("");
  const p = index.get(id || "");
  const place = catalog.areas.find((x) => x.id === area);
  const province = place?.province_id || "";
  const rows = useMemo(() => {
    const term = fold(deferredQuery);
    const category = catalog.categories.find((c) => fold(c.name) === term);
    const cards = catalogueResults(
      catalog,
      category?.id || "",
      category ? "" : deferredQuery,
      defaultFilters,
      action === "gift" ? "low" : "default",
      new Set(),
    );
    return index.size
      ? Array.from(
          new Set(cards.flatMap((c) => (c.options?.length ? c.options.map((o) => o.id) : [c.id]))),
        ).flatMap((k) => {
          const unit = index.get(k);
          return unit && !expiredDiscount(unit) && (action !== "gift" || sellable(unit)) ? [unit] : [];
        })
      : [];
  }, [catalog, index, deferredQuery, action]);
  function reset() {
    display(undefined);
    notify("");
    skip(0);
  }
  function enter(next?: Action) {
    choose(next);
    reset();
    compare("");
    search("");
    show(6);
    desk.toTop();
  }
  function load(areaId: string) {
    reset();
    change(blankChoice());
    where(areaId);
    setOptions(null);
    if (areaId && action !== "watch")
      t.run("sales", async () => {
        const o = await io.options(areaId);
        if (!o) throw new ReviewProblem("تعذّر تأكيد طرق الدفع.");
        return () => setOptions(o);
      });
  }
  function selection(products: Product[]): Selection {
    return {
      ...empty(),
      area,
      province,
      intent: "ask",
      lines: products.map((row) => ({ id: row.id, term: "", qty: 1, hints: [] })),
    };
  }
  const quoteFor = (s: Selection) => io.calculate(s, index, choice, [], supervisor);
  const choices =
    action === "gift"
      ? rows
      : !p
        ? []
        : action === "alternative"
          ? related(p, index, "alternatives")
          : action === "complement"
            ? related(p, index, "complements")
            : [p];
  function calculate(start: number) {
    display(undefined);
    t.run("sales", async (rule) => {
      if (!area || !province || !(await desk.lab.accepting(area)))
        throw new ReviewProblem("ما تأكّدنا إنو استقبال الطلبات مفتوح لهالمنطقة.");
      const comparing = action === "alternative" || action === "complement";
      const ref = comparing && p && sellable(p) ? await quoteFor(selection([p])).catch(() => null) : null;
      const output: Result[] = [];
      const options = choices.slice(start, start + rule.limit);
      for (const row of options) {
        const s = selection(action === "complement" && p ? [p, row] : [row]);
        try {
          const value = await quoteFor(s);
          if (action === "gift" && !withinBudget(value.q.total, amount(cap))) continue;
          const q = publicSummary(value.q);
          const before = ref && publicSummary(ref.q);
          const delta = before
            ? "فرق المنتجات " +
              money(value.q.items_total - ref!.q.items_total) +
              " · فرق الأجرة " +
              money(q.fee - before.fee) +
              " · فرق المجموع " +
              money(q.total - before.total)
            : comparing
              ? "ما تأكّد سعر وشحن العبوة الأصلية. ما في فرق موثّق."
              : undefined;
          output.push({ selection: s, quote: value, title: row.name, delta });
        } catch (e) {
          if (!(e instanceof ReviewProblem) || action === "card") throw e;
        }
      }
      return () => {
        skip(start + options.length);
        display(output);
      };
    });
  }
  function checked(result: Result, done: () => void) {
    t.run("sales", async () => {
      if (
        !(await desk.lab.accepting(area)) ||
        (await quoteFor(result.selection)).digest !== result.quote.digest
      )
        throw new ReviewProblem("تغيّر التوفّر أو الحساب. حدّثي العرض وراجعيه من جديد.");
      return done;
    });
  }
  const list = () => {
    const matches = rows.filter((row) => action !== "compare" || row.id !== p?.id);
    return (
      <>
        <Field
          label="دوري حسب الحاجة أو الاسم أو الفئة"
          value={query}
          placeholder="مثلاً ترطيب أو غسول"
          onChangeText={(v) => {
            search(v);
            show(6);
            reset();
          }}
          maxLength={60}
        />
        {action !== "gift" &&
          matches.slice(0, page).map((row) => (
            <Pick
              key={row.id}
              title={row.name}
              sub={sellable(row) ? "راجعي العبوة والتوفّر بالمنطقة" : "غير متاحة · شوفي البدائل أو التنبيه"}
              onPress={() => {
                if (action === "compare") compare(row.id);
                else select(row.id);
                reset();
                desk.toTop();
              }}
            />
          ))}
        {!matches.length && <Txt>ما لقيت عبوة مطابقة. جرّبي اسم تاني.</Txt>}
        {action !== "gift" && matches.length > page && (
          <Button title="عرض أكتر" variant="secondary" onPress={() => show(page + 6)} />
        )}
      </>
    );
  };
  if (!action && !p)
    return (
      <>
        <Pick title={names.gift} sub="مع أجرة التوصيل والتحصيل" onPress={() => enter("gift")} />
        {list()}
        <Button variant="ghost" title="متابعات التوفّر" onPress={() => desk.visit("watches")} />
      </>
    );
  const back = (
    <Button
      variant="ghost"
      title={action ? "رجوع للمنتجات" : "اختاري منتج تاني"}
      onPress={() => {
        if (!action) select(undefined);
        enter();
      }}
    />
  );
  if (!action && p)
    return (
      <>
        {back}
        <Txt kind="heading">{p.name}</Txt>
        <Button title="افتحي بطاقة المنتج" onPress={() => desk.viewProduct(p.id)} />
        {(["compare", "price", "alternative", "complement", "gift", "card", "watch"] as const).map((k) => (
          <Pick
            key={k}
            title={names[k]}
            disabled={!sellable(p) && ["price", "complement", "card"].includes(k)}
            onPress={() => {
              if (k === "price")
                t.run("sales", async () => {
                  const d = await followupService.pricing();
                  return () => {
                    setPricing(d);
                    enter(k);
                  };
                });
              else {
                enter(k);
                where("");
                setOptions(null);
              }
            }}
          />
        ))}
        {!t.temporary && (
          <Button
            variant="secondary"
            title="احفظي موضوع هالمنتج"
            onPress={() => t.bookmark("sales", { product: p.id })}
          />
        )}
        <Facts t={t} p={p} />
      </>
    );
  if (!action || (!p && action !== "gift"))
    return (
      <>
        {back}
        <Txt>العبوة ما عادت بالمعرض.</Txt>
      </>
    );
  const head = (
    <>
      {back}
      <Txt kind="heading">{names[action]}</Txt>
      {action !== "gift" && <Txt tone="brand">{p?.name}</Txt>}
    </>
  );
  if (action === "compare" && p)
    return (
      <>
        {head}
        {second ? <Facts p={p} second={index.get(second)} t={t} /> : list()}
      </>
    );
  if (action === "price" && p && pricing)
    return (
      <>
        {head}
        <Pricing p={p} t={t} d={pricing} />
      </>
    );
  if (!choices.length && action !== "gift")
    return (
      <>
        {head}
        <Txt>ما في خيار معتمد متاح لهالعبوة.</Txt>
      </>
    );
  return (
    <>
      {head}
      {action === "gift" && (
        <>
          <Field
            label="السقف مع التوصيل · ل.س"
            value={cap}
            keyboardType="number-pad"
            maxLength={9}
            onChangeText={(x) => {
              budget(x);
              reset();
            }}
          />
          {list()}
        </>
      )}
      {action === "complement" && <Txt>منحسب العبوتين سوا. الإضافة اختيارية وما بتغيّر السلة.</Txt>}
      {action === "watch" && (
        <Field
          label="عدد القطع"
          keyboardType="number-pad"
          maxLength={5}
          value={qty}
          onChangeText={(x) => {
            quantity(x);
            reset();
          }}
        />
      )}
      <Destination
        provinces={catalog.provinces}
        areas={catalog.areas}
        area={area}
        choose={(x) => load(x?.id || "")}
      />
      {action === "watch" && p ? (
        <>
          <Txt>
            إشعار واحد خلال ٧ أيام إذا توفّرت كامل الكمية بالمنطقة. التوفّر بيتغيّر، تأكّدي عند الفتح. ما في حجز.
          </Txt>
          <Button
            title="موافقة · تابعي التوفّر"
            disabled={!province || !amount(qty) || amount(qty) > 10000}
            onPress={() =>
              t.run("sales", async () => {
                const message = await followupService.watch(desk.lab, p.id, province, area, amount(qty));
                return () => notify(message);
              })
            }
          />
          {!!info && <Txt accessibilityLiveRegion="polite">{info}</Txt>}
          <Button variant="secondary" title="متابعاتي وإلغاء التنبيه" onPress={() => desk.visit("watches")} />
        </>
      ) : (
        options && (
          <>
            <Delivery
              options={options}
              choice={choice}
              change={(c) => {
                reset();
                change(c);
              }}
            />
            <Button
              title="احسبي مع التوصيل"
              disabled={action === "gift" && (deferredQuery !== query || !amount(cap) || !choices.length)}
              onPress={() => calculate(0)}
            />
            {results?.map((r) => {
              const q = publicSummary(r.quote.q);
              return (
                <Card key={r.quote.digest} style={{ gap: 8 }}>
                  <Txt kind="heading">{r.title}</Txt>
                  <Txt>{replyFor(q)}</Txt>
                  {r.quote.notes.map((n) => (
                    <Txt key={n} kind="small" tone="soft">
                      {n}
                    </Txt>
                  ))}
                  {!!r.delta && <Txt tone="brand">{r.delta}</Txt>}
                  {action === "card" && p && (
                    <>
                      <Message
                        initial={replyFor(q)}
                        copy={(v) =>
                          checked(r, () => {
                            void copyReply(v)
                              .then(() => t.session.setNote("نسختلك النص."))
                              .catch(() => t.session.setNote("تعذّر النسخ."));
                          })
                        }
                      />
                      {desk.canDesign(p.id) ? (
                        <Button
                          title="صمّمي من الصور الأصلية"
                          onPress={() => checked(r, () => desk.design(p.id))}
                        />
                      ) : (
                        <Button
                          title="افتحي الصور الأصلية والقالب النصي"
                          onPress={() => desk.viewProduct(p.id)}
                        />
                      )}
                    </>
                  )}
                  <Button
                    variant="secondary"
                    title="اختاري وراجعي هالعرض"
                    onPress={() => checked(r, () => t.start(r.selection))}
                  />
                </Card>
              );
            })}
            {results && !results.length && <Txt>ما تأكّد خيار مناسب بهالدفعة. منجرّب فئة أو منطقة تانية؟</Txt>}
            {results && offset < choices.length && (
              <Button title="افحصي خيارات تانية" variant="secondary" onPress={() => calculate(offset)} />
            )}
          </>
        )
      )}
      <Evidence t={t} topic="sales.delivery" />
    </>
  );
}
