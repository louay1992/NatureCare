import { server } from "../api";
import React, { useState } from "react";
import {
  ChartNoAxesCombined,
  GalleryVerticalEnd,
  NotebookTabs,
  Palette,
  UsersRound,
  WalletCards,
  HeartHandshake,
} from "lucide-react-native";
import { Button, Card, Txt } from "../../design/kit";
import { Pick } from "./SalesCards";
import type { Tools } from "./FollowupKit";
import type { Billing, Tool } from "./expansion";
import { OfferBench, PriceCheck } from "./OfferBench";
import { CampaignDesk } from "./CampaignDesk";
import { Aftercare, Insights } from "./Insights";

const date = (s: string) => new Date(s).toLocaleString("ar-SY", { timeZone: "Asia/Damascus" });
function Trial({ t }: { t: Tools }) {
  const [record, set] = useState<Billing>();
  const [auto, renew] = useState(false);
  const [confirm, ask] = useState(false);
  const [unknown, check] = useState(false);
  const [message, note] = useState("");
  function fetch(tool: Tool, params: object = {}) {
    t.run("account", async () => {
      if (tool === "activate" || tool === "refund" || tool === "renewal") check(true);
      const b = await t.desk.lab.expand<Billing>(tool, params);
      if (!b.trial) throw Error();
      return () => {
        set(b);
        check(false);
        ask(false);
        renew(false);
        note(
          tool === "refund"
            ? "رجع الرصيد التجريبي. ما تغيّر شي بالمسودات."
            : tool === "activate"
              ? "صدر إيصال التفعيل التجريبي."
              : tool === "renewal"
                ? "تعدّل خيار التجديد."
                : "",
        );
        t.desk.toTop();
      };
    });
  }
  if (t.desk.hidden)
    return (
      <>
        <Txt>تفاصيل الحساب مخفيّة. راجعي قفل المحفظة أولاً.</Txt>
        <Button title="فتح المحفظة" onPress={() => t.desk.visit("wallet")} />
      </>
    );
  return (
    <>
      <Txt kind="heading">تجربة شهر وَردة</Txt>
      <Card style={{ gap: 8 }}>
        <Txt tone="brand">زَهرة · مجّانية</Txt>
        <Txt>رصيد يومي وحفظ عالجهاز وتصميم محدود.</Txt>
        <Txt tone="brand">وَردة · شهر من التفعيل</Txt>
        <Txt>مزامنة باختيارك ومقارنة العروض والحملات وتحليل أدائك.</Txt>
      </Card>
      <Txt>
        هالمحاكاة برصيد وهمي، سعر الاشتراك الفعلي بعد دراسة التكلفة. ما بتغيّر الخطة المخصّصة لمقعد المختبر أو
        المحفظة.
      </Txt>
      <Button
        title={
          unknown ? "تحقّقي من الإيصال قبل أي محاولة" : record ? "حدّثي سجل التجربة" : "افتحي حساب التجربة"
        }
        onPress={() => fetch("billing")}
      />
      {record && !unknown && (
        <>
          {!!message && <Txt accessibilityLiveRegion="polite">{message}</Txt>}
          <Card style={{ gap: 10 }}>
            <Txt kind="heading">{record.active ? "وَردة مفعّلة بالمحاكاة" : "زَهرة بالمحاكاة"}</Txt>
            <Txt>
              {record.balance} رصيد تجريبي متاح · {record.units} وحدة استخدام بالشهر التجريبي
            </Txt>
            {record.active ? (
              <>
                <Txt>
                  لغاية {date(record.until!)} · التجديد {record.auto ? "تلقائي" : "يدوي"}
                </Txt>
                {record.warning && (
                  <Txt tone="brand">
                    {record.auto
                      ? "موعد تجديدك خلال يومين بـ " + record.price
                      : "باقي أقل من يومين. بعد انتهاء الشهر بترجعي لزَهرة."}
                  </Txt>
                )}
                <Button
                  title={
                    record.auto
                      ? "إلغاء التجديد التلقائي"
                      : "أوافق على التجديد التلقائي بـ " + record.price + " من رصيد التجربة"
                  }
                  variant="secondary"
                  onPress={() => fetch("renewal", { receipt: record.latest, auto: !record.auto })}
                />
                <Button variant="ghost" title="تجربة الاسترداد" onPress={() => ask(true)} />
                {confirm && (
                  <>
                    <Txt>بينتهي الشهر فوراً وبترجعي لزَهرة ضمن المحاكاة.</Txt>
                    <Button
                      variant="danger"
                      title="تأكيد رد الرصيد التجريبي"
                      onPress={() => fetch("refund", { receipt: record.latest })}
                    />
                    <Button title="تراجع" variant="ghost" onPress={() => ask(false)} />
                  </>
                )}
              </>
            ) : record.ticket ? (
              <>
                <Txt>
                  من {date(record.start)} حتى {date(record.end)} تقريباً، حسب لحظة التفعيل.
                </Txt>
                <Txt>
                  {record.price} من رصيد التجربة · بعد التفعيل {Math.max(0, record.balance - record.price)}
                </Txt>
                <Txt kind="small">راجعي قبل {date(record.deadline)}. ما في خصم جزئي أو دين.</Txt>
                <Pick
                  selected={auto}
                  title="بوافق على التجديد بنفس السعر"
                  sub="اختياري · فيكي تلغيه بأي وقت"
                  onPress={() => renew(!auto)}
                />
                <Button
                  title="تأكيد التفعيل التجريبي لشهر"
                  disabled={record.balance < record.price}
                  onPress={() => fetch("activate", { key: record.ticket, auto })}
                />
              </>
            ) : (
              <Button title="راجعي كلفة التجربة" onPress={() => fetch("previewMonth")} />
            )}
          </Card>
          {record.receipts.map((r) => (
            <Card key={r.receipt}>
              <Txt>
                {r.amount < 0 ? "تفعيل" : "استرداد"} · {Math.abs(r.amount)} تجريبي · {date(r.issued)}
              </Txt>
              <Txt kind="small" selectable>
                {r.receipt}
              </Txt>
              {r.amount > 0 && <Txt kind="small">للإيصال {r.reference}</Txt>}
            </Card>
          ))}
        </>
      )}
    </>
  );
}
const choices = [
  ["offers", "شغلي المحفوظ", "عرضين وأثر الهدية ومزامنة المسودات", NotebookTabs],
  ["prices", "راجعي أرباح المجموعة", "معاينة مع حماية الأسعار المحفوظة", GalleryVerticalEnd],
  ["campaign", "صمّمي معي", "بطاقة منتج وخلفيات من مصنع التصميم", Palette],
  ["care", "بعد التسليم", "رضا الزبونة وإعادة الشراء وشرح الربح", HeartHandshake],
  ["personal", "تحليل أدائي", "طلبات مقبولة وتسليم وصافي الربح", ChartNoAxesCombined],
  ["trial", "تجربة الاشتراك", "معاينة وإيصال واسترداد برصيد تجريبي", WalletCards],
] as const;
type Section = (typeof choices)[number][0] | "team";
export function ExpansionDesk({ t, back, initial }: { t: Tools; back: () => void; initial?: Section }) {
  const warda = t.desk.plan === "warda";
  const target = initial;
  const [page, set] = useState<Section | undefined>(() =>
    target === "team" && warda && t.desk.supervisor
      ? "team"
      : target === "campaign" || target === "offers"
        ? target
        : warda && (target === "prices" || target === "personal" || target === "care")
          ? target
          : undefined,
  );
  function go(next?: Section) {
    if (t.session.busy) return;
    set(next);
    t.session.setNote("");
    t.desk.toTop();
  }
  return (
    <>
      <Button
        variant="ghost"
        title={page ? "رجوع لمساحتي" : "رجوع للبيع والمتابعة"}
        onPress={page ? () => go() : back}
      />
      {!page ? (
        <>
          <Txt kind="heading">شو بدِّك نعمل سوا؟</Txt>
          {warda && t.desk.supervisor && (
            <>
              <Pick
                icon={UsersRound}
                title="فريقي"
                sub="مؤشرات مجمّعة وخطة دعم للفريق"
                onPress={() => go("team")}
              />
              <Txt tone="brand">مبيعاتي · شغلك الشخصي</Txt>
            </>
          )}
          {choices
            .filter(([id]) =>
              id === "trial" ? !server.production : warda || ["offers", "campaign"].includes(id),
            )
            .map(([id, title, sub, icon]) => (
              <Pick
                key={id}
                icon={icon}
                title={title}
                sub={!warda && id === "offers" ? "نسخ محليّة واستعادة آخر مزامنة" : sub}
                onPress={() => go(id)}
              />
            ))}
        </>
      ) : page === "trial" && !server.production ? (
        <Trial t={t} />
      ) : page === "offers" ? (
        <OfferBench t={t} />
      ) : page === "prices" ? (
        <PriceCheck t={t} />
      ) : page === "campaign" ? (
        <CampaignDesk t={t} />
      ) : page === "care" ? (
        <Aftercare t={t} />
      ) : (
        <Insights t={t} team={page === "team"} />
      )}
    </>
  );
}
