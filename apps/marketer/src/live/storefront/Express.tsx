import {
  replyLabel,
  replyTime,
  readyText,
  cooldown,
  historyLines,
  type OrderLink,
  type OrderReply,
  type ReplyList,
} from "@naturecare/ui/src/orderConfirmation";
import {
  useOrderLink,
  useOrderReplies,
} from "@naturecare/ui/src/useOrderConfirmation";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { itemReasons, ResolveDispute } from "./ResolveDispute";
import { MessageCircle } from "lucide-react-native";
import { AppState, Linking, View, TextInput } from "react-native";
import { Button, Card, Row, Txt } from "../../design/kit";
import { ValuePulse } from "../../design/ValuePulse";
import { formatMoney } from "../../design/format";
import { rpc } from "../api";
import { localPhone, type Quote } from "../model";
import { shareText, textShareNotice } from "../share/shareText";
import { FlexSwitch } from "../../design/FlexSwitch";
import { useLiveChannel } from "../../../../../packages/naturecare-ui/src/live/useLiveChannel";
import { createSyncScheduler } from "../../../../../packages/naturecare-ui/src/syncScheduler";
import { watchConnection } from "../connection";
import { liveNetwork, liveTransport, useSellerTopic } from "../realtime";
import { AREAS_CYCLE, ORDER_LIVE, nextChangeDelay, orderRead, orderReadDelay, orderSignal, serviceChoice, splitAreas, type Payer, type Policy } from "./expressLive";

type RecordForSeller = {
  can_cover?: boolean;
  cover?: number;
  number: number;
  id: string;
  response: OrderReply;
  dispute?: {
    shown: number;
    agreed?: number;
    difference?: number;
    note?: string;
    issues: {
      line: string;
      name: string;
      qty: number;
      reason: keyof typeof itemReasons;
    }[];
  } | null;
  total: number;
  fee: number;
  phase: string;
  approval: string;
  due: string | null;
  payer: Payer;
  applied: boolean;
  extra: number;
  profit: number;
  /** From 20261220100200: the next time this read changes with no write, the safety period, the Realtime switch. */
  next_change_at?: string | null;
  safety_s?: number;
  live?: { seller?: boolean };
};

/** The seller's Express receipt (spec C1.3): read when it opens, on her own `seller:` signal for this order, once at the
 *  server's next change (0–5 s after it), every 30 s while the room is not live (at the captain-derived safety period
 *  while the order is offered, accepted or moving, re-armed after a failed read too), and every 15 minutes while live.
 *  An order without an Express contract closes the room after its first read. Was a 15 s timer. */
export function useServiceOrder(id: string, active: boolean) {
  const topic = useSellerTopic(active && !!id);
  const [result, setResult] = useState<{ key: string; value: RecordForSeller | null } | null>(null);
  // Consecutive failed reads: each one re-arms the safety timer below (review C1-R7).
  const [failed, setFailed] = useState(0);
  const none = result?.key === id && result.value === null;
  const live = useLiveChannel(active && id && !none ? topic : null, {
    transport: liveTransport,
    network: liveNetwork,
    ordered: false,
    fallbackMs: ORDER_LIVE.fallbackMs,
    safetyMs: ORDER_LIVE.safetyMs,
    legacyMs: ORDER_LIVE.legacyMs,
    onSignal: (payload) => orderSignal(id, payload),
    catchUp: async () => {
      // A failure throws to the room, which tries again within 30 s; the screen keeps the last value meanwhile.
      let value: RecordForSeller | null;
      try {
        value = await rpc<RecordForSeller | null>("express_my_order", { p_order: id });
      } catch (e) {
        setFailed(n => n + 1);
        throw e;
      }
      setFailed(0);
      setResult({ key: id, value });
      return orderRead(value);
    },
  });
  const { state, refresh } = live;
  const shown = result?.key === id ? result.value : null;
  useEffect(() => {
    if (!active || !shown) return undefined;
    const wait = orderReadDelay(shown, state, Date.now(), Math.random, failed > 0);
    if (wait === null) return undefined;
    const timer = setTimeout(refresh, wait);
    return () => clearTimeout(timer);
  }, [active, shown, state, refresh, failed]);
  // A local decision should not wait for a broadcast or the fallback polling interval.
  return { info: active ? shown : null, refresh };
}

