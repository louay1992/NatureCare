import React, { useState } from "react";
import Constants from "expo-constants";
import { Button, Card, Field, Txt } from "../../design/kit";
import { formatMoney } from "../../design/format";
import { orderStatusLabel, digits } from "../model";
import {
  deliveryWindow,
  followupConfirmation,
  reviewDate,
  revisionActor,
  revisionLines,
} from "../storefront/orderReview";
import { Pick } from "./SalesCards";
import { Evidence, localCopy, Message, type Tools } from "./FollowupKit";
import { priorities, afterContact, terminal, type Book } from "./followup";
import { followupService as io, type RecordView, type Today } from "./followupService";
import { ReviewProblem } from "./review";

const label = (s: string) => (s === "postponed" ? "مؤجّل" : orderStatusLabel(s));
const source = {
  edit: "تعديل القطع أو التفاصيل",
  created: "إنشاء",
  payment: "حركة دفع",
  payment_method: "تغيير الدفع",
  price: "تعديل سعر",
  admin_cancel: "إلغاء إداري",
  marketer_cancel: "إلغاء من المسوّقة",
  partial_return: "مرتجع جزئي",
  status: "تغيير حالة",
};
const stage = (status: string) =>
  (
    ({
      new: "الخطوة المتوقعة إسناد الطلب من التشغيل",
      assigned: "الخطوة المتوقعة استلام الكابتن",
      in_delivery: "الخطوة المتوقعة تحديث الكابتن للنتيجة",
      no_answer: "راجعي إمكانية التواصل مع الزبونة",
    }) as Record<string, string>
  )[status];
