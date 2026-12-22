import React, { useContext, useEffect, useState } from "react";
import { ActivityIndicator, Image, Pressable, StyleSheet, TextInput, View } from "react-native";
import { cooldown, readyText, type OrderReply } from "@naturecare/ui/src/orderConfirmation";
import { useOrderLink } from "@naturecare/ui/src/useOrderConfirmation";
import { api } from "../services/api";
import { countAr, PIECES } from "../domain/arabic";
import { money, ascii } from "../domain/model";
import {
  checkWatch,
  draftText,
  replyClock,
  timeline,
  validReminder,
  whatsappBlock,
  type ReplyMode,
  type ReplySummary,
  type WatchedOrder,
} from "../domain/customerReply";
import { Icon, Text, useTheme, UiContext } from "./primitives";
import { ReplyStamp } from "./ReplyStamp";

type PanelProps = {
  order: string;
  reply: OrderReply;
  info: ReplySummary;
  disabled?: boolean;
  mode: ReplyMode;
  icon: string;
  select: (mode: ReplyMode) => void;
  close: () => void;
};
type Content = Pick<PanelProps, "order" | "reply" | "info" | "disabled" | "select" | "close">;

function Note({
  children,
  icon = "info",
  success = false,
}: {
  children: React.ReactNode;
  icon?: string;
  success?: boolean;
}) {
  const { s, colors: c } = useTheme();
  const color = success ? c.green : c.muted;
  return (
    <View style={[s.row, styles.note, { backgroundColor: success ? c.successFill : c.bg }]}>
      <Icon name={icon} color={color} size={17} />
      <Text style={{ flex: 1, fontSize: 13.6, color }}>{children}</Text>
    </View>
  );
}
function Subtitle({ title, note }: { title: string; note: string }) {
  const { s, colors: c } = useTheme();
  return (
    <View style={[s.row, styles.between]}>
      <Text style={styles.label}>{title}</Text>
      <Text style={{ color: c.muted, fontSize: 12.7 }}>{note}</Text>
    </View>
  );
}
function Jump({ mode, select }: { mode: ReplyMode; select: Content["select"] }) {
  const { s, colors: c } = useTheme();
  const wa = mode === "whats",
    color = wa ? c.green : c.primary;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => select(mode)}
      testID={"reply-go-" + mode}
      style={({ pressed }) => [
        s.row,
        styles.jump,
        { flex: 1, backgroundColor: wa ? c.successFill : c.soft, opacity: pressed ? 0.72 : 1 },
      ]}
    >
      <Icon name={wa ? "wa" : mode === "log" ? "replyHistory" : "replyPage"} size={18} color={color} />
      <Text style={{ fontWeight: "700", color, fontSize: 14 }}>
        {wa ? "تأكيد واتساب" : mode === "log" ? "سجل المتابعة" : "صفحة الزبون"}
      </Text>
    </Pressable>
  );
}
function History({ info, reply, disabled, select }: Content) {
  const { s, colors: c } = useTheme();
  const events = timeline(reply);
  return (
    <>
      <Subtitle
        title={
          events.length && events.every((e) => !replyClock(e.at, true).includes("/")) ? "سجلّ اليوم" : "سجلّ المتابعة"
        }
        note="بتوقيت دمشق"
      />
      <View>
        {events.map(({ at, title, detail, icon }, i) => {
          const last = i === events.length - 1,
            good = icon === "checkc" || icon === "wa",
            bad = icon === "lock";
          return (
            <View
              key={i + "-" + at}
              style={[s.row, { alignItems: "flex-start", gap: 10, paddingBottom: last ? 0 : 18 }]}
            >
              {!last && (
                <View
                  style={{
                    position: "absolute",
                    right: 16,
                    width: 2,
                    top: 22,
                    bottom: -6,
                    backgroundColor: c.border,
                  }}
                />
              )}
              <View
                style={[
                  styles.center,
                  styles.dot,
                  { backgroundColor: good ? c.successFill : bad ? c.dangerFill : c.soft },
                ]}
              >
                <Icon name={icon} size={18} color={good ? c.green : bad ? c.red : c.primary} />
              </View>
              <View style={{ flex: 1, paddingTop: 4 }}>
                <Text style={{ fontSize: 14.4, fontWeight: "700" }}>{title}</Text>
                {!!detail && <Text style={{ fontSize: 13, color: c.muted }}>{detail}</Text>}
              </View>
              <Text style={{ paddingTop: 5, fontSize: 13.3, maxWidth: "41%", color: c.muted }}>
                {replyClock(at, true)}
              </Text>
            </View>
          );
        })}
        {!events.length && <Text style={s.muted}>لا توجد أحداث مسجّلة بعد.</Text>}
      </View>
      {!!readyText(reply) && <Note icon="replyHistory">{readyText(reply)}</Note>}
      {!reply.first_opened && !reply.last_opened && !reply.decision_at && reply.approval === "pending" && (
        <Note icon="replyPage">لا يُحتسب تجهيز الرسالة تأكيداً. يظهر الرد هنا عندما يردّ الزبون.</Note>
      )}
      <View style={s.row}>
        {!disabled && !whatsappBlock(reply, info.order) && <Jump mode="whats" select={select} />}
        <Jump mode="page" select={select} />
      </View>
    </>
  );
}

