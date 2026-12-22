import { server } from "../api";
import React, { useMemo, useState } from "react";
import { ActivityIndicator, Keyboard, ScrollView, View } from "react-native";
import { History, ListPlus, MessageCircle, ShoppingBag } from "lucide-react-native";
import { Button, Card, Field, Txt } from "../../design/kit";
import { usePalette } from "../../design/Theme";
import { productIndex } from "../storefront/options";
import { blankChoice, type CheckoutOptions } from "../storefront/checkoutOptions";
import { Companion } from "./Companion";
import { FollowupDesk, type Entry } from "./FollowupDesk";
import { newBook, sellable } from "./followup";
import { followupService } from "./followupService";
import { formatMoney } from "../../design/format";
import { Manual } from "./Manual";
import { Delivery, Destination, Line, Pick, ReviewCards } from "./SalesCards";
import { saleService } from "./saleService";
import { useSaleReview, type Desk } from "./useSaleReview";
import { available, ReviewProblem } from "./review";
import { empty, project, normalize, vocabulary, decodeSelection, type Selection, type Need } from "./message";

import { DayDesk } from "./DayDesk";
import { Chat, startChat } from "./Chat";
import { catalogSearch } from "./catalogSearch";
import type { Answer, Tool } from "./conversation";

export function SalesDesk(
  props: Desk & {
    conversation: boolean;
    scroll: React.RefObject<React.ComponentRef<typeof ScrollView> | null>;
  },
) {
  const { catalog, orders, plan, lab, context, hidden, sales, io = saleService, toTop } = props;
  const c = usePalette();
  const index = useMemo(() => productIndex(catalog), [catalog]);
  const products = useMemo(() => Array.from(index.values()), [index]);
  const known = useMemo(() => vocabulary(products), [products]);
  const session = useSaleReview(props, index);
  const { ready, stored, busy, status, note, task, balance, merged, result, reset } = session;
  const [entry, enter] = useState<Entry>();
  const [day, showDay] = useState(!!context.day);
  const [previous, report] = useState<Awaited<ReturnType<typeof io.repeat>>>([]);
  const delivered = orders.filter((o) => o.status === "delivered");
  const [remote, setRemote] = useState(false);
  const [thread, setThread] = useState(() => startChat(context));
  const search = useMemo(() => catalogSearch(index, catalog.categories), [index, catalog.categories]);
  function follow(gift = false, target?: Tool, reply?: Answer, suggestion?: Entry["suggestion"]) {
    void task(async () => {
      const a = await session.access();
      const board = await lab.board();
      const local = await lab.journal();
      const today =
        (a.reminder || target === "orders") && board.routes.orders.provider === "local"
          ? await followupService.today(lab).catch(() => undefined)
          : undefined;
      const giftOptions =
        gift && reply?.state.area && board.routes.sales.provider === "local"
          ? await io.options(reply.state.area)
          : undefined;
      const current = await session.access();
      if (target === "orders" && !today && board.routes.orders.provider === "local")
        throw new ReviewProblem("تعذّر فتح المتابعات. راجعي سجل الطلبات.");
      enter({
        privateChat: !!(props.conversation && current.conversation),
        suggestion,
        target,
        reply,
        giftOptions,
        board,
        book: local.book ?? newBook(),
        ephemeral: local.ephemeral,
        reminder: !!a.reminder,
        gift,
        today,
      });
      showDay(false);
      toTop();
    });
  }
  const [record, setRecord] = useState(context);
  const [s, setS] = useState<Selection>(empty);
  const [mode, setMode] = useState<"chat" | "home" | "message" | "edit" | "history" | "review" | "manual">(
    "chat",
  );
  const [message, setMessage] = useState("");
  const [quiet, setQuiet] = useState(false);
  const [choice, setChoice] = useState(blankChoice);
  const [options, setOptions] = useState<CheckoutOptions | null>(null);
  const [history, setHistory] = useState<string[]>([]);
  const [remove, setRemove] = useState(false);
  const [resuming, setResuming] = useState(false);
  const [beforeHistory, setBeforeHistory] = useState(mode);
  const [orderLimit, setOrderLimit] = useState(6);
  const row = orders.find((o) => o.id === record.order);
  const product = record.product ? index.get(record.product) : null;
  const begin = (next: Selection) => {
    if (next.intent !== s.intent) session.endInquiry();
    if (next.area !== s.area) {
      setOptions(null);
      setChoice(blankChoice());
      session.separate();
    }
    report([]);
    setS(next);
    reset();
    setMode("edit");
    setMessage("");
    Keyboard.dismiss();
    toTop();
  };
  const blank = () => {
    session.endInquiry();
    begin(empty());
    setRecord({});
    setMode("chat");
    setRemote(false);
    setThread(startChat());
    setResuming(false);
    setRemove(false);
  };
  const lineForId = (id: string, qty = 1) => {
    const p = index.get(id);
    return { term: p ? normalize(p.name).split(" ")[0].replace(/^ال/, "") : "", id: p?.id, qty, hints: [] };
  };
  async function repeat(id: string) {
    await session.access();
    const lines = await io.repeat(id, lab);
    await session.access();
    const ready = lines.filter((x) => {
      const p = index.get(x.id);
      return p && sellable(p);
    });
    if (!ready.length) throw new ReviewProblem("العبوات السابقة ما عادت متاحة. اختاري من المعرض.");
    const quantities = new Map<string, number>();
    for (const row of ready) quantities.set(row.id, (quantities.get(row.id) ?? 0) + row.qty);
    begin({ ...empty(), lines: [...quantities].map(([key, qty]) => lineForId(key, qty)) });
    report(lines);
    setRecord({ order: id });
  }
  function understand() {
    const base = product && !s.lines.length ? { ...s, lines: [lineForId(product.id)] } : s;
    const projected = project(message, base, known, catalog.provinces, catalog.areas);
    begin(projected);
  }
  function edit(i: number, update?: Need) {
    reset();
    setS({
      ...s,
      lines: update ? s.lines.map((l, n) => (n === i ? update : l)) : s.lines.filter((_, n) => n !== i),
    });
  }
  const add = () => {
    reset();
    const source = ["ask", "buy"].includes(s.intent) ? s : { ...empty(), intent: "ask" as const };
    setS({ ...source, lines: [...source.lines, { term: "", qty: 1, hints: [] }] });
    setMode("edit");
  };
  const complete =
    !!s.lines.length &&
    s.lines.every((l) => {
      const p = l.id && index.get(l.id);
      return p && available(p) && !l.unit && l.qty > 0;
    });
  const selectedArea = catalog.areas.find((a) => a.id === s.area && a.province_id === s.province);
  const extra = { ...s, lines: s.lines.map((l, i) => (i === 0 ? { ...l, qty: l.qty + 1 } : l)) };
  const needsMerge = !!session.existing && !session.problem && s.intent === "buy";
  const conflict = !!(
    (sales.province && sales.province !== s.province) ||
    (sales.area && sales.area !== s.area)
  );
  const paused = status !== "idle";
  const locked = stored && !resuming && !(s.intent === "ask" && mode !== "home");
  const viewed = mode === "review" && !!result && !session.stale && !hidden && !paused;
  const reduced = quiet || props.reduced;
  if (!ready || !balance) return <ActivityIndicator color={c.brand} accessibilityLabel="عم راجع الرصيد" />;
  const renew = new Date(balance.renewsAt).toLocaleString("ar-SY", {
    timeZone: "Asia/Damascus",
    day: "numeric",
    month: "long",
    hour: "numeric",
    minute: "2-digit",
  });
  function showHistory() {
    void task(async () => {
      const usage = await lab.usage();
      if (!usage.ok) throw Error();
      setHistory(
        usage.items
          .filter((i) => i.skill === "sale.prepare")
          .map((i) => {
            const state =
              i.state === "succeeded"
                ? "تم التحضير"
                : i.state === "expired" || i.state === "released"
                  ? "بلا خصم"
                  : "بانتظار التحقق";
            return state + " · " + i.units + " وحدة · " + new Date(i.startedAt).toLocaleDateString("ar-SY");
          }),
      );
      setBeforeHistory(mode);
      setMode("history");
      toTop();
    });
  }
  const showStore = () =>
    stored && (
      <Card style={{ gap: 8 }}>
        <Txt kind="heading">مسودة محفوظة · نسخة {stored.revision}</Txt>
        <Txt tone="soft" kind="small">
          محفوظة لهالحساب عالجهاز. السعر والتوفّر بدّن فحص جديد.
        </Txt>
        {!paused && (
          <Button
            title="كمّلي المسودة"
            onPress={() =>
              void task(async () => {
                await session.access();
                enter(undefined);
                begin(decodeSelection(stored.text, index, catalog.areas));
                setRecord({});
                setResuming(true);
              })
            }
          />
        )}
        {(!paused || status === "claimed") &&
          (!remove ? (
            <Button title="احذفي المسودة" variant="ghost" onPress={() => setRemove(true)} />
          ) : (
            <>
              <Txt>بتأكدي حذف المسودة من هالجهاز؟ السلة ما بتتغيّر.</Txt>
              <Button title="تأكيد الحذف" variant="danger" onPress={() => void session.discard(blank)} />
              <Button title="تراجُع" variant="ghost" onPress={() => setRemove(false)} />
            </>
          ))}
      </Card>
    );
  const assistantCase = () => {
    switch (s.intent) {
      case "medical":
        return (
          <>
            <Txt>
              ما فيني حدّد إذا المنتج بيناسب حالتك الصحية. راجعي طبيب أو صيدلي، وفينا نشوف معلومات العبوة
              المعتمدة بالمعرض.
            </Txt>
            <Button title="افتحي المعرض" onPress={props.openProducts} />
          </>
        );
      case "manual":
        return (
          <>
            <Txt>ما قدرت أحدّد المطلوب بأمان. اختاري العبوة والعدد بنفسك.</Txt>
            <Button
              title="تحديد يدوي"
              onPress={() =>
                begin({
                  ...empty(),
                  lines: s.lines.length ? s.lines : [{ term: "", qty: 1, hints: [] }],
                  intent: "ask",
                })
              }
            />
            <Manual {...props} />
          </>
        );
      case "repeat":
        return (
          <>
            <Txt>اختاري من طلباتك. رح آخد المنتجات والعدد بس، ومنراجع أسعار اليوم.</Txt>
            {delivered.slice(0, orderLimit).map((o) => (
              <Pick key={o.id} title={"طلب " + o.order_no} onPress={() => void task(() => repeat(o.id))} />
            ))}
            {delivered.length > orderLimit && (
              <Button title="عرض أقدم" variant="secondary" onPress={() => setOrderLimit((n) => n + 6)} />
            )}
            {!delivered.length && <Txt>ما في طلبات مسلّمة ظاهرة بهالحساب.</Txt>}
          </>
        );
      case "alternative": {
        const chosen = product ?? index.get(s.lines[0]?.id || "");
        const alternatives = chosen?.alternatives
          ?.map((id) => index.get(id))
          .filter((p) => !!p && available(p) && p.price < chosen.price);
        return (
          <>
            <Txt>
              {alternatives?.length
                ? "بدائل معتمدة بسعر شركة أقل. سعر الزبونة منراجعه بعد الاختيار."
                : "ما لقيت بديل أرخص معتمد لهالعبوة."}
            </Txt>
            {alternatives?.map(
              (p) =>
                p && (
                  <Pick
                    key={p.id}
                    title={p.name}
                    onPress={() => begin({ ...s, intent: "ask", lines: [lineForId(p.id)] })}
                  />
                ),
            )}
            <Button title="رجوع للمعرض" onPress={props.openProducts} />
          </>
        );
      }
      case "budget":
        return (
          <>
            <Txt>شو الميزانية مع التوصيل ولوين بدنا نبعتها؟ اختاري هديتك ومنحسبها مع الأجرة.</Txt>
            <Button title="هدايا محسوبة مع التوصيل" onPress={() => follow(true)} />
            <Button
              title="اختاري هدية يدوياً"
              onPress={() => begin({ ...s, intent: "ask", lines: [{ term: "", qty: 1, hints: [] }] })}
            />
          </>
        );
      default:
        return null;
    }
  };
  const backToChat = () => {
    enter(undefined);
    showDay(false);
    setMode("chat");
    setMessage("");
    session.setNote("");
  };
  const open = (tool: Tool, r?: Answer, suggestion?: Entry["suggestion"]) => {
    if (tool === "day") {
      showDay(true);
      toTop();
      return;
    }
    if (tool === "history") return showHistory();
    if (tool === "home") {
      setMode("home");
      return;
    }
    if (tool === "repeat") return begin({ ...empty(), intent: "repeat" });
    if (tool === "pricing") {
      if(!r?.proposal)return props.openPricing("help");
      const proposal=r.proposal;
      void task(async()=>{
        const a=await session.access();
        const board=await lab.board();
        if (!a.conversation || board.routes.sales.provider!=="local" || hidden)
          throw new ReviewProblem("تغيّر الإذن. راجعي التسعير من المعرض.");
        props.openPricing("help",proposal);
      });
      return;
    }
    if (tool === "wallet") return props.visit("wallet");
    if (tool === "quote" && r?.state.focus)
      return begin({ ...empty(), intent: "ask", lines: [lineForId(r.state.focus)] });
    follow(tool === "gift", tool, r, suggestion);
  };
  if (mode === "chat" && !day && !entry && !hidden && !paused)
    return (
      <Chat
        offered={props.conversation}
        remote={remote}
        onRemote={setRemote}
        desk={props}
        session={session}
        env={{ index, catalog, search, known, orders, warda: plan === "warda" && props.supervisor }}
        thread={thread}
        setThread={setThread}
        open={open}
        review={(next) => {
          if (stored && !resuming) {
            session.setNote("عندك مسودة محفوظة. راجعيها أول شي من السجل.");
            return;
          }
          setRecord({});
          begin(next);
        }}
        reset={blank}
      />
    );
  const wrap = (children: React.ReactNode) => (
    <ScrollView
      ref={props.scroll}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={{ padding: 14, gap: 12, paddingBottom: 48 }}
    >
      {!hidden && !paused && (
        <Button title="رجوع للمحادثة" variant="secondary" disabled={busy} onPress={backToChat} />
      )}
      {children}
    </ScrollView>
  );
  if (day && !hidden && !paused)
    return wrap(
      <DayDesk
        key={props.dayStamp}
        {...props}
        working={busy}
        warning={note}
        shortcut={(x) => follow(false, x)}
        back={() => {
          showDay(false);
          toTop();
        }}
      />,
    );
  if (entry && !hidden && !paused)
    return wrap(
      <FollowupDesk
        initial={entry}
        desk={{
          ...props,
          context: entry.reply
            ? { product: entry.reply.state.focus, order: entry.reply.state.order }
            : record,
        }}
        index={index}
        session={session}
        back={() => {
          enter(undefined);
          toTop();
        }}
        draft={showStore()}
        start={(next) => {
          if (stored && !resuming && next.intent !== "ask") {
            session.setNote("عندك مسودة محفوظة. كمّليها أول شي.");
            return;
          }
          enter(undefined);
          begin(next);
        }}
      />,
    );
  const special = assistantCase();
  const viewHistory = mode === "history";
  return wrap(
    <>
      <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        <View style={{ flex: 1, minWidth: 138 }}>
          <Txt kind="body" tone="brand">
            {balance.remaining} من {balance.allowance} وحدة · {plan === "zahra" ? "يومي" : "شهري"}
          </Txt>
          <Txt tone="soft" kind="small">
            التجديد {renew} · دمشق
          </Txt>
        </View>
        <Button
          icon={History}
          title={viewHistory ? "رجوع" : "السجل"}
          variant="ghost"
          disabled={busy}
          onPress={viewHistory ? () => setMode(beforeHistory) : showHistory}
        />
      </View>
      <Companion
        plan={plan}
        name={props.name}
        supervisor={props.supervisor}
        reduced={reduced}
        mood={busy ? "working" : viewed ? "done" : mode === "home" ? "hello" : "clarify"}
      />
      {mode === "home" && !hidden && !paused && !busy && (
        <>
          <Pick
            icon={MessageCircle}
            title="خطوة اليوم · ودّيني"
            sub="راجعي أولوياتك واضبطي المبادرة على الرئيسية"
            onPress={() => {
              showDay(true);
              toTop();
            }}
          />
          <Pick
            icon={ListPlus}
            title="البيع والمتابعة"
            sub="خطوة اليوم، الهدايا، ردود الزبائن ومحادثاتي"
            onPress={() => follow()}
          />
        </>
      )}
      {(mode === "edit" || viewed) && !hidden && !!previous.length && (
        <Card style={{ gap: 7 }}>
          <Txt tone="brand">مسودة جديدة بدون عنوان أو دفعة سابقة. هدايا اليوم حسب عروض اليوم.</Txt>
          {previous.map((line, i) => {
            const unit = index.get(line.id);
            const latest = viewed
              ? result?.q.items.find((item) => item.product_id === line.id && item.unit_price > 0)
              : undefined;
            return (
              <Txt key={i}>
                {line.name} ·{" "}
                {!unit || !sellable(unit)
                  ? "غير متاحة، ما أضفتها"
                  : "سابقاً " +
                    formatMoney(line.price) +
                    (latest
                      ? latest.unit_price === line.price
                        ? " · نفس السعر"
                        : " · تغيّر إلى " + formatMoney(latest.unit_price)
                      : " للقطعة")}
              </Txt>
            );
          })}
        </Card>
      )}
      {!!note && (
        <Txt accessibilityLiveRegion="polite" tone="brand">
          {note}
        </Txt>
      )}
      <View style={{ gap: 12 }} pointerEvents={busy ? "none" : "auto"} accessibilityElementsHidden={busy}>
        {busy ? (
          <ActivityIndicator accessibilityLabel="عم راجع النتائج" color={c.brand} />
        ) : viewHistory ? (
          <Card style={{ gap: 10 }}>
            <Txt kind="heading">سجل التحضير</Txt>
            {history.length ? (
              history.map((line, i) => <Txt key={i}>{line}</Txt>)
            ) : (
              <Txt>ما في عمليات تحضير حديثة.</Txt>
            )}
            {showStore()}
            <Button
              title="سحب الموافقة ومسح مواضيع المتابعة والتفضيلات"
              variant="secondary"
              onPress={() =>
                void task(async () => {
                  await session.access();
                  await lab.journal(null);
                  const answer = await lab.permission("revoke", "assistant");
                  if (!answer.ok) throw Error();
                  props.onClose();
                })
              }
            />
          </Card>
        ) : paused ? (
          <>
            <Txt>
              {status === "claimed"
                ? "سُجّلت محاولة نقل للسلة. تأكدي من السلة قبل أي تعديل. ما رح أضيفها مرة تانية."
                : "ما تأكّدت من آخر عملية. نفحص الإيصال قبل أي محاولة."}
            </Txt>
            {status !== "claimed" && (
              <Button title="تحقّقي من الإيصال" onPress={() => void session.recover()} />
            )}
            {status === "claimed" && showStore()}
            <Manual {...props} />
          </>
        ) : hidden ? (
          <>
            <Txt>المبالغ مخفية أو المحفظة مقفلة. افتحيها من إعدادات الحساب قبل مراجعة الأسعار.</Txt>
            <Button title="راجعي كشف المحفظة المحمي" onPress={() => props.visit("wallet")} />
            <Button title="تابعي طلب قبض" variant="secondary" onPress={() => props.visit("pickups")} />
            <Manual {...props} />
          </>
        ) : locked ? (
          <>
            {showStore()}
            <Manual {...props} />
          </>
        ) : (
          <>
            {(!!product || !!row) && (
              <Pick
                title={product?.name ?? "طلب " + row?.order_no}
                sub="اضغطي لإزالة السياق"
                onPress={() => {
                  setRecord({});
                  begin(empty());
                  setMode("home");
                }}
              />
            )}
            {!session.enough && (
              <>
                <Txt>رصيد التحضير ما بيكفي. فيكي تكمّلي بالبحث والسلة بدون خصم.</Txt>
                <Manual {...props} />
              </>
            )}
            {mode === "home" && (
              <>
                {product && (
                  <Button
                    title="تحقّقي من سعر هالعبوة"
                    onPress={() => begin({ ...empty(), intent: "ask", lines: [lineForId(product.id)] })}
                  />
                )}
                {row?.status === "delivered" && (
                  <Button title="راجعي منتجات هالطلب" onPress={() => void task(() => repeat(row.id))} />
                )}
                <Pick
                  icon={MessageCircle}
                  title="جهّزي طلب من رسالة"
                  sub="منراجع شو فهمت قبل الحساب"
                  onPress={() => setMode("message")}
                />
                <Pick
                  icon={ShoppingBag}
                  title="ساعديني أبيع"
                  sub="اختاري المنتج واسألي عن السعر والتوفّر"
                  onPress={() =>
                    begin({ ...empty(), intent: "ask", lines: [{ term: "", qty: 1, hints: [] }] })
                  }
                />
                <Pick
                  icon={History}
                  title="متل طلب سابق"
                  sub="المنتجات فقط، بأسعار اليوم"
                  onPress={() => begin({ ...empty(), intent: "repeat" })}
                />
              </>
            )}
            {mode === "manual" ? (
              <Manual {...props} />
            ) : viewed && result ? (
              <>
                <ReviewCards
                  result={result}
                  diff={session.diff}
                  merged={!!merged}
                  reply={session.reply}
                  setReply={session.setReply}
                  comparison={session.comparison}
                  extra={s.lines.length === 1 ? () => void session.compare(extra, choice) : undefined}
                  applyExtra={() => begin(extra)}
                  onCopy={() => void session.confirm("copy", s, choice)}
                />
                {s.express && !result.expressOption && (
                  <Txt>إكسبريس مو مؤكّد بهالمنطقة. الحساب للتوصيل المتاح فقط.</Txt>
                )}
                {s.intent === "ask" ? (
                  <Txt>هالطلب استفسار بس. ما في إضافة للسلة.</Txt>
                ) : session.problem ? (
                  <Txt>{session.problem}</Txt>
                ) : needsMerge && !merged ? (
                  <Txt>المسودة منفصلة. ارجعي للتفاصيل إذا حبيتي تدمجيها.</Txt>
                ) : (
                  <Button
                    icon={ShoppingBag}
                    title={merged ? "أكّدي الدمج وروحي للسلة" : "أكّدي النقل للسلة"}
                    onPress={() => void session.confirm("transfer", s, choice)}
                  />
                )}
                <Txt kind="small" tone="soft">
                  النقل للسلة ما بيثبّت الطلب. بتكمّلي البيانات والتأكيد من شاشة الطلب العادية.
                </Txt>
                <Button title="تعديل ومراجعة" variant="secondary" onPress={() => begin(s)} />
                <Button
                  title={s.intent === "ask" ? "إنهاء الاستفسار" : "خليها لوقت تاني"}
                  variant="ghost"
                  onPress={props.onClose}
                />
              </>
            ) : (
              <>
                {session.stale && <Txt>تغيّرت السلة. راجعي التفاصيل مرة تانية.</Txt>}
                {mode !== "home" &&
                  mode !== "message" &&
                  (special ?? (
                    <>
                      <Card tone="gold" style={{ gap: 6 }}>
                        <Txt kind="heading">{s.intent === "ask" ? "استفسار فقط" : "هيك فهمت الرسالة"}</Txt>
                        <Txt>
                          {s.lines
                            .map(
                              (l) =>
                                ((l.id && index.get(l.id)?.name) ||
                                  [l.term, ...l.hints].join(" ").trim() ||
                                  "عبوة بحاجة لتحديد") +
                                " × " +
                                l.qty,
                            )
                            .join("، ") || "حدّدي المنتج"}
                          {selectedArea ? " · " + selectedArea.name : " · المنطقة ناقصة"}
                        </Txt>
                        <Txt kind="small">بدون اسم أو رقم أو تفاصيل عنوان. أكّدي كل عبوة من المعرض.</Txt>
                      </Card>
                      {s.lines.map((l, i) => (
                        <Line
                          key={i + "-" + l.term}
                          line={l}
                          products={products}
                          index={index}
                          edit={(next) => edit(i, next)}
                          remove={() => edit(i)}
                        />
                      ))}
                      <Button
                        icon={ListPlus}
                        title="أضيفي منتج"
                        variant="secondary"
                        onPress={add}
                        disabled={s.lines.length >= 50}
                      />
                      <Destination
                        areas={catalog.areas}
                        provinces={catalog.provinces}
                        area={selectedArea?.id || ""}
                        choose={(a) => {
                          reset();
                          session.separate();
                          setChoice(blankChoice());
                          setOptions(null);
                          setS({ ...s, area: a?.id || "", province: a?.province_id || "" });
                        }}
                      />
                      {!!session.problem && <Txt>{session.problem}</Txt>}
                      {needsMerge && (
                        <Card style={{ gap: 8 }}>
                          <Txt kind="heading">السلة الحالية منفصلة</Txt>
                          {sales.cart.map((i) => (
                            <Txt key={i.product_id}>
                              {index.get(i.product_id)?.name || "منتج سابق"} × {i.qty}
                            </Txt>
                          ))}
                          <Txt>
                            تأكّدي إنها لنفس الزبونة. دمج الكميات بيحافظ على بياناتها وربح البنود الموجودة.
                          </Txt>
                          {conflict ? (
                            <Txt tone="warning">وجهة السلة مختلفة. ما في دمج.</Txt>
                          ) : (
                            <Button
                              title={merged ? "تراجعي عن الدمج" : "نفس الزبونة · عايني الدمج"}
                              variant="secondary"
                              onPress={session.merge}
                            />
                          )}
                        </Card>
                      )}
                      {complete && !!selectedArea && (
                        <>
                          {!options ? (
                            <Button
                              title="شوفي طرق التوصيل والدفع"
                              onPress={() =>
                                void task(async () => {
                                  await session.access();
                                  const opts = await io.options(s.area);
                                  await session.access();
                                  if (!opts)
                                    throw new ReviewProblem("ما وصل تأكيد طرق التوصيل. جرّبي من جديد.");
                                  setOptions(opts);
                                })
                              }
                            />
                          ) : (
                            <>
                              <Delivery
                                options={options}
                                choice={choice}
                                change={(next) => {
                                  reset();
                                  setChoice(next);
                                }}
                              />
                              <Button
                                title={
                                  session.paid
                                    ? "أعيدي الحساب بلا خصم"
                                    : "راجعي السعر والتوفّر · " + session.cost + " وحدة"
                                }
                                disabled={!session.enough}
                                onPress={() => {
                                  setResuming(true);
                                  setMode("review");
                                  void session.quote(s, choice);
                                }}
                              />
                              <Button
                                variant="ghost"
                                title="تحديث خيارات المنطقة"
                                onPress={() => {
                                  setOptions(null);
                                  reset();
                                }}
                              />
                            </>
                          )}
                          {s.intent === "buy" && (
                            <Button
                              title="احفظيها منفصلة"
                              variant="secondary"
                              onPress={() => {
                                setResuming(true);
                                void session.keep(s);
                              }}
                            />
                          )}
                        </>
                      )}
                    </>
                  ))}
                <Card style={{ gap: 10 }}>
                  <Field
                    label={mode === "home" || mode === "message" ? "رسالة الزبونة" : "صححيلي أو اسأليني"}
                    glow
                    multiline
                    maxLength={1200}
                    value={message}
                    onChangeText={setMessage}
                    placeholder="بدي غسولين ومرطّب للمزّة…"
                    autoCorrect={false}
                    autoComplete="off"
                  />
                  <Txt kind="small" tone="soft">
                    اكتبي أو الصقي بنفسك. النص بينفهم عالجهاز وبيتمسح بعد المعاينة.{" "}
                    {server.production ? "احذفي الاسم والرقم والعنوان قبل اللصق." : "استخدمي بيانات تجريبية."}
                  </Txt>
                  <Button
                    icon={MessageCircle}
                    title="ورجيني شو فهمتي"
                    disabled={!message.trim()}
                    onPress={understand}
                  />
                  <Button
                    title="اختيار يدوي"
                    variant="ghost"
                    onPress={() => {
                      setMessage("");
                      add();
                    }}
                  />
                </Card>
                <Txt kind="small" tone="soft">
                  المعاينة والتصحيحات بلا خصم. أول حساب ناجح للمسودة بيستهلك {session.cost} وحدة استخدام. ما
                  في دفع حقيقي.
                </Txt>
              </>
            )}
            {mode !== "home" && <Button title="بداية جديدة" variant="ghost" onPress={blank} />}
            {mode !== "manual" && (
              <Button
                title="كمّلي بدون مساعدة"
                variant="ghost"
                onPress={() => {
                  setMessage("");
                  setMode("manual");
                }}
              />
            )}
          </>
        )}
        {!busy && !props.reduced && (
          <Button
            title={quiet ? "تشغيل الحركة" : "إيقاف الحركة"}
            variant="ghost"
            onPress={() => setQuiet(!quiet)}
          />
        )}
      </View>
    </>,
  );
}