/** The Express areas (spec C1.4): no Realtime topic. Read on entering the place or review stage, on each return to the
 *  app, when the connection comes back, 0–20 s after the next window boundary the server names, and every 5 minutes
 *  while the stage is shown (the shared sync scheduler, was 45 s). Placing the order checks again on the server.
 *  `read` asks at once, when a refusal or a synced change puts the terms on screen in doubt; `stale` while that failed. */
export function useServiceAreas(active: boolean) {
  const [areas, setAreas] = useState<Record<string, Policy> | null>(null);
  const [stale, setStale] = useState(false);
  // An answer that was asked for before the one on screen never replaces it.
  const asked = useRef(0), shown = useRef(0);
  const load = useCallback(async () => {
    const turn = ++asked.current;
    const split = splitAreas(await rpc<Record<string, Policy | string>>("express_areas", {}));
    if (turn < shown.current) return split;
    shown.current = turn;
    setAreas(split.areas);
    setStale(false);
    return split;
  }, []);
  const read = useCallback(() => load().then(() => {}, () => setStale(true)), [load]);
  useEffect(() => {
    if (!active) return undefined;
    let alive = true;
    let boundary: ReturnType<typeof setTimeout> | undefined;
    const cycle = createSyncScheduler({
      ...AREAS_CYCLE,
      hidden: AppState.currentState === "background",
      run: async () => {
        try {
          const split = await load();
          if (!alive) return true;
          if (boundary) clearTimeout(boundary);
          const wait = nextChangeDelay(split.nextChangeAt, Date.now(), AREAS_CYCLE.spreadMs, Math.random);
          boundary = wait === null ? undefined : setTimeout(() => cycle.now(), wait);
          return true;
        } catch {
          /* Keep the last quote policy. The server verifies its revision. */
          if (alive && !shown.current) setStale(true);
          return false;
        }
      },
    });
    cycle.now();
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") { cycle.show(); cycle.now(); } else cycle.hide();
    });
    const connection = watchConnection({ lost: () => {}, regained: () => cycle.online() });
    return () => {
      alive = false;
      cycle.stop();
      if (boundary) clearTimeout(boundary);
      sub.remove();
      connection();
    };
  }, [active, load]);
  return { areas: active ? areas : null, stale: active && stale, read };
}

const loadReplies = () =>
  rpc<ReplyList>("express_replies", { p_captain: false });