function WhatsApp({ order, info, reply, disabled, select, close }: Content) {
  const { colors: c, s } = useTheme();
  const { prefs } = useContext(UiContext);
  const { busy, open, problem } = useOrderLink(order, reply.revision);
  const [accepted, setAccepted] = useState(false);
  const [reason, setReason] = useState("");
  const [prepared, setPrepared] = useState(false);
  const [, refreshTimer] = useState(0);
  const recent = cooldown(reply, "whatsapp");
  useEffect(() => {
    if (!recent) return;
    const id = setTimeout(
      () => refreshTimer((n) => n + 1),
      Math.max(1, Date.parse(reply.cool_until!) - Date.now() + 1),
    );
    return () => clearTimeout(id);
  }, [recent, reply.cool_until]);
  const consent = reply.consent || accepted;
  const blocked = disabled
    ? "لا يمكن تجهيز رسالة الآن. تحقّق من الاتصال وتحديث الطلب."
    : whatsappBlock(reply, info.order);
  const eligible = !blocked && consent && (!recent || validReminder(reason)) && !busy;
  const recipient = ascii(info.order?.customer_phone ?? "");
  const phone = recipient
    .replace(/\D/g, "")
    .replace(/^(?:00)?963(?=9\d{8}$)/, "0");
  const caption =
    (phone.length >= 6 || (phone.length===4 && /[•*]/.test(recipient))) ? "\u200e" + phone.slice(0, 2) + "•• ••• •" + phone.slice(-2) + "\u200e" : "";
  // Keep the text identical to the server's draft. Only style its total.
  const preview = draftText(info).split(/([0-9][0-9,.]* ل\.س)/);
  const send = () => {
    if (!eligible) return;
    void open("whatsapp", async () => {
      const link = await api.confirmationLink(
        order,
        reply.revision,
        "whatsapp",
        consent,
        recent ? reason.trim() : undefined,
      );
      setPrepared(true);
      return link;
    });
  };
  if (blocked)
    return (
      <>
        <Note>{blocked}</Note>
        <View style={s.row}>
          <Jump mode="log" select={select} />
          <Jump mode="page" select={select} />
        </View>
      </>
    );
  return (
    <>
      <Subtitle title="معاينة الرسالة" note={caption} />
      <View style={[styles.bubble, { backgroundColor: c.successFill }]}>
        <Text style={{ fontSize: 14.2, lineHeight: 28 }}>
          {preview.map((part, i) => i % 2 === 0 ? part :
            <Text key={i} style={{fontWeight:"700",fontSize:14.2}}>{prefs.hideBalance ? "••••• ل.س" : part}</Text>)}
        </Text>
        <View style={[s.row, { gap: 6, marginTop: 7 }]}>
          <Icon name="replyPage" color={c.green} size={15} />
          <Text style={{ color: c.green, fontSize: 13.2, fontWeight: "700" }}>رابط الطلب الخاص بالزبون</Text>
        </View>
      </View>
      {prepared && !busy && !problem ? (
        <>
          <Note success icon="checkc">
            جُهّزت الرسالة. اضغط إرسال داخل واتساب. فتح المحادثة لا يؤكّد الطلب.
          </Note>
          <View style={s.row}>
            <Jump mode="log" select={select} />
            <Pressable
              accessibilityRole="button"
              onPress={close}
              style={[styles.jump, { flex: 1, backgroundColor: c.soft }]}
            >
              <Text style={[styles.label, { color: c.primary }]}>العودة للطلب</Text>
            </Pressable>
          </View>
        </>
      ) : (
        <>
          {recent && (
            <View style={{ gap: 4 }}>
              <Text style={styles.label}>سبب التذكير</Text>
              <Text style={{ fontSize: 13, color: c.muted }}>
                سبقت متابعة الطلب. انتظر حتى {replyClock(reply.cool_until, true)} أو اذكر السبب في 4 أحرف على الأقل.
              </Text>
              <TextInput
                testID={"customer-reason-" + order}
                accessibilityLabel="سبب التذكير"
                value={reason}
                onChangeText={setReason}
                maxLength={160}
                placeholder="مثلاً، طلب الزبون الرابط مجدداً"
                placeholderTextColor={c.muted}
                style={[styles.input, { backgroundColor: c.card, borderColor: c.field, color: c.text }]}
              />
            </View>
          )}
          {!reply.consent && (
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: accepted }}
              testID={"customer-consent-" + order}
              accessibilityLabel="وافق الزبون على استلام رابط الطلب عبر واتساب"
              disabled={!!busy}
              onPress={() => setAccepted((v) => !v)}
              style={[s.row, { minHeight: 48, gap: 9 }]}
            >
              <View
                style={[
                  styles.center,
                  styles.box,
                  { borderColor: accepted ? c.green : c.field, backgroundColor: accepted ? c.green : c.card },
                ]}
              >
                {accepted && <Icon name="check" size={16} color={c.card} />}
              </View>
              <Text style={{ flex: 1, fontSize: 14 }}>وافق الزبون على استلام رابط الطلب عبر واتساب.</Text>
            </Pressable>
          )}
          {!!problem && (
            <Text accessibilityRole="alert" style={{ color: c.red }}>
              {problem}
            </Text>
          )}
          <Pressable
            testID={"customer-wa-" + order}
            disabled={!eligible}
            accessibilityRole="button"
            accessibilityState={{ disabled: !eligible, busy: !!busy }}
            onPress={send}
            style={({ pressed }) => [
              styles.jump,
              s.row,
              { backgroundColor: eligible ? c.green : c.bg, opacity: pressed ? 0.75 : 1 },
            ]}
          >
            <Icon name="wa" color={eligible ? c.card : c.muted} size={21} />
            <Text style={{ fontSize: 15.4, color: eligible ? c.card : c.muted, fontWeight: "700" }}>
              {busy ? "جارٍ تجهيز الرسالة…" : "فتح واتساب"}
            </Text>
          </Pressable>
          <Text style={{ fontSize: 13, textAlign: "center", color: c.muted }}>
            الإرسال يدوي داخل واتساب. فتح المحادثة لا يؤكّد الطلب.
          </Text>
        </>
      )}
    </>
  );
}

