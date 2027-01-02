import React, { useEffect, useState } from "react";
import { randomUUID } from "expo-crypto";
import { Button, Card, Field, Txt } from "../../design/kit";
import { formatMoney as money } from "../../design/format";
import type { Product } from "../model";
import { blankChoice, type CheckoutOptions } from "../storefront/checkoutOptions";
import { plans, quote, type Snapshot } from "../storefront/guidedPricing";
import { assess, grades, policy } from "../storefront/priceGuidance";
import { Pick, Delivery, Destination } from "./SalesCards";
import type { Tools } from "./FollowupKit";
import { followupService } from "./followupService";
import { sellable, validTitle } from "./followup";
import { decodeSelection, normalize } from "./message";
import { ReviewProblem } from "./review";
import { comparisonReads, saleService, type Calculation } from "./saleService";
import {
  restore,
  stops,
  project,
  delta,
  classify,
  type Local,
  type Cloud,
  type Saved,
  type Stop,
} from "./expansion";

export function FindProduct({ t, pick }: { t: Tools; pick: (p: Product) => void }) {
  const [query, set] = useState("");
  const search = normalize(query);
  const list: Product[] = [];
  for (const p of t.index.values()) {
    if (sellable(p) && normalize(p.name).includes(search)) list.push(p);
    if (list.length === 4) break;
  }
  return (
    <>
      <Field label="اسم المنتج أو العبوة" value={query} onChangeText={set} maxLength={60} />
      {list.map((p) => (
        <Pick
          key={p.id}
          title={p.name}
          image={p.media.find((m) => m.kind === "image")?.thumb || undefined}
          onPress={() => {
            pick(p);
            set("");
          }}
        />
      ))}
      {!list.length && <Txt>جرّبي كلمة تانية أو اختاري من المعرض.</Txt>}
    </>
  );
}
export function PriceCheck({ t }: { t: Tools }) {
  const [data, set] = useState<Snapshot>();
  const [cat, select] = useState("");
  const [chosen, mark] = useState<string[]>([]);
  const [slot, change] = useState(0);
  const [offset, skip] = useState(0);
  const list = Array.from(t.index.values()).filter((p) => sellable(p) && (!cat || p.category_id === cat));
  const settings = policy({ ...t.desk.catalog, price_guidance: data?.guidance });
  function problem(p: Product, prior: number | undefined) {
    const tip = assess(settings, p, prior);
    return (
      classify(settings.open.has(p.id) ? { ...p, open_profit: true } : p, prior) ||
      (tip && tip.grade !== "normal" ? grades[tip.grade] : "")
    );
  }
  const plan = data && plans(data.book)[slot];
  if (t.desk.hidden) return <Txt>الربح مخفي بإعدادات الخصوصية.</Txt>;
  return (
    <>
      <Txt kind="heading">مراجعة أرباح زبائني</Txt>
      <Txt>هالمعاينة لبيعك الشخصي. ما بيتغيّر أي سعر قبل مراجعتك بشاشة التسعير.</Txt>
      <Button
        title="راجعي أحدث الأسعار"
        onPress={() =>
          t.run("sales", async () => {
            const v = await followupService.pricing();
            return () => {
              set(v);
              mark([]);
            };
          })
        }
      />
      {data && plan && (
        <>
          <Pick
            selected={!cat}
            title="كل التصنيفات"
            onPress={() => {
              select("");
              mark([]);
              skip(0);
            }}
          />
          {t.desk.catalog.categories.map((c) => (
            <Pick
              key={c.id}
              title={c.name}
              selected={cat === c.id}
              onPress={() => {
                select(c.id);
                mark([]);
                skip(0);
              }}
            />
          ))}
          <Txt>خطّة المعاينة</Txt>
          {plans(data.book).map((c, i) => (
            <Pick key={i} title={c.plan.name} selected={slot === i} onPress={() => change(i)} />
          ))}
          <Txt>
            {list.filter((p) => problem(p, data.prefs[p.id]?.[0])).length} للمراجعة من {list.length} · اخترتي{" "}
            {chosen.length}
          </Txt>
          {list.slice(offset, offset + 8).map((p) => {
            const prior = data.prefs[p.id]?.[0],
              reason = problem(p, prior),
              gain = quote(
                settings.open.has(p.id) ? { ...p, max_profit: Number.MAX_SAFE_INTEGER, open_profit: true } : p,
                plan,
                0,
              );
            const selected = chosen.includes(p.id);
            return (
              <Pick
                key={p.id}
                title={p.name}
                sub={
                  (reason || "محفوظ ومحمي · " + money(prior)) +
                  " · " +
                  (selected || prior == null
                    ? "المقترح " + money(gain.amount) + (gain.capped ? " عند السقف" : "")
                    : "اختاريه لمعاينة التغيير")
                }
                selected={selected}
                onPress={() => mark(selected ? chosen.filter((id) => id !== p.id) : [...chosen, p.id])}
              />
            );
          })}
          {offset > 0 && <Button variant="ghost" title="السابق" onPress={() => skip(offset - 8)} />}
          {offset + 8 < list.length && (
            <Button variant="ghost" title="التالي" onPress={() => skip(offset + 8)} />
          )}
          <Button title="فتح التسعير لاختيار النطاق والتأكيد" onPress={() => t.desk.openPricing()} />
        </>
      )}
    </>
  );
}
type Reply = { rows: Cloud[]; conflict?: boolean; remote?: Saved; version?: number };
const until = () => Date.now() + 86400000;
const fresh = (): Local => ({
  key: randomUUID(),
  title: "",
  version: 0,
  reason: "review",
  area: null,
  province: null,
  lines: [],
  step: 0,
  pending: false,
  until: until(),
});
export function OfferBench({ t }: { t: Tools }) {
  const { desk, book, index } = t,
    warda = desk.plan === "warda",
    io = desk.io ?? saleService;
  const [local, edit] = useState(fresh);
  const [remote, cloud] = useState<Cloud[]>();
  const [conflict, resolve] = useState<Reply>();
  const [finding, pick] = useState(false);
  const [options, delivery] = useState<CheckoutOptions>();
  const [choice, change] = useState(blankChoice);
  const [second, choose] = useState<Saved>();
  const [extra, add] = useState(false);
  const [wait, remove] = useState("");
  const [checks, show] = useState<Calculation[]>();
  const [time, setTime] = useState(0);
  const [now, tick] = useState(Date.now);
  const all = (book.work || []).filter((x) => x.until > now);
  const expiry = Math.min(
    ...all.map((x) => x.until),
    ...(remote || []).map((c) => Date.parse(c.expires)).filter((exp) => exp > now),
  );
  useEffect(() => {
    if (!Number.isFinite(expiry)) return;
    const timer = setTimeout(() => tick(Date.now()), Math.max(0, expiry - Date.now() + 1));
    return () => clearTimeout(timer);
  }, [expiry]);
  const names = (s: Saved) =>
    s.lines.map((l) => (index.get(l.id)?.name || "عبوة توقّفت") + " × " + l.qty).join("، ");
  const place = (s: Saved) => desk.catalog.areas.find((a) => a.id === s.area)?.name || "منطقة غير محدّدة";
  function adjust(patch: Partial<Local>) {
    edit({ ...local, ...patch });
    show(undefined);
    choose(undefined);
    resolve(undefined);
  }
  function setArea(row: Local) {
    adjust(row);
    delivery(undefined);
    change(blankChoice());
    pick(false);
    desk.toTop();
    if (row.area)
      t.run("sales", async () => {
        const o = await io.options(row.area!);
        if (!o) throw new ReviewProblem("راجعي المنطقة من جديد.");
        return () => delivery(o);
      });
  }
  function open(row: Local) {
    setArea(row);
    remove("");
  }
  function save(sync: boolean, row = local) {
    if (!validTitle(row.title) || !row.lines.length) {
      t.session.setNote("سمّي العرض بحروف بس، واختاري منتج واحد عالأقل.");
      desk.toTop();
      return;
    }
    t.run("sales", async () => {
      const rest = all.filter((x) => x.key !== row.key && x.until > Date.now());
      if (rest.length >= 12) throw new ReviewProblem("احذفي عرض قديم لتحفظي عرض جديد.");
      const next = { ...row, until: until(), pending: sync };
      await t.save({ ...book, work: [next, ...rest] });
      edit(next);
      let result: Reply | undefined;
      if (sync) {
        result = await desk.lab.expand<Reply>("sync", project(next));
        if (result.conflict)
          return () => {
            resolve(result);
            desk.toTop();
          };
        const sent = result.rows.find((x) => x.key === row.key);
        if (!sent) throw Error();
        next.pending = false;
        next.version = sent.version;
        await t.save({ ...book, work: [next, ...rest] });
      }
      return () => {
        if (result) cloud(result.rows);
        edit(next);
        resolve(undefined);
        t.session.setNote(sync ? "تمّت المزامنة." : "انحفظ العرض عالجهاز.");
        desk.toTop();
      };
    });
  }
  function loadCloud(row?: Cloud) {
    t.run("sales", async () => {
      const r = await desk.lab.expand<Reply>(
        row ? "drop" : "plans",
        row ? { key: row.key, version: row.version } : {},
      );
      return () => {
        cloud(r.rows);
        remove("");
      };
    });
  }
  function calc() {
    t.run("sales", async () => {
      if (!warda && second) throw Error();
      const pair = second ? [local, second] : [local];
      if (pair.some((r) => !r.area || r.area !== local.area || r.province !== local.province))
        throw new ReviewProblem("لازم الوجهة نفسها بالعرضين.");
      const reads = comparisonReads(local.area ?? "", desk.supervisor);
      const result = await Promise.all(
        pair.map((r) => {
          const selection = restore(r, index);
          if (!selection) throw new ReviewProblem("في عبوة توقّفت. اختاري بديل قبل الحساب.");
          return io.calculate(selection, index, choice, [], desk.supervisor, reads);
        }),
      );
      return () => {
        show(result);
        setTime(Date.now());
        desk.toTop();
      };
    });
  }
  const comparison = checks?.length === 2 ? delta(checks[0], checks[1]) : null;
  return (
    <>
      <Txt kind="heading">شغلي المحفوظ</Txt>
      {conflict && (
        <Card style={{ gap: 10 }}>
          <Txt tone="brand">تغيّرت النسخة على جهاز تاني</Txt>
          <Txt>
            عندك · {names(local)} · {place(local)} · {stops[local.reason]} · {local.step}
          </Txt>
          <Txt>
            عالخادم ·{" "}
            {conflict.remote
              ? names(conflict.remote) +
                " · " +
                place(conflict.remote) +
                " · " +
                stops[conflict.remote.reason] +
                " · " +
                conflict.remote.step
              : "انحذفت النسخة"}
          </Txt>
          <Button
            title="احتفظي بالنسختين"
            onPress={() => save(true, { ...local, key: randomUUID(), version: 0 })}
          />
          {!!conflict.version && (
            <Button
              title="استبدلي نسخة الخادم بنسختي"
              variant="secondary"
              onPress={() => save(true, { ...local, version: conflict.version! })}
            />
          )}
          <Button title="اتركي نسختي محلياً" variant="ghost" onPress={() => save(false)} />
        </Card>
      )}
      {checks?.map((r, i) => (
        <Card key={i} style={{ gap: 6 }}>
          <Txt kind="heading">
            {i ? "العرض التاني" : "العرض الأول"} · {money(r.q.total)}
          </Txt>
          <Txt>{r.q.items.map((x) => x.name + " × " + x.qty).join("، ")}</Txt>
          <Txt>
            توصيل {money(r.q.delivery_fee)}
            {!desk.hidden ? " · ربحك الخاص " + money(r.margin) : ""}
          </Txt>
          <Txt kind="small">
            تأكّدنا {new Date(time).toLocaleTimeString("ar-SY")} ·{" "}
            {r.q.items
              .flatMap((i) => (i.offer?.ends_at ? [i.offer.ends_at] : []))
              .sort()
              .slice(0, 1)
              .map((s) => "ينتهي " + new Date(s).toLocaleString("ar-SY"))[0] || "ما في مهلة سعر مضمونة"}
          </Txt>
        </Card>
      ))}
      {comparison && (
        <Card style={{ gap: 6 }}>
          <Txt tone="brand">
            {comparison.extra > 0
              ? "الزيادة الفعلية " + money(comparison.extra)
              : comparison.extra < 0
                ? "التوفير الفعلي " + money(-comparison.extra)
                : "نفس الإجمالي"}
          </Txt>
          <Txt>
            فرق التوصيل {money(comparison.delivery)}
            {!desk.hidden ? " · فرق ربحك " + money(comparison.profit) : ""}
          </Txt>
          <Txt>المشترك · {comparison.shared.join("، ") || "ما في"}</Txt>
          <Txt>هدية العرض التاني · {comparison.gifts.join("، ") || "ما تأهّل لهدية"}</Txt>
        </Card>
      )}
      <Field
        label="اسم العرض عالجهاز · بلا بيانات زبونة"
        value={local.title}
        onChangeText={(title) => adjust({ title })}
        maxLength={32}
      />
      {local.lines.map((l) => (
        <Card key={l.id} style={{ gap: 6 }}>
          <Txt>
            {index.get(l.id)?.name || "عبوة غير متاحة"} × {l.qty}
          </Txt>
          <Button
            variant="secondary"
            title="زيدي قطعة"
            disabled={l.qty >= 99}
            onPress={() =>
              adjust({ lines: local.lines.map((x) => (x.id === l.id ? { ...x, qty: x.qty + 1 } : x)) })
            }
          />
          <Button
            variant="ghost"
            title={l.qty > 1 ? "نقّصي قطعة" : "شيلي المنتج"}
            onPress={() =>
              adjust({
                lines: local.lines.flatMap((x) =>
                  x.id !== l.id ? [x] : x.qty === 1 ? [] : [{ ...x, qty: x.qty - 1 }],
                ),
              })
            }
          />
        </Card>
      ))}
      {t.session.stored && (
        <Button
          variant="secondary"
          title="استوردي أصناف المسوّدة الحالية"
          onPress={() => {
            const s = decodeSelection(t.session.stored!.text, index, desk.catalog.areas);
            const lines = s.lines.flatMap((x) => (x.id ? [{ id: x.id, qty: x.qty }] : []));
            if (!lines.length || lines.length !== s.lines.length || lines.length > 12) {
              t.session.setNote("حدّدي العبوات بالمسودة أولاً.");
              return;
            }
            setArea({ ...fresh(), lines, area: s.area || null, province: s.province || null });
          }}
        />
      )}
      <Button
        title="اختاري منتج"
        disabled={local.lines.length >= 12}
        onPress={() => {
          pick(!finding);
          add(false);
        }}
      />
      {warda && !!local.lines.length && (
        <Button
          variant="secondary"
          title="شو بيتغيّر لو ضفت قطعة للهدية؟"
          onPress={() => {
            pick(true);
            add(true);
          }}
        />
      )}
      {finding && (
        <>
          <Txt>{extra ? "اختاري القطعة للمقارنة فقط" : "اختاري صنف العرض"}</Txt>
          <FindProduct
            t={t}
            pick={(p) => {
              const list = local.lines.some((l) => l.id === p.id)
                ? local.lines.map((l) => (l.id === p.id ? { ...l, qty: l.qty + 1 } : l))
                : [...local.lines, { id: p.id, qty: 1 }];
              if (extra) {
                choose({ ...local, lines: list });
                show(undefined);
              } else adjust({ lines: list });
              pick(false);
            }}
          />
        </>
      )}
      <Destination
        provinces={desk.catalog.provinces}
        areas={desk.catalog.areas}
        area={local.area || ""}
        choose={(x) => setArea({ ...local, area: x?.id || null, province: x?.province_id || null })}
      />
      {options && (
        <Delivery
          options={options}
          choice={choice}
          change={(c) => {
            change(c);
            show(undefined);
          }}
        />
      )}
      {!!second && <Txt>المقارنة مع · {names(second)}</Txt>}
      <Button
        title={second ? "قارني بالسعر الحالي والتوصيل" : "تأكّدي من التوفّر والأجرة"}
        disabled={!options || !local.lines.length}
        onPress={calc}
      />
      {checks && (
        <Button title="راجعي العرض الأول بالمسار الأصلي" onPress={() => t.start(restore(local, index)!)} />
      )}
      <Txt kind="heading">وين وقفنا؟</Txt>
      {(Object.keys(stops) as Stop[]).map((reason) => (
        <Pick
          key={reason}
          title={stops[reason]}
          selected={local.reason === reason}
          onPress={() => adjust({ reason })}
        />
      ))}
      {local.reason === "week" && (
        <Button
          title={"اعتمدي الخطوة التالية · " + local.step + " من ٧"}
          disabled={local.step === 7}
          onPress={() => adjust({ step: local.step + 1 })}
        />
      )}
      <Button title="احفظي عالجهاز" onPress={() => save(false)} />
      {warda && (
        <>
          <Txt kind="small">
            المزامنة بتنقل الأصناف والكميات والمنطقة وخطوة الخطة بس لغاية انتهاء الموافقة خلال ٢٤ ساعة. الاسم
            بيضل عالجهاز.
          </Txt>
          <Button title="بوافق · زامني هالنسخة" variant="secondary" onPress={() => save(true)} />
        </>
      )}
      <Button title="عرض جديد" variant="ghost" onPress={() => open(fresh())} />
      {all.map((row) => (
        <Card key={row.key} style={{ gap: 6 }}>
          <Pick
            title={row.title + " · " + stops[row.reason]}
            sub={
              names(row) +
              " · " +
              (row.pending ? "بانتظار المزامنة" : "عالجهاز") +
              " · حتى " +
              new Date(row.until).toLocaleString("ar-SY")
            }
            onPress={() => open(row)}
          />
          {warda && row.key !== local.key && (
            <Button
              title="قارني مع عرضي"
              variant="secondary"
              onPress={() => {
                choose(row);
                show(undefined);
              }}
            />
          )}
          <Button
            variant="ghost"
            title={wait === row.key ? "تأكيد حذف النسخة المحلية" : "إغلاق العرض المحلي"}
            onPress={() =>
              wait !== row.key
                ? remove(row.key)
                : void t.session.task(async () => {
                    await t.save({ ...book, work: all.filter((x) => x.key !== row.key) });
                    if (local.key === row.key) open(fresh());
                    remove("");
                  })
            }
          />
        </Card>
      ))}
      <Button variant="secondary" title="استرجعي النسخ المزامنة" onPress={() => loadCloud()} />
      {remote?.length === 0 && <Txt>ما في نسخة متزامنة سارية.</Txt>}
      {remote
        ?.filter((r) => Date.parse(r.expires) > now)
        .map((row) => (
          <Card key={row.key} style={{ gap: 8 }}>
            <Pick
              title={stops[row.reason] + " · النسخة " + row.version}
              sub={names(row) + " · " + place(row) + " · حتى " + new Date(row.expires).toLocaleString("ar-SY")}
              onPress={() =>
                open({
                  ...project(row),
                  title: stops[row.reason],
                  pending: false,
                  until: until(),
                  ...(all.some((r) => r.key === row.key) ? { key: randomUUID(), version: 0 } : {}),
                })
              }
            />
            <Button
              variant="ghost"
              title={wait === "cloud" + row.key ? "تأكيد حذف المزامنة" : "احذفي من الخادم"}
              onPress={() => (wait === "cloud" + row.key ? loadCloud(row) : remove("cloud" + row.key))}
            />
          </Card>
        ))}
    </>
  );
}