export function useSellerReplies(owner: string | undefined, updatedAt: number) {
  // No timer and no read on every short return: the orders lane (`updatedAt`) moves with every sync and order notification.
  return useOrderReplies(owner, updatedAt, loadReplies, { every: null, resume: false });
}
function WatchOrder({ id, reply }: { id: string; reply: OrderReply }) {
  const { busy, open, problem } = useOrderLink(id, reply.revision);
  const time = replyTime(reply);
  const [reason, setReason] = useState(""),
    [history, setHistory] = useState(false);
  const recent = cooldown(reply, "seller_whatsapp");
  const [ask, setAsk] = useState(false);
  function followUp() {
    if (!reply.consent && !ask) {
      setAsk(true);
      return;
    }
    setAsk(false);
    void open("whatsapp", () =>
      rpc<OrderLink>("express_order_link", {
        p_order: id,
        p_revision: reply.revision,
        p_mode: "seller_whatsapp",
        p_consent: true,
        p_reason: recent ? reason.trim() : null,
      }),
    );
  }
  return (
    <>
      {!!time && (
        <Txt kind="small" tone="soft">
          {time}
        </Txt>
      )}
      {!!readyText(reply) && (
        <Txt accessibilityLiveRegion="polite">{readyText(reply)}</Txt>
      )}
      {!!reply.timeline?.length && (
        <Button
          variant="ghost"
          small
          title={history ? "إخفاء السجل" : "سجل المتابعة"}
          onPress={() => setHistory(!history)}
        />
      )}
      {history &&
        historyLines(reply).map((line, i) => <Txt key={i}>{line}</Txt>)}
      {recent && reply.can_share && (
        <View style={{ gap: 6 }}>
          <Txt>
            سبقت متابعة الطلب. انتظر حتى{" "}
            {new Date(reply.cool_until!).toLocaleTimeString("ar-SY")} أو اذكر
            سبب التذكير. تجهيز واتساب لا يثبت الإرسال.
          </Txt>
          <TextInput
            value={reason}
            onChangeText={setReason}
            placeholder="سبب التذكير"
            accessibilityLabel="سبب التذكير"
            maxLength={160}
            style={{
              backgroundColor: "#fff",
              color: "#183e35",
              borderWidth: 1,
              borderColor: "#739689",
              borderRadius: 12,
              padding: 12,
              minHeight: 48,
              textAlign: "right",
            }}
          />
        </View>
      )}
      {reply.can_share && (
        <>
          {ask && (
            <Txt kind="small" accessibilityLiveRegion="polite">
              هل وافق الزبون على استلام رابط الطلب عبر واتساب؟
            </Txt>
          )}
          <Button
            title={ask ? "نعم، افتحي واتساب" : "تابعي الزبون للتأكيد"}
            icon={MessageCircle}
            hint="يفتح واتساب على رقم الزبون مع رقم الطلب والإجمالي ورابط التأكيد"
            loading={busy === "whatsapp"}
            disabled={!!busy || (recent && reason.trim().length < 4)}
            testID="follow-up-customer-whatsapp"
            onPress={followUp}
          />
          {ask ? (
            <Button
              title="تراجع"
              variant="ghost"
              small
              onPress={() => setAsk(false)}
            />
          ) : (
            <Txt kind="small" tone="soft">
              راجعي الرسالة الجاهزة واضغطي «إرسال» داخل واتساب.
            </Txt>
          )}
        </>
      )}
      <Button
        title="متابعة صفحة الزبون"
        variant="ghost"
        loading={busy === "seller"}
        disabled={!!busy}
        hint="يفتح حالة التأكيد في المتصفح للقراءة فقط"
        testID="watch-customer-order"
        onPress={() =>
          void open("seller", () =>
            rpc<OrderLink>("express_order_link", {
              p_order: id,
              p_revision: reply.revision,
              p_mode: "seller",
            }),
          )
        }
      />
      {!!problem && <Txt tone="danger">{problem}</Txt>}
    </>
  );
}
function ClaimTools({
  info,
  onRefresh,
  setMessage,
}: {
  info: RecordForSeller;
  onRefresh?: () => void;
  /** Said by the card above this component, so a new total (which re-mounts it) keeps the message. */
  setMessage: (message: { text: string; error?: boolean }) => void;
}) {
  const [release, setRelease] = useState(false);
  const [review, setReview] = useState(false),
    [saving, setSaving] = useState(false);
  const diff = info.dispute?.difference ?? 0;
  async function act(action: string) {
    if (saving) return;
    setSaving(true);
    try {
      await rpc("express_staff", {
        p_order: info.id,
        p_revision: info.response.revision,
        p_action: action,
        p_data: { difference: diff, profit: info.profit, total: info.total },
      });
      setReview(false);
      setMessage({ text:
        action === "cover"
          ? "تم تعديل الإجمالي."
          : action === "release"
            ? "أُوقف الاستعجال. راجعي الطلب وعدّليه."
            : "تم إرسال طلب المساعدة" });
      onRefresh?.();
    } catch (e) {
      setMessage({ text: (e as Error).message, error: true });
    } finally {
      setSaving(false);
    }
  }
  return (
    <View style={{ gap: 8 }}>
      {["accepted", "offered"].includes(info.phase) && (
        <>
          {release && (
            <Txt tone="danger">
              إيقاف السريع يلغي الزيادة ويُبقي الطلب موقوفاً بانتظار التصحيح
              وتسجيل الحل.
            </Txt>
          )}
          <Button
            title={
              release
                ? "أوافق على إيقاف السريع للتصحيح"
                : "إيقاف الاستعجال لتعديل الطلب"
            }
            variant="ghost"
            disabled={saving}
            onPress={() => (release ? void act("release") : setRelease(true))}
          />
        </>
      )}
      {info.can_cover &&
        diff > 0 &&
        (diff <= info.profit ? (
          review ? (
            <Card>
              <Row label="ربحك قبل التعديل" value={formatMoney(info.profit)} />
              <Row
                label="ربحك بعد التعديل"
                value={formatMoney(info.profit - diff)}
              />
              <Row
                label="إجمالي الزبون الجديد"
                value={formatMoney(info.total - diff)}
                strong
              />
              <Txt>بعد حفظ الخصم، سجّلي حل الاعتراض إذا اتفقتِ مع الزبون.</Txt>
              <Button
                title="أوافق على الخصم"
                disabled={saving}
                onPress={() => void act("cover")}
              />
              <Button
                title="تراجع"
                variant="ghost"
                onPress={() => setReview(false)}
              />
            </Card>
          ) : (
            <Button
              title="مراجعة تغطية الفرق من ربحي"
              onPress={() => setReview(true)}
            />
          )
        ) : (
          <Txt tone="danger">ربحك لا يكفي لتغطية الفرق.</Txt>
        ))}
      <Txt kind="small">
        تواصلي مع الزبون من بياناته أعلاه. للتعديل أو الإلغاء استخدمي إدارة
        الطلب أدناه قبل الانطلاق. يحتاج السريع إيقاف الاستعجال أولاً.
      </Txt>
      {info.response.can_settle && !review && !release && (
        <ResolveDispute order={info.id} revision={info.response.revision} total={info.total}
          disabled={saving} onRefresh={onRefresh} />
      )}
      {(["supervisor", "admin"] as const).map((target) => (
        <Button
          key={target}
          title={
            target === "admin" ? "طلب مساعدة الإدارة" : "طلب مساعدة المشرفة"
          }
          variant="ghost"
          disabled={saving || info.response.assistance === target}
          onPress={() => void act(target)}
        />
      ))}
    </View>
  );
}