function ItemImage({ product }: { product: WatchedOrder["products"][number] }) {
  const { colors: c } = useTheme();
  const [failed, setFailed] = useState(false);
  const url = product.thumb || product.image;
  const valid = url && typeof url === "string" && /^https:\/\/[^\s?#]+$/.test(url);
  return (
    <View style={[styles.center, styles.thumb, { backgroundColor: c.soft }]}>
      {url && valid && !failed ? (
        <Image
          source={{ uri: url }}
          resizeMode="contain"
          accessibilityLabel={product.name}
          onError={() => setFailed(true)}
          style={{ width: 46, height: 46 }}
        />
      ) : (
        <Icon name="box" />
      )}
    </View>
  );
}

function ReadOnlyPage({ order, info, reply, disabled }: Content) {
  const { s, colors: c } = useTheme();
  const { prefs } = useContext(UiContext);
  const { open, problem, busy } = useOrderLink(order, reply.revision);
  const [page, setPage] = useState<WatchedOrder>();
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const revision = reply.revision;
  const expected = info.number;
  const watch = () => api.confirmationLink(order, revision, "captain");
  useEffect(() => {
    if (disabled) return;
    let live = true;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    async function read() {
      try {
        const link = await api.confirmationLink(order, revision, "captain");
        if (!live) return;
        if (!("ticket" in link) || !link.ticket) throw new Error();
        const result = checkWatch(await api.watchedOrder(link.ticket), revision, expected);
        if (!live) return;
        setPage(result);
        timeout = setTimeout(
          () => {
            setPage(undefined);
            setError("انتهت جلسة المتابعة. افتح الصفحة مجدداً.");
          },
          Math.min(Math.max(0, Date.parse(result.until_at) - Date.now()), 1800000),
        );
      } catch {
        if (live) setError("تعذّر التحقق من نسخة الطلب الحالية. حدّث الطلب وحاول مجدداً.");
      }
    }
    void read();
    return () => {
      live = false;
      clearTimeout(timeout);
    };
  }, [order, revision, expected, disabled, retry]);
  const fmt = (v: number) => (prefs.hideBalance ? "•••••" : money(v, info.currency));
  if (disabled) return <Note>يتطلّب فتح صفحة الزبون اتصالاً بالإنترنت وطلباً متاحاً.</Note>;
  if (error)
    return (
      <>
        <Text accessibilityRole="alert" style={{ color: c.red }}>
          {error}
        </Text>
        <Pressable
          onPress={() => {
            setError("");
            setRetry((x) => x + 1);
          }}
          accessibilityRole="button"
          style={[styles.jump, { backgroundColor: c.soft }]}
        >
          <Text style={styles.label}>إعادة المحاولة</Text>
        </Pressable>
      </>
    );
  if (!page)
    return (
      <View style={[styles.center, { minHeight: 180, gap: 12 }]}>
        <ActivityIndicator color={c.primary} />
        <Text style={s.muted}>جارٍ فتح نسخة القراءة…</Text>
      </View>
    );
  const items = page.products;
  const orderView = info.order;
  // The watch endpoint intentionally has no item prices. Attach only an unambiguous
  // match from the captain's own current order, never by position in a list.
  const current = orderView && +orderView.total === +page.amount && orderView.order_items.length === items.length;
  const canSplit = current && +orderView.items_total + +orderView.delivery_fee === +page.amount;
  const pieces = items.reduce((n, item) => n + Number(item.qty), 0);
  return (
    <>
      <View style={[s.row, { justifyContent: "space-between" }]}>
        <Text style={styles.label}>نشاط الصفحة</Text>
        <Text style={{ color: c.muted, fontSize: 12.7 }}>بتوقيت دمشق</Text>
      </View>
      <View style={[s.row, styles.frame, { borderColor: c.border, gap: 0 }]}>
        {[reply.first_opened, reply.last_opened, reply.decision_at].map((at, i) => (
          <View
            key={i}
            style={[{ flex: 1, paddingHorizontal: 3 }, i > 0 && { borderRightWidth: 1, borderColor: c.border }]}
          >
            <Text style={{ fontSize: 12.8, textAlign: "center", color: c.muted }}>
              {["أول فتح", "آخر فتح", "الرد"][i]}
            </Text>
            <Text style={{ fontSize: 14.2, fontWeight: "700", textAlign: "center" }}>
              {replyClock(at, true) || "لم يُسجَّل"}
            </Text>
          </View>
        ))}
      </View>
      <View style={[styles.frame, { paddingHorizontal: 12, borderColor: c.border }]}>
        <Subtitle
          title="طلب الزبون"
          note={pieces === 1 ? "قطعة واحدة" : pieces === 2 ? "قطعتان" : pieces + (pieces <= 10 ? " قطع" : " قطعة")}
        />
        {items.map((item) => {
          const matches =
            current && items.filter((i) => i.name === item.name && i.qty === item.qty).length === 1
              ? orderView.order_items.filter(
                  (i) => i.products.name === item.name && Number(i.qty) === Number(item.qty),
                )
              : [];
          return (
            <View key={item.line} style={[s.row, { paddingVertical: 9 }]}>
              <ItemImage product={item} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: "700", fontSize: 14.2 }}>{item.name}</Text>
                <Text style={{ color: c.muted, fontSize: 12.4 }}>
                  {!item.image && !item.thumb ? "الصورة غير متاحة · " : ""}{countAr(item.qty, PIECES)}
                  {item.gift ? " · هدية" : ""}
                </Text>
              </View>
              {matches.length === 1 && (
                <Text style={{ fontWeight: "700", fontSize: 15 }}>{fmt(+matches[0].unit_price * item.qty)}</Text>
              )}
            </View>
          );
        })}
        {canSplit && (
          <View style={[s.row, styles.between, styles.divider, { borderColor: c.border, paddingBottom: 8 }]}>
            <Text style={{ fontSize: 13.6, color: c.muted }}>أجرة التوصيل</Text>
            <Text style={[styles.label, { color: c.muted }]}>{fmt(orderView.delivery_fee)}</Text>
          </View>
        )}
        <View style={[s.row, styles.between, styles.divider, { borderColor: c.border }]}>
          <Text style={[styles.label, { color: c.primary }]}>
            {page.paid ? "الإجمالي المدفوع" : "الإجمالي مع التوصيل"}
          </Text>
          <Text style={{ fontWeight: "700", color: c.primary, fontSize: 17 }}>{fmt(page.amount)}</Text>
        </View>
      </View>
      <Pressable
        testID={"customer-watch-" + order}
        accessibilityRole="link"
        disabled={!!busy}
        accessibilityLabel="فتح نسخة القراءة في المتصفّح. لا يُحتسب فتحك زيارة من الزبون."
        onPress={() => void open("captain", watch)}
        style={[s.row, styles.note, { backgroundColor: c.bg }]}
      >
        <Icon name="lock" size={17} color={c.muted} />
        <Text style={{ flex: 1, fontSize: 13.6, color: c.muted }}>
          {busy ? "جارٍ فتح المتابعة…" : "للقراءة فقط. فتحك للصفحة لا يُحتسب زيارة من الزبون، ولا يمكنك الردّ عنه."}
        </Text>
        <Icon name="external" size={16} color={c.primary} />
      </Pressable>
      {!!problem && (
        <Text accessibilityRole="alert" style={{ color: c.red }}>
          {problem}
        </Text>
      )}
    </>
  );
}