function Customer({ t, data }: { t: Tools; data: RecordView }) {
  const { id, order_no } = data.order;
  const current = t.book.cards[id];
  const [pref, choose] = useState<Book["cards"][string]["preference"]>(current?.preference ?? "رسالة فقط");
  const [note, update] = useState<Book["cards"][string]["note"]>(current?.note ?? "تأكيد الموعد");
  const [other, select] = useState("");
  const match = t.desk.orders.find((x) => x.order_no === Number(digits(other)) && x.id !== id);
  const save = (drop = false) =>
    void t.session.task(async () => {
      const cards = { ...t.book.cards };
      if (drop) delete cards[id];
      else
        cards[id] = {
          preference: pref,
          note,
          related: [...new Set([...(current?.related ?? []), ...(match ? [match.id] : [])])].slice(0, 12),
        };
      await t.save(
        { ...t.book, cards },
        drop ? "انحذفت الملاحظة والربط والموافقة." : "حفظت تفضيل التواصل عالجهاز.",
      );
      select("");
    });
  return (
    <Card style={{ gap: 8 }}>
      <Txt kind="heading">زبونة الطلب {order_no}</Txt>
      <Txt>تأكّدي من هويتها بالسجل قبل الربط. ما بجمع طلبين على أساس رقم الموبايل.</Txt>
      {current && (
        <Txt tone="brand">
          المحفوظ بإذنها · {current.preference} · {current.note}
        </Txt>
      )}
      {(["رسالة فقط", "نهاراً", "مساءً"] as const).map((x) => (
        <Pick key={x} selected={x === pref} title={x} onPress={() => choose(x)} />
      ))}
      {(["تأكيد الموعد", "متابعة التوصيل", "متابعة بعد البيع"] as const).map((x) => (
        <Pick key={x} selected={x === note} title={x} onPress={() => update(x)} />
      ))}
      {current?.related.map((row) => {
        const o = t.desk.orders.find((x) => x.id === row);
        return o ? (
          <Pick key={row} title={"طلب " + o.order_no} onPress={() => t.desk.viewOrder(row)} />
        ) : null;
      })}
      <Field
        label="رقم طلب تاني إلها · اختياري"
        keyboardType="number-pad"
        value={other}
        maxLength={14}
        onChangeText={select}
      />
      {!!other && !match && <Txt>ما لقيت طلب تاني بهالرقم ضمن طلباتك.</Txt>}
      <Button
        disabled={!!other && !match}
        title={match ? "تأكدت إنو إلها ووافقت على الربط" : "وافقت على التواصل · حفظ"}
        onPress={() => save()}
      />
      {current && (
        <Button variant="danger" title="إلغاء الموافقة ونسيان البطاقة" onPress={() => save(true)} />
      )}
    </Card>
  );
}
function Detail({ t, data, refresh }: { t: Tools; data: RecordView; refresh: () => void }) {
  const [customer, show] = useState(false);
  const { order: o, events, changes, slot, pricing, task, gains } = data;
  const latest = events[0];
  const open = !terminal(o.status);
  const missed = open && o.status === "no_answer" && task;
  const payment = o.payment;
  const next = slot ? "الموعد بحاجة مراجعة بالسجل" : stage(o.status);
  const [contact, confirm] = useState(false);
  const visit = () => t.desk.viewOrder(o.id);
  async function currentReply() {
    const fresh = await io.record(o.id, t.desk.lab);
    if (
      terminal(fresh.order.status) ||
      fresh.order.status !== o.status ||
      fresh.task?.id !== task?.id ||
      JSON.stringify(fresh.slot) !== JSON.stringify(slot)
    ) {
      throw new ReviewProblem("تغيّر الموعد أو حالة الطلب. حدّثي السجل قبل نسخ رد جديد.");
    }
  }
  function check() {
    t.run("orders", async () => {
      const fresh = await io.record(o.id, t.desk.lab);
      if (!task || fresh.task?.id !== task.id || fresh.order.status !== "no_answer")
        throw new ReviewProblem("تغيّرت المتابعة. حدّثي السجل.");

      return visit;
    });
  }
  const count = o.slot?.count;
  return (
    <>
      <Card style={{ gap: 9 }}>
        <Txt kind="heading">
          طلب {o.order_no} · {label(o.status)}
        </Txt>
        <Txt tone="brand">وصل للخادم · {reviewDate(o.status_at || o.created_at)}</Txt>
        {latest ? (
          <Txt>
            آخر حدث · {source[latest.kind]} · {reviewDate(latest.at)}
          </Txt>
        ) : (
          <Txt>سجلّ الأحداث مو متاح.</Txt>
        )}
        {open && <Txt>{next ? next + " · استنتاج من الحالة" : "ما في مسؤول محدّد بالسجل."}</Txt>}
        <Button title="افتحي الطلب وإجراءات التعديل المتاحة" onPress={visit} />
        <Button variant="ghost" title="تحديث الحالة" onPress={refresh} />
      </Card>
      {!!missed && (
        <>
          <Txt kind="heading">ما ردّت الزبونة؟</Txt>
          <Message
            initial="يا هلا، حاولنا نتواصل معك بخصوص التوصيل. شو الوقت الأنسب نحكي معك فيه؟"
            copy={(v) => localCopy(t, "orders", v, currentReply)}
          />
          <Button variant="secondary" title="تواصلت معها فعلاً" onPress={() => confirm(true)} />
          {contact && (
            <>
              <Txt>منفتح إجراء التأكيد بالطلب. لازم تكمّلي التأكيد من هنيك.</Txt>
              <Button title="افتحي تأكيد التواصل" onPress={check} />
            </>
          )}
          {!t.temporary && (
            <Button
              variant="ghost"
              title="ذكّريني بعد ساعة ضمن المتابعة"
              onPress={() =>
                void t.session.task(() =>
                  t.save(
                    { ...t.book, muted: { ...t.book.muted, ["answer." + missed.id]: Date.now() + 3600000 } },
                    "أجّلتها ساعة.",
                  ),
                )
              }
            />
          )}
        </>
      )}
      {open && slot && (
        <>
          <Card style={{ gap: 6 }}>
            <Txt kind="heading">
              {followupConfirmation(slot)} · {deliveryWindow(slot)}
            </Txt>
            {slot.deliver_from && <Txt>{reviewDate(slot.deliver_from)}</Txt>}
            <Txt>{slot.shared_note || "ما في سبب مشترك بالسجل."}</Txt>
            <Txt>{count ? "مرّات التأجيل المسجّلة · " + count : "عدد التأجيلات مو موثّق."}</Txt>
          </Card>
          {slot.deliver_from && (
            <Message
              key={JSON.stringify(slot)}
              initial={
                (slot.confirmed ? "موعدنا المثبّت · " : "الموعد المقترح · ") +
                deliveryWindow(slot) +
                "، بناسبك هالوقت؟"
              }
              copy={(v) => localCopy(t, "orders", v, currentReply)}
            />
          )}
        </>
      )}
      {open && pricing && (
        <Card style={{ gap: 8 }}>
          <Txt kind="heading">إضافات الكابتن</Txt>
          <Txt>من {reviewDate(pricing.created_at)} · ما وصل موعد نهائي للمراجعة.</Txt>
          {pricing.items.map((item) => {
            const gain = gains[item.product_id];
            return (
              <Txt key={item.product_id}>
                {item.name} × {item.qty} ·{" "}
                {gain >= 0 && gain <= item.max_profit
                  ? "ربح محفوظ مقترح " + formatMoney(gain)
                  : "حدّدي ربح مناسب بالمراجعة"}
              </Txt>
            );
          })}
          <Button
            title="افتحي مراجعة التسعير"
            onPress={() =>
              t.run("orders", async () => {
                const check = await io.today(t.desk.lab, o.id);
                if (
                  !check.rows[0] ||
                  terminal(check.rows[0].status) ||
                  !check.pricing.some((x) => x.id === pricing.id)
                )
                  throw new ReviewProblem("ما عاد الطلب عالقائمة. حدّثي الحالة.");
                return visit;
              })
            }
          />
        </Card>
      )}
      {(payment || o.status === "closed") && (
        <Card style={{ gap: 8 }}>
          <Txt kind="heading">الدفع والاستلام</Txt>
          <Txt>
            {o.cod === "due_from_carrier"
              ? "شركة الشحن لسا ما سلّمت المقبوضات. ما منطلب دفعة تانية."
              : o.cod === "settled"
                ? "تمّت تسوية المقبوضات مع شركة الشحن."
                : o.cod === "written_off"
                  ? "راجعي سجل التسوية مع الدعم."
                  : payment?.status === "paid"
                    ? "الدفع مؤكّد بالسجل."
                    : payment?.status === "awaiting"
                      ? "الدفع بانتظار التأكيد. لا تعيدي الدفع ولا تبعتي رمز."
                      : payment?.fulfillment === "shipping"
                        ? "الشحن عند شركة التوصيل. ما في إثبات قبض نهائي بهالمصدر."
                        : payment?.status === "due"
                          ? "المبلغ مستحق حسب سجل الدفع."
                          : "ما في إثبات دفع بالمصدر."}
          </Txt>
          <Button title="راجعي الإيصال أو إشعار الشحن بالطلب" variant="secondary" onPress={visit} />
        </Card>
      )}
      <Card style={{ gap: 8 }}>
        <Txt kind="heading">شو تغيّر بالطلب؟</Txt>
        {events.slice(0, 10).map((e, i) => (
          <Txt key={i}>
            {reviewDate(e.at)} · {source[e.kind]} · {label(e.status)}
          </Txt>
        ))}
        {changes?.revisions.slice(0, 6).map((r, i) => (
          <Card key={i} style={{ gap: 5 }}>
            <Txt tone="brand">
              {reviewDate(r.at)} · {revisionActor(r)}
            </Txt>
            {!!r.reason && <Txt>{r.reason}</Txt>}
            {r.changes
              .filter((x) => !/address|phone|note|name/.test(x.field))
              .flatMap(revisionLines)
              .slice(0, 15)
              .map((l, j) => (
                <Txt key={j}>
                  {l.label} · من {l.before} إلى {l.after}
                </Txt>
              ))}
          </Card>
        ))}
        {!changes?.revisions.length && <Txt>ما وصل سجل تفصيلي للفروقات.</Txt>}
      </Card>
      {!t.temporary && (
        <>
          <Button variant="secondary" title="بطاقة زبونتي" onPress={() => show(!customer)} />
          {customer && <Customer t={t} data={data} />}
          <Button title="حفظ موضوع المتابعة" onPress={() => t.bookmark("orders", { order: o.id })} />
        </>
      )}
      <Evidence t={t} topic="orders.followup" />
    </>
  );
}
export function OrderDesk({ t, today, refresh }: { t: Tools; today: Today; refresh: () => void }) {
  const [data, set] = useState<RecordView>();
  const [filter, search] = useState("");
  const [help, support] = useState(false);
  const [limit, more] = useState(6);
  const { desk, session } = t;
  const [clock, reset] = useState(Date.now);
  const open = (id: string) =>
    t.run("orders", async () => {
      const result = await io.record(id, t.desk.lab);
      return () => {
        set(result);
        desk.toTop();
      };
    });
  if (data)
    return (
      <>
        <Button
          title="رجوع لخطوة اليوم"
          variant="ghost"
          onPress={() => {
            set(undefined);
            refresh();
          }}
        />
        <Detail
          t={t}
          key={data.order.id + data.events[0]?.at}
          data={data}
          refresh={() => open(data.order.id)}
        />
      </>
    );
  const list = priorities(
    today.rows,
    today.pricing,
    today.followups ?? [],
    t.temporary ? {} : t.book.muted,
    clock,
  ).slice(0, t.board.routes.orders.limit);
  const matched = today.rows.filter((o) => String(o.order_no).includes(digits(filter)));
  const snooze = (key: string, hours: number) =>
    void session.task(async () => {
      const now = Date.now();
      const muted = Object.fromEntries(Object.entries(t.book.muted).filter(([, at]) => at > now));
      await t.save(
        { ...t.book, muted: { ...muted, [key]: now + hours * 3600000 } },
        hours === 1 ? "أجّلتها ساعة ضمن المتابعة." : "خبيتها لهالحالة.",
      );
      reset(now);
    });
  const arrived = desk.orders.find((r) => r.id === t.order);
  const pending = desk.pendingCount > 0;
  const problem = pending
    ? "في عناصر بصندوق الإرسال بحاجة مراجعة."
    : desk.sales.pending
      ? "في محاولة ما تأكّدت نتيجتها."
      : session.stored || desk.sales.cart.length
        ? "في مسوّدة محلية، مو إثبات إرسال."
        : "ما في محاولة محلية معلّقة ظاهرة.";
  return (
    <>
      <Txt kind="heading">بشو بلّش؟</Txt>
      {arrived && (
        <Pick title={"تابعي الطلب " + arrived.order_no} onPress={() => open(arrived.id)} selected />
      )}
      {list.map((p) => (
        <Card key={p.key} style={{ gap: 6 }}>
          <Txt tone="brand">
            طلب {p.number} · {reviewDate(p.at)}
          </Txt>
          <Txt>{p.reason}</Txt>
          <Button title="افتحي المتابعة" onPress={() => open(p.id)} />
          {!t.temporary && (
            <>
              <Button variant="secondary" title="بعد ساعة" onPress={() => snooze(p.key, 1)} />
              <Button variant="ghost" title="إخفاء هالمهمة" onPress={() => snooze(p.key, 24 * 30)} />
            </>
          )}
        </Card>
      ))}
      {!list.length && <Txt>ما ظهر شي مستعجل ضمن الطلبات المحدّثة.</Txt>}
      {today.rows.length === 100 && (
        <Txt kind="small" tone="soft">
          الأولويات من آخر ١٠٠ طلب. للطلبات الأقدم استخدمي رقم الطلب.
        </Txt>
      )}
      {!t.temporary && afterContact(today.rows) > 0 && (
        <Txt>تسليم بعد تأكيد تواصل بالسجل · {afterContact(today.rows)}</Txt>
      )}
      <Button title="حدّثي الأولويات" variant="secondary" onPress={refresh} />
      <Pick title="ليش طلبي بالانتظار؟" sub="الاتصال وصندوق الإرسال" onPress={() => support(!help)} />
      {help && (
        <>
          <Txt>
            متصلة · إصدار {Constants.expoConfig?.version || "غير متاح"} · {problem} الطلب المُرقّم بالقائمة وصل
            للخادم.
          </Txt>
          <Button
            title={pending ? "افتحي صندوق الإرسال" : "راجعي سجل الطلبات"}
            onPress={() => desk.visit("orders")}
          />
          <Message
            caption="بلاغ دعم بدون معلومات الزبونة"
            initial={
              "أحتاج مساعدة بمتابعة طلب. " +
              problem +
              " الاتصال متاح، الإصدار " +
              (Constants.expoConfig?.version || "غير متاح")
            }
            copy={(v) => localCopy(t, "orders", v)}
          />
        </>
      )}
      <Field
        label="وين طلبي؟"
        placeholder="دوري برقم الطلب"
        keyboardType="number-pad"
        value={filter}
        maxLength={15}
        onChangeText={(v) => {
          search(v);
          more(6);
        }}
      />
      {matched.slice(0, limit).map((o) => (
        <Pick key={o.id} title={"طلب " + o.order_no} sub={label(o.status)} onPress={() => open(o.id)} />
      ))}
      {!!filter &&
        desk.orders
          .filter((x) => String(x.order_no) === digits(filter) && !matched.some((r) => r.id === x.id))
          .map((x) => (
            <Pick key={x.id} title={"افتحي الطلب الأقدم " + x.order_no} onPress={() => open(x.id)} />
          ))}
      {!matched.length && <Txt>ما لقيت هالرقم ضمن الصفحة المحدّثة.</Txt>}
      {matched.length > limit && (
        <Button variant="secondary" title="عرض أكتر" onPress={() => more(limit + 6)} />
      )}
      <Button title="سجل الطلبات الكامل" variant="ghost" onPress={() => desk.visit("orders")} />
    </>
  );
}