export function OrderServiceStatus({
  onRefresh,
  receipt = false,
  info,
  hideAmounts,
}: {
  onRefresh?: () => void;
  info: RecordForSeller | null;
  receipt?: boolean;
  hideAmounts: boolean;
}) {
  const [message, setMessage] = useState<{ text: string; error?: boolean }>({ text: "" });
  if (!info) return null;
  const claim = info.dispute;
  // After she covers the difference the objection stays open: its amounts are those of the time it was made.
  const moved = !!claim && claim.shown !== info.total;
  const money = (n: number) => (hideAmounts ? "••••" : formatMoney(n));
  const phase: Record<string, string> = {
    regular: "توصيل عادي",
    offered: "Express · بانتظار قبول الكابتن",
    accepted: "قبل الكابتن طلب Express",
    moving: "Express · في الطريق",
    review: "تعذّر الاستعجال · راجعي الإدارة",
    late: "أُلغيت زيادة الاستعجال",
    completed: "تم التسليم",
    returned: "مرتجع",
    cancelled: "ملغى",
  };
  const decision: Record<string, string> = {
    resolved: "تم حل الاعتراض",
    pending: "لم يؤكد الزبون إلكترونياً",
    confirmed: "أكّد الزبون المنتجات والكميات والمبلغ",
    dispute: "اعترض الزبون · التنفيذ موقوف للمراجعة",
    unknown: "الزبون لم يطلب هذا الطلب",
  };
  const waiting = info.response?.can_share;
  const content = (
    <View style={{ gap: 8 }}>
      {!receipt && (
        <Txt kind="heading" tone="brand">
          {phase[info.phase]}
        </Txt>
      )}
      {waiting && (
        <Txt kind="small" tone="soft">تأكيد الزبون اختياري ولا يؤخّر التوصيل.</Txt>
      )}
      <Txt
        tone={
          info.approval === "confirmed" || info.approval === "resolved"
            ? "success"
            : info.approval === "pending"
              ? "soft"
              : "danger"
        }
      >
        {waiting
          ? info.response.first_opened
            ? "فُتحت الصفحة ولم يصل الردّ بعد."
            : "لم يُسجَّل فتح الصفحة بعد."
          : info.response
            ? replyLabel(info.response)
            : decision[info.approval]}
      </Txt>
      {info.response && !hideAmounts && (
        <WatchOrder
          key={info.id + ":" + info.response.revision}
          id={info.id}
          reply={info.response}
        />
      )}
      {waiting && hideAmounts && (
        <Txt kind="small">أظهري المبالغ لمشاركة الإجمالي ورابط التأكيد.</Txt>
      )}
      {receipt && (
        <Txt kind="small" tone="brand">
          {phase[info.phase]}
        </Txt>
      )}
      {claim && (
        <View style={{ gap: 8 }}>
          {claim.agreed != null && claim.difference != null && (
            <>
              {moved && <Txt kind="small" tone="soft">المبالغ وقت الاعتراض</Txt>}
              <Row label={moved ? "المبلغ المعروض وقت الاعتراض" : "المبلغ المعروض"} value={money(claim.shown)} />
              <Row
                label="المتفق عليه بحسب الزبون"
                value={money(claim.agreed)}
              />
              <Row
                tone="danger"
                label={
                  claim.difference > 0
                    ? "المعروض أعلى بمقدار"
                    : "المعروض أقل بمقدار"
                }
                value={money(Math.abs(claim.difference))}
              />
            </>
          )}
          {claim.issues.map((item) => (
            <Txt key={item.line}>
              {item.name} × {item.qty} · {itemReasons[item.reason]}
            </Txt>
          ))}
          {!hideAmounts && !!claim.note && (
            <Txt tone="soft">ملاحظة الزبون «{claim.note}»</Txt>
          )}
          {moved && <Row label="الإجمالي الآن" value={money(info.total)} />}
          <Txt tone="soft">
            {moved
              ? receipt
                ? "تغيّر الإجمالي بعد الاعتراض. افتحي الطلب من «طلباتي» لتسجيل حل الاعتراض."
                : hideAmounts
                  ? "تغيّر الإجمالي بعد الاعتراض. أظهري المبالغ لتسجيل حل الاعتراض."
                  : info.response?.can_settle
                    ? "تغيّر الإجمالي بعد الاعتراض. اتفقي عليه مع الزبون، ثم اختاري «حل الاعتراض»."
                    : "تغيّر الإجمالي بعد الاعتراض. اتفقي عليه مع الزبون."
              : "راجعي التفاصيل مع الزبون. لم يتغيّر المبلغ تلقائياً."}
          </Txt>
          {!!message.text && <Txt accessibilityLiveRegion="polite" tone={message.error ? "danger" : undefined}>{message.text}</Txt>}
          {!hideAmounts && !receipt && info.response && (
            <ClaimTools
              key={info.id + ":" + info.response.revision + ":" + info.total}
              info={info}
              onRefresh={onRefresh}
              setMessage={setMessage}
            />
          )}
        </View>
      )}
      {!["dispute", "unknown"].includes(info.approval) &&
        info.due &&
        ["moving", "accepted", "offered"].includes(info.phase) && (
          <Txt>
            موعد التسليم اليوم{" "}
            {new Date(info.due).toLocaleTimeString("ar", {
              timeZone: "Asia/Damascus",
              hour: "numeric",
              minute: "2-digit",
            })}
          </Txt>
        )}
    </View>
  );
  return receipt ? content : <Card>{content}</Card>;
}