export function ReplyPanel(props: PanelProps) {
  const { mode, info, icon, reply } = props;
  const { colors: c, s } = useTheme();
  const { prefs } = useContext(UiContext);
  const wa = mode === "whats";
  return (
    <View style={{ gap: 13 }} testID={"customer-reply-actions-" + props.order}>
      <View style={[s.row, { flexWrap: "wrap" }]}>
        <View
          style={[
            styles.center,
            { backgroundColor: wa ? c.successFill : c.soft, width: 36, height: 36, borderRadius: 11 },
          ]}
        >
          <Icon name={icon} color={wa ? c.green : c.primary} size={22} />
        </View>
        {!!info.order?.customer_name && (
          <Text style={{ fontWeight: "700", maxWidth: "55%" }}>{info.order.customer_name}</Text>
        )}
        <Text style={{ color: c.muted, fontSize: 14 }}>#{info.number}</Text>
        <Text style={{ flexGrow: 1, color: c.muted, fontSize: 12.8 }}>{info.area || ""}</Text>
        {mode === "page" ? (
          <Text style={{ fontSize: 12.8, fontWeight: "700", color: c.primary }}>قراءة فقط</Text>
        ) : (
          <Text style={{ fontWeight: "700", fontSize: 18.4 }}>
            {prefs.hideBalance ? (
              "•••••"
            ) : (
              <>
                {money(info.total, "").trim()}
                <Text style={{ fontWeight: "700", fontSize: 13.1 }}>{"\u00a0" + (info.currency ?? "ل.س")}</Text>
              </>
            )}
          </Text>
        )}
      </View>
      <ReplyStamp reply={reply} panel />
      {mode === "log" ? (
        <History {...props} />
      ) : wa ? (
        <WhatsApp key={JSON.stringify([props.order, reply.revision, info.order?.customer_phone])} {...props} />
      ) : (
        <ReadOnlyPage key={JSON.stringify([props.order,reply.revision,props.disabled])} {...props} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: "center", justifyContent: "center" },
  dot: { width: 34, height: 34, borderRadius: 17 },
  label: { fontSize: 14.8, fontWeight: "700" },
  between: { justifyContent: "space-between", gap: 5, flexWrap: "wrap" },
  jump: { justifyContent: "center", alignItems: "center", borderRadius: 12, padding: 5, minHeight: 48 },
  note: { borderRadius: 12, paddingVertical: 10, paddingHorizontal: 12, alignItems: "flex-start" },
  bubble: { borderRadius: 16, borderTopRightRadius: 3, paddingHorizontal: 14, paddingVertical: 12 },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
    minHeight: 48,
    textAlign: "right",
    fontSize: 16,
  },
  box: { width: 21, height: 21, borderWidth: 1, borderRadius: 4 },
  thumb: { width: 46, height: 46, borderRadius: 11, overflow: "hidden" },
  frame: { paddingVertical: 12, borderWidth: 1, borderRadius: 14 },
  divider: { borderTopWidth: 1, paddingTop: 8 },
});
