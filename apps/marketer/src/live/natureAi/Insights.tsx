import { randomUUID } from "expo-crypto";
import React, { useState } from "react";
import { Button, Card, Txt } from "../../design/kit";
import { formatMoney as money } from "../../design/format";
import { Pick } from "./SalesCards";
import { Message, localCopy, type Tools } from "./FollowupKit";
import { teamFocus } from "./initiative";
import { ReviewProblem } from "./review";
import { saleService } from "./saleService";
import { empty } from "./message";
import {
  eligible,
  damascus,
  type Care,
  type Margin,
  type GroupSummary,
  type Period,
  type Tool,
} from "./expansion";

type Summary = { summary?: GroupSummary; suppressed?: boolean; rows: Period[]; at: string; end?: string };
const date = (v: string) => new Date(v).toLocaleString("ar-SY", { timeZone: "Asia/Damascus" });
export function Insights({ t, team }: { t: Tools; team: boolean }) {
  const [data, set] = useState<Summary>();
  const [days, select] = useState(7);
  const [kind, plan] = useState(0);
  const [selected, confirm] = useState(false);
  const g = team && !data?.suppressed && (data?.summary?.members ?? 0) >= 5 ? data?.summary : undefined;
  const focus = g && teamFocus(g);
  const [now, before] = data?.rows || [];
  function refresh(period: number) {
    confirm(false);
    set(undefined);
    t.run("account", async () => {
      const next = await t.desk.lab.expand<Summary>(team ? "team" : "performance", { period });
      return () => {
        select(period);
        set(next);
        plan(0);
        confirm(false);
      };
    });
  }
  type ReportTask = {
    key: string;
    period: number;
    state: "waiting" | "cancelled" | "done";
    end: string;
    expires: string;
  };
  const [queue, setQueue] = useState<ReportTask[]>();
  function reports(action: "scheduleReport" | "reports" | "cancelReport", key?: string) {
    t.run("account", async () => {
      const result = await t.desk.lab.expand<{ rows: ReportTask[] }>(
        action,
        action === "scheduleReport" ? { key: randomUUID(), period: days } : key ? { key } : {},
      );
      return () => setQueue(result.rows);
    });
  }
  function resume(r: ReportTask) {
    t.run("account", async () => {
      const next = await t.desk.lab.expand<Summary>("resumeReport", { key: r.key });
      return () => {
        set(next);
        select(r.period);
        setQueue((rows) => rows?.map((x) => (x.key === r.key ? { ...x, state: "done" } : x)));
      };
    });
  }
  const training = [
    focus?.invite ??
      "خلّينا نتمرّن هالأسبوع على سؤالين قبل العرض. شو الميزانية ووين التوصيل؟ منراجع مثال سوا بنهاية اليوم.",
    "أهلاً بالجديدات، معنا تمرين بسيط. اختاري منتج وحدّدي سعر الزبونة وشو بيشمل قبل ما تبعتي العرض.",
    "تحدّي اختياري للفريق. كل وحدة بتحب تشارك بتحضّر مثال متابعة محترمة بلا أي اسم أو رقم، ومنشارك الأفكار بنهاية الأسبوع.",
  ];
  return (
    <>
      <Txt kind="heading">{team ? "فريقي · ملخص بدون بيانات شخصية" : "مبيعاتي · مقارنة فترتين"}</Txt>
      <Txt>أيام كاملة بتوقيت دمشق حتى نهاية مبارح. منعدّ الطلب بتاريخ تسجيله ومنفحص حالته الحالية.</Txt>
      {[7, 30].map((n) => (
        <Pick
          key={n}
          selected={!!data && days === n}
          title={"آخر " + n + " أيام"}
          onPress={() => refresh(n)}
        />
      ))}
      {!team && (
        <>
          <Button
            variant="secondary"
            title={"حضّري تقرير " + days + " أيام للمراجعة لاحقاً"}
            onPress={() => reports("scheduleReport")}
          />
          <Button variant="ghost" title="مهام تقاريري" onPress={() => reports("reports")} />
          {queue?.length === 0 && <Txt>ما في تقارير محفوظة.</Txt>}
          {queue?.map((x) => (
            <Card key={x.key} style={{ gap: 6 }}>
              <Txt>
                {x.period} أيام حتى قبل {date(x.end)} ·{" "}
                {x.state === "waiting" ? "بانتظار المراجعة" : x.state === "done" ? "مكتمل" : "ملغى"}
              </Txt>
              <Txt kind="small">بنرجع نقرأ السجل عند الفتح · متاح حتى {date(x.expires)}</Txt>
              {x.state !== "cancelled" && <Button title="راجعي التقرير" onPress={() => resume(x)} />}
              {x.state === "waiting" && (
                <Button title="إلغاء المهمة" variant="ghost" onPress={() => reports("cancelReport", x.key)} />
              )}
            </Card>
          ))}
        </>
      )}
      {data?.suppressed ? (
        <Txt>العينة أصغر من خمس مسوّقات. أخفينا الإحصائيات.</Txt>
      ) : (
        data && <Txt kind="small">آخر قراءة · {date(data.at)}</Txt>
      )}
      {team && g && (
        <>
          <Card style={{ gap: 8 }}>
            <Txt kind="heading">
              {g.delivered} مسلّم من {g.orders} مسجّل
            </Txt>
            <Txt>
              {g.members} مسوّقة · {g.active} سجّلوا طلبات · {g.members - g.active} بلا طلب بهالفترة
            </Txt>
            <Txt>
              {g.newcomers} جديدات · {g.late} بانتظار متابعة عدم الرد
            </Txt>
            <Txt tone="brand">
              {g.late
                ? "بلّشي بالطلبات اللي ما ردّت عليها الزبونة"
                : g.newcomers
                  ? "خلّينا نساعد الجديدات بأول عرض"
                  : "اسألي الفريق عن الصعوبات بلا افتراض سبب الغياب"}
            </Txt>
          </Card>
          {focus && (
            <Card style={{ gap: 8 }}>
              <Txt kind="heading">اجتماع الأسبوع · عشر دقايق</Txt>
              <Txt>{focus.lesson}</Txt>
              <Txt tone="brand">{focus.measure}</Txt>
              <Txt kind="small">قارني مع فترة مساوية بعد التدريب. تغيّر الرقم لحاله ما بيحدّد السبب.</Txt>
            </Card>
          )}
          <Txt kind="heading">أكثر المنتجات تسليماً بعد المرتجع</Txt>
          {g.leaders.length ? (
            g.leaders.map((x, i) => (
              <Txt key={i}>
                {x.name} · {x.units} قطعة
              </Txt>
            ))
          ) : (
            <Txt>ما في منتج عند خمس مسوّقات مختلفات بهالفترة.</Txt>
          )}
          {["خطة تدريب", "دعم الجديدات", "تحدّي اختياري"].map((x, i) => (
            <Pick
              key={x}
              selected={i === kind}
              title={x}
              onPress={() => {
                plan(i);
                confirm(false);
              }}
            />
          ))}
          <Pick
            title="راجعت الفئة المناسبة للنص"
            selected={selected}
            sub="اختاري المستلمات بالمسار المعتاد بعد مراجعة النص"
            onPress={() => confirm(!selected)}
          />
          {selected && (
            <Message
              key={kind}
              initial={training[kind]}
              copy={(value) =>
                localCopy(t, "account", value, async () => {
                  const next = await t.desk.lab.expand<Summary>("team", { period: days });
                  if (
                    next.suppressed ||
                    !next.summary ||
                    next.summary.members !== g.members ||
                    next.summary.active !== g.active ||
                    next.summary.orders !== g.orders ||
                    next.summary.delivered !== g.delivered ||
                    next.summary.late !== g.late ||
                    next.summary.newcomers !== g.newcomers
                  )
                    throw new ReviewProblem("تغيّر الفريق، راجعي الفئة من جديد.");
                })
              }
            />
          )}
        </>
      )}
      {!team && now && before && (
        <>
          <Card style={{ gap: 6 }}>
            <Txt tone="brand">الفرق عن الفترة السابقة</Txt>
            <Txt>
              المسجّل {now.accepted - before.accepted} · المسلّم {now.delivered - before.delivered}
            </Txt>
            {!t.desk.hidden && now.profit != null && before.profit != null && (
              <Txt>صافي الربح {money(now.profit - before.profit)}</Txt>
            )}
          </Card>
          {[now, before].map((p) => (
            <Card key={p.start} style={{ gap: 4 }}>
              <Txt>
                {date(p.start)} حتى قبل {date(p.end)}
              </Txt>
              <Txt>
                {p.accepted} مسجّل · {p.delivered} مسلّم
              </Txt>
              {!t.desk.hidden && (
                <Txt>
                  {p.profit != null
                    ? "صافي الربح بعد قيود المرتجع والتبديل " + money(p.profit)
                    : "في قيد ناقص، ما حسبت صافي الربح"}
                </Txt>
              )}
            </Card>
          ))}
          <Txt>
            {Math.min(now.accepted, before.accepted) < 5
              ? "العينة صغيرة للمقارنة."
              : "جرّبي تقارني توفر المنتجات وسرعة المتابعة قبل ما تحكمي على السبب."}
          </Txt>
        </>
      )}
    </>
  );
}