export function PriceShare({
  total,
  phone,
  no,
}: {
  total: number;
  phone: string;
  no?: number;
}) {
  const [notice, setNotice] = useState("");
  const message =
    "NatureCare · " +
    (no ? "طلب رقم " + no + " · " : "") +
    "إجمالي طلبك " +
    formatMoney(total) +
    " شامل التوصيل." +
    (no ? "" : " يرجى تأكيد الموافقة على المبلغ.");
  const share = () =>
    void shareText(message)
      .then((result) => setNotice(textShareNotice(result) ?? ""))
      .catch(() => setNotice("تعذّرت المشاركة"));
  return (
    <View style={{ gap: 6 }}>
      <Button
        variant="secondary"
        title="مشاركة السعر عبر واتساب"
        onPress={() =>
          void Linking.openURL(
            "https://wa.me/963" +
              localPhone(phone).slice(1) +
              "?text=" +
              encodeURIComponent(message),
          ).catch(share)
        }
      />
      <Button
        small
        variant="ghost"
        title="نسخ أو مشاركة الملخص"
        onPress={share}
      />
      {!!notice && <Txt kind="small">{notice}</Txt>}
    </View>
  );
}

export function DeliveryReview({
  q,
  policy,
  margin,
  ad,
  phone,
  payer,
  pick,
  checked,
  approve,
  hide,
  whatsapp,
  consent,
  settled,
}: {
  /** Nothing about the amount is in doubt or waits for her yes: only then is it shared and confirmed. */
  settled: boolean;
  q: Quote;
  policy?: Policy;
  margin: number;
  ad: boolean;
  phone: string;
  payer: Payer;
  pick: (p: Payer) => void;
  checked: boolean;
  whatsapp: boolean;
  consent: () => void;
  approve: () => void;
  hide: (n: number) => string;
}) {
  const { eligible, allowed, delta, total, profit } = serviceChoice(
    policy,
    payer,
    q,
    margin,
    ad,
  );
  return (
    <View style={{ gap: 10 }} testID="express-review">
      <Txt kind="heading">سرعة التوصيل</Txt>
      <Txt tone="success">
        {policy?.rural ? "عادي · حتى ٧٢ ساعة للريف" : "عادي · خلال ٤٨ ساعة"}
      </Txt>
      <Button
        variant={payer === "regular" ? "primary" : "secondary"}
        title={"عادي · " + formatMoney(q.total)}
        onPress={() => pick("regular")}
      />
      {eligible && policy ? (
        <Card>
          <Txt kind="heading" tone="brand">
            Express · أجرة التوصيل ×{policy.factor}
          </Txt>
          <Txt>
            اليوم خلال{" "}
            {policy.minutes % 60
              ? policy.minutes + " دقيقة"
              : policy.minutes / 60 + " ساعة"}{" "}
            من التسجيل، بعد قبول الكابتن وبشرط ردّ الزبون وتواجده.
          </Txt>
          <Row
            label="الأجرة السريعة"
            value={formatMoney(q.delivery_fee + delta)}
          />
          <Row label="فرق الاستعجال" value={formatMoney(delta)} />
          <Txt>من يتحمّل الفرق؟</Txt>
          <Button
            disabled={ad}
            variant={payer === "customer" ? "primary" : "secondary"}
            title={"من الزبون · يدفع " + formatMoney(q.total + delta)}
            onPress={() => pick("customer")}
          />
          {ad && (
            <Txt kind="small">سعر الإعلان ثابت. يمكن تحمّل الزيادة من ربحك.</Txt>
          )}
          <Button
            disabled={margin < delta}
            variant={payer === "profit" ? "primary" : "secondary"}
            title={"من ربحي · يدفع " + formatMoney(q.total)}
            onPress={() => pick("profit")}
          />
          {margin < delta && (
            <Txt tone="danger">
              ينقص ربحك {hide(delta - margin)} لتغطية الفرق.
            </Txt>
          )}
        </Card>
      ) : policy?.available ? (
        <Txt>الاستعجال متاح للدفع النقدي دون قسيمة أو إعفاء توصيل.</Txt>
      ) : null}
      {!allowed ? (
        <Txt tone="danger">
          تغيّرت جاهزية Express. اختاري العادي أو أعيدي المراجعة.
        </Txt>
      ) : (
        <>
          {settled && payer === "customer" && (
            <Txt>
              كان الإجمالي {formatMoney(q.total)} وأصبح {formatMoney(total)}.
              أبلغي الزبون بالسعر الجديد.
            </Txt>
          )}
          {settled && payer === "profit" && (
            <Txt>
              كان ربحك {hide(margin)} وأصبح {hide(profit)}. يدفع الزبون المبلغ
              نفسه.
            </Txt>
          )}
          <ValuePulse value={total}>
            <Row
              label="على الزبون شامل التوصيل"
              value={formatMoney(total)}
              tone="brand"
              strong
            />
          </ValuePulse>
          {settled && <PriceShare total={total} phone={phone} />}
          {policy && (
            <View
              style={{ flexDirection: "row", alignItems: "center", gap: 10 }}
            >
              <FlexSwitch
                value={whatsapp}
                onValueChange={consent}
                accessibilityLabel="موافقة الزبون على إشعارات واتساب"
              />
              <Txt style={{ flex: 1 }}>
                وافق الزبون على استلام رابط تأكيد الطلب عبر واتساب منّي أو من
                الكابتن أو النظام.
                {policy.messages
                  ? " عند غياب الموافقة يستخدم النظام رسالة SMS."
                  : ""}
              </Txt>
            </View>
          )}
          {settled && <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <FlexSwitch
              value={checked}
              onValueChange={approve}
              accessibilityLabel={"تأكيد المبلغ " + formatMoney(total)}
            />
            <Txt style={{ flex: 1 }}>
              {(payer === "profit" ? "أوافق على خصم الفرق من ربحي و" : "") +
                "أكّدت مع الزبون مبلغ " +
                formatMoney(total)}
            </Txt>
          </View>}
        </>
      )}
    </View>
  );
}