type List = { rows: Care[]; at: string; expires: string };
type History = { operationId: string; startedAt: string; skill: string; state: string };
export function Aftercare({ t }: { t: Tools }) {
  const [data, set] = useState<List>();
  const [row, choose] = useState("");
  const [detail, explain] = useState<Margin>();
  const [history, receipts] = useState<History[]>();
  const [message, show] = useState("");
  const [check, confirm] = useState(false);
  const lab = t.desk.lab;
  const picked = data?.rows.find((x) => x.id === row);
  const flags = picked && data ? eligible(picked, data.at) : null;
  const entries = detail?.entries || [];
  const sum = entries.reduce((n, r) => n + r.amount, 0);
  function load(tool: Tool = "care", params: object = {}) {
    t.run("orders", async () => {
      const result = await lab.expand<List>(tool, params);
      return () => {
        set(result);
        show(
          tool === "satisfied" ? "رضاك بهمّنا. وصلتك كل القطع متل ما طلبتي؟ إذا في أي ملاحظة أنا معك." : "",
        );
        confirm(false);
        receipts(undefined);
        t.desk.toTop();
      };
    });
  }
  async function live(repeat: boolean) {
    const info = await lab.expand<List>("care");
    const fresh = info.rows.find((x) => x.id === row);
    if (!fresh) throw new ReviewProblem("راجعي التسليم من السجل.");
    const current = eligible(fresh, info.at);
    if (current.blocked || damascus(info.at).quiet || (repeat ? !current.repeat : !fresh.consent?.asked))
      throw new ReviewProblem("تغيّرت حالة المتابعة أو بلّشت أوقات الهدوء.");
  }
  function assign(operation: string | null) {
    t.run("orders", async () => {
      await lab.expand("attribute", { key: row, arm: operation ? "assistant" : "manual", operation });
      return () => {
        receipts(undefined);
        t.session.setNote("تسجّل مصدر الطلب للتجربة، بلا تفاصيل الزبونة.");
        t.desk.toTop();
      };
    });
  }
  return (
    <>
      <Txt kind="heading">دفتر ما بعد التسليم</Txt>
      <Txt>
        آخر ٣٠ تسليم شخصي. ما في مطابقة بالاسم أو الموبايل. التذكير ضمن الدفتر بإذن واضح، من ١٠ الصبح حتى ٧
        المسا بتوقيت دمشق.
      </Txt>
      <Button title="راجعي التسليم والمرتجعات" onPress={() => load()} />
      {data && !data.rows.length && <Txt>ما في طلبات مسلّمة بهالحساب.</Txt>}
      {picked && flags && data && (
        <Card style={{ gap: 10 }}>
          <Txt kind="heading">
            طلب {picked.ref} · {date(picked.at)}
          </Txt>
          {flags.blocked ? (
            <>
              <Txt>
                {picked.consent?.complaint
                  ? "في شكوى أو نقص. وقفت اقتراحات البيع، افتحي سجل الطلب للمساعدة."
                  : picked.returned
                    ? "في مرتجع. وقفت اقتراح إعادة الشراء."
                    : "في شراء أحدث لنفس الصنف."}
              </Txt>
              <Button title="راجعي الطلب والمساعدة" onPress={() => t.desk.viewOrder(picked.id)} />
            </>
          ) : (
            <>
              {damascus(data.at).quiet && <Txt>هلّق وقت هدوء. فيكي تسجّلي شكوى.</Txt>}
              {flags.ask && (
                <Button title="تحضير سؤال رضا مرّة واحدة" onPress={() => load("satisfied", { key: row })} />
              )}
              <Button
                title="في شكوى أو نقص · أوقفي المتابعة"
                variant="secondary"
                onPress={() => load("complaint", { key: row })}
              />
              {picked.consent?.day ? (
                <>
                  <Txt>
                    موعد {picked.consent.day} بإذن الزبونة · لغاية {date(data.expires)}
                  </Txt>
                  <Button
                    title="سحب موافقة التذكير"
                    variant="ghost"
                    onPress={() => load("withdraw", { key: row })}
                  />
                  {flags.repeat && (
                    <>
                      <Pick
                        selected={check}
                        title="تأكّدت ما في شراء أحدث للزبونة"
                        onPress={() => confirm(!check)}
                      />
                      {check && (
                        <>
                          <Message
                            initial="متل ما اتّفقنا، حابّة نراجع توفّر طلبك السابق وسعره اليوم؟"
                            copy={(s) => localCopy(t, "orders", s, () => live(true))}
                          />
                          <Button
                            title="مسودة مستقلة من العبوات السابقة"
                            onPress={() =>
                              t.run("orders", async () => {
                                const lines = await saleService.repeat(row, lab);
                                await live(true);
                                return () =>
                                  t.start({
                                    ...empty(),
                                    lines: lines.map((l) => ({ id: l.id, qty: l.qty, term: "", hints: [] })),
                                  });
                              })
                            }
                          />
                        </>
                      )}
                    </>
                  )}
                </>
              ) : (
                <>
                  {[0, 1].map((offset) => {
                    const day = damascus(new Date(Date.parse(data.at) + offset * 86400000).toISOString()).day;
                    const time = Date.parse(day + "T10:00:00+03:00");
                    if (time >= Date.parse(data.expires) || time + 9 * 3600000 <= Date.parse(data.at))
                      return null;
                    return (
                      <Button
                        key={day}
                        title={offset ? "وافقت الزبونة على تذكير بكرا" : "وافقت الزبونة على تذكير اليوم"}
                        variant="secondary"
                        onPress={() => load("remind", { key: row, day })}
                      />
                    );
                  })}
                  <Txt kind="small">الموعد بيظهر هون حتى {date(data.expires)}. ما بينبعت شي تلقائياً.</Txt>
                </>
              )}
              {message && (
                <Message
                  key={row}
                  initial={message}
                  copy={(s) => localCopy(t, "orders", s, () => live(false))}
                />
              )}
            </>
          )}
          {!t.desk.hidden && (
            <Button
              title="ليش ربحي مختلف؟"
              variant="secondary"
              onPress={() =>
                t.run("account", async () => {
                  const next = await lab.expand<{ detail: Margin }>("profit", { key: row });
                  return () => explain(next.detail);
                })
              }
            />
          )}
          {!t.desk.hidden && detail?.id === row && (
            <>
              <Txt>
                {detail.expected == null ? "ما في ربح متوقّع مثبت" : "المتوقّع " + money(detail.expected)}
              </Txt>
              {entries.map((x) => (
                <Txt key={x.ref}>
                  {x.kind === "order_return" ? "مرتجع" : x.kind === "exchange_profit" ? "تبديل" : "قيد الربح"}{" "}
                  · {money(x.amount)} · {date(x.at)}
                </Txt>
              ))}
              <Txt>
                {entries.length
                  ? "المسجّل " +
                    money(sum) +
                    (detail.expected != null ? " · الفرق " + money(sum - detail.expected) : "")
                  : "ما لقيت قيد مرتبط بالطلب."}
              </Txt>
              <Button title="راجعي القيود بالمحفظة" onPress={() => t.desk.visit("wallet")} />
            </>
          )}
          <Button
            variant="ghost"
            title="تحديد مصدر الطلب لقياس التجربة"
            onPress={() =>
              t.run("orders", async () => {
                const h = await lab.usage();
                if (!h.ok) throw Error();
                return () =>
                  receipts(
                    h.items.filter(
                      (x) =>
                        x.skill === "sale.prepare" &&
                        x.state === "succeeded" &&
                        Date.parse(x.startedAt) <= Date.parse(picked.at),
                    ),
                  );
              })
            }
          />
          {history && (
            <>
              <Txt>سجّلي المصدر فقط إذا تأكّدتي. الربط مرة واحدة وبيضل لغاية انتهاء إذن المساعدة.</Txt>
              {history.map((x) => (
                <Pick
                  key={x.operationId}
                  title={"مسودة " + date(x.startedAt)}
                  sub={x.operationId}
                  onPress={() => assign(x.operationId)}
                />
              ))}
              <Pick title="أؤكد إنّي حضّرته يدوياً" onPress={() => assign(null)} />
            </>
          )}
        </Card>
      )}
      {data?.rows.map((x) => (
        <Pick
          key={x.id}
          selected={row === x.id}
          title={"طلب " + x.ref}
          sub={date(x.at)}
          onPress={() => {
            choose(x.id);
            show("");
            receipts(undefined);
            confirm(false);
            explain(undefined);
            t.desk.toTop();
          }}
        />
      ))}
    </>
  );
}
