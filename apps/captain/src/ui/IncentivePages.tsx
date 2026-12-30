// The pages of «حوافز التوصيل» (the approved design, 29 December 2026): what lifts him now, not a board of figures. The cycle that runs, with his
// ratio between the tiers of his own plan; a cycle that ended and what became of its amount; the try «لو سلّمت المتأخر»; and before any of it, how it works.
import React, { useEffect, useState } from "react";
import { Animated, Easing, Platform, View, useWindowDimensions } from "react-native";
import { Amount, DayFlower, L, LeafButton, MoneyLead, Note, Quantity, Row, Rows, Section, Story, SumPanel, WordLink, isBig, landRun, leaf, useDew, useLeaf, useLetters, useOnLeaf, usePageWidth, useReduceMotion } from "@naturecare/ui";
import { countAr, ORDERS } from "../domain/arabic";
import { date } from "../domain/model";
import { cycleSpan, dayName, percent, tierPays, type IncentiveHome, type IncentiveSummary, type ItemClass, type OrdersGroup, type Tier } from "../domain/incentives";
import { CUSTODY, afterLate, cycleLead, daysLeft, ordersIn, trackAt, trackMarks, untilNext } from "../domain/incentive-track";
import { MoneyWindow, moment, type Say } from "./MoneyKit";

const native = Platform.OS !== "web", rtlRow = { flexDirection: "row-reverse" } as const;
const ltr = (text: string) => "\u2066" + text + "\u2069";

/** His ratio between the marks of the tiers; `ghost` is where it would stand after what he tries. */
export function TierTrack({ tiers, ratio, ghost, testID }: { tiers: Tier[]; ratio: number | null; ghost?: number | null; testID?: string }) {
  const c = useLeaf(), dew = useDew(), onLeaf = useOnLeaf(), reduced = useReduceMotion(), { width } = useWindowDimensions(), big = isBig(useLetters()) || width <= 330;
  const marks = trackMarks(tiers), at = trackAt(ratio, tiers), to = ghost == null ? 0 : trackAt(ghost, tiers), [reach] = useState(() => new Animated.Value(to));
  // What he tries grows on the track; lost, it stands where it belongs.
  useEffect(() => {
    if (reduced) { reach.setValue(to); return; }
    return landRun(Animated.timing(reach, { toValue: to, duration: 320, easing: Easing.bezier(0.23, 1, 0.32, 1), useNativeDriver: native, isInteraction: false }), () => reach.setValue(to), 320);
  }, [to, reduced, reach]);
  const high = onLeaf ? 10 : 14, fill = onLeaf ? c.ivory : c.action, ink = onLeaf ? "#FFFFFF" : c.text, quiet = onLeaf ? dew.soft : c.muted;
  const bar = { position: "absolute", top: 0, bottom: 0, left: 0, right: 0, transformOrigin: "right" } as const;
  return (
    <View testID={testID} accessible accessibilityRole="image" accessibilityLabel={`نسبتك ${ratio == null ? "لم تبدأ" : percent(Math.floor(ratio * 1000) / 10)}${ghost == null ? "" : `، وتصير ${percent(Math.floor(ghost * 1000) / 10)}`}. الباقات: ${tiers.map((t) => `${t.name} من ${percent(t.min_percent)}`).join("، ")}`} style={{ height: big ? 58 : 72, marginTop: 18, marginHorizontal: 5 }}>
      <View style={{ position: "absolute", top: 7, left: 0, right: 0, height: high, borderRadius: high / 2, overflow: "hidden", backgroundColor: onLeaf ? "rgba(255,255,255,0.18)" : c.tint }}>
        <Animated.View style={[bar, { backgroundColor: onLeaf ? c.gold : c.accent, opacity: onLeaf ? 0.6 : 1, transform: [{ scaleX: reach }] }]} />
        <View style={[bar, { backgroundColor: fill, transform: [{ scaleX: at ? Math.max(0.02, at) : 0 }] }]} />
      </View>
      {marks.map((m, i) => {
        const on = at >= m.at - 1e-6, last = i === marks.length - 1 && marks.length > 1;
        return (
          <React.Fragment key={m.key}>
            <View pointerEvents="none" style={[{ position: "absolute", top: 1, right: `${m.at * 100}%`, marginRight: -13, width: 26, height: 25, backgroundColor: on ? fill : onLeaf ? "#2F6A45" : c.bg, boxShadow: on ? undefined : `inset 0px 0px 0px 2px ${onLeaf ? "rgba(255,255,255,0.5)" : c.field}` }, leaf("dot")]} />
            <View pointerEvents="none" style={[{ position: "absolute", top: 30, width: 76, alignItems: "center" }, last ? { left: -10 } : { right: `${m.at * 100}%`, marginRight: -38 }]}>
              <L size={13} weight={700} color={ink} style={{ writingDirection: "ltr" }} maxFontSizeMultiplier={1.3}>{percent(m.percent)}</L>
              {!big && <L size={12} color={quiet} numberOfLines={1} maxFontSizeMultiplier={1.1}>{m.name}</L>}
            </View>
          </React.Fragment>
        );
      })}
    </View>
  );
}

/** What the leaf says while a cycle runs: his tier, how many of how many, and how long is left. */
export function CycleLead({ sm, tiers, ends, now }: { sm: IncentiveSummary; tiers: Tier[]; ends: string; now: number }) {
  const dew = useDew(), room = usePageWidth(), letters = useLetters(), none = !sm.denominator, next = untilNext(sm), big = isBig(letters);
  const word = none ? "لا طلبات بعد" : sm.tier ? sm.tier.name : percent(sm.ratio_display), flower = big ? 0 : Math.min(108, room * 0.28), size = Math.min(56, (room - flower - 14) / (word.length * (none ? 0.56 : 0.17 + 2.85 / word.length) * letters));
  return (
    <View testID="incentive-hero" style={{ paddingTop: 6 }}>
      <View style={[rtlRow, { gap: 12, alignItems: "center" }]}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <L size={17} color={dew.soft}>{none ? "بدأت دورتك" : sm.tier ? "أنت في الباقة" : "لم تبلغ باقة بعد"}</L>
          <L testID="incentive-title" accessibilityRole="header" accessibilityLabel={sm.tier ? "الباقة " + sm.tier.name : word} size={size} weight={800} color="#FFFFFF" style={{ lineHeight: undefined, writingDirection: sm.tier || none ? "rtl" : "ltr" }} numberOfLines={1}>{word}</L>
        </View>
        {!!flower && <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants"><DayFlower lit={none ? 0 : Math.max(1, Math.min(24, Math.round((((sm.ratio ?? 0) * 100 - 60) / 40) * 24)))} size={flower} pale /></View>}
      </View>
      <L color={dew.soft} style={{ marginTop: 4 }}>
        {none ? "تبدأ نسبتك مع أول طلب توصيل يدخل الحساب. " : <>سُلّم <L weight={700} color="#FFFFFF">{sm.delivered}</L> من {ordersIn(sm.denominator)}، أي <L testID="incentive-ratio" weight={700} color="#FFFFFF">{ltr(percent(sm.ratio_display))}</L>. </>}{daysLeft(ends, now)}.
      </L>
      <TierTrack tiers={tiers} ratio={sm.ratio} ghost={next?.late ? afterLate(sm, tiers, next.late).ratio : null} testID="incentive-ladder" />
    </View>
  );
}

const counted: { key: ItemClass; label: string; note: string; icon: string }[] = [
  { key: "late", label: "متأخرة", note: "تخفض نسبتك حتى تُسلَّم", icon: "clock" },
  { key: "cancel_counted", label: "إلغاءات", note: "محتسبة عليك", icon: "xc" },
  { key: "delivered", label: "مسلّمة", note: "ترفع نسبتك", icon: "checkc" },
  { key: "on_time", label: "في موعدها", note: "لا تؤثر ما دامت في موعدها", icon: "calendar" },
  { key: "excluded", label: "مستبعدة", note: "لا تؤثر، بسبب موثّق", icon: "undo" },
];
export const countOf = (sm: IncentiveSummary, key: ItemClass) => (key === "cancel_counted" ? sm.cancelled : (sm as unknown as Record<string, number>)[key]) ?? 0;

/** What makes up the ratio: each count opens its orders. */
function Counts({ sm, title, onOrders }: { sm: IncentiveSummary; title: string; onOrders: (group: OrdersGroup) => void }) {
  const waiting = Number(sm.needs_review) || 0;
  return (
    <View testID="incentive-counts">
      <Section title={title} />
      <Rows>
        {counted.map((r) => { const n = countOf(sm, r.key); return <Row key={r.key} testID={"incentive-count-" + r.key} icon={r.icon} tone={r.key === "late" && n ? "warn" : undefined} title={r.label} note={r.note} end={<L weight={700}>{n}</L>} label={`${r.label}: ${n}. ${r.note}. افتح الطلبات`} onPress={() => onOrders(r.key)} />; })}
        {waiting > 0 && <Row testID="incentive-count-needs_review" icon="hourglass" tone="info" title="تنتظر تصنيف الإدارة" note="لا تدخل نسبتك قبل قرارها" end={<L weight={700}>{waiting}</L>} label={`تنتظر تصنيف الإدارة: ${waiting}. افتح الطلبات`} onPress={() => onOrders("needs_review")} />}
      </Rows>
    </View>
  );
}

/** Orders he rescued, and what he asked the administration to look at again. */
function Followed({ home, onOrder }: { home: IncentiveHome; onOrder?: (id: string) => void }) {
  const saved = home.saved, number = new Map(saved?.orders.map((o) => [o.order_id, o.order_no]));
  return (
    <>
      {!!saved?.count && (
        <View testID="incentive-saved">
          <Section title="طلبات أنقذتها" end="تعثّرت ثم سلّمتها" />
          <Rows>{saved.orders.slice(0, 5).map((o) => <Row key={o.order_id} icon="star" title={`الطلب ${o.order_no}`} note={[o.stall_label, o.delivered_at && moment(o.delivered_at)].filter(Boolean).join("، ")} onPress={onOrder ? () => onOrder(o.order_id) : undefined} />)}</Rows>
          {saved.count > 5 && <L size={13} style={{ marginTop: 6 }}>{`مجموعها في هذه الدورة ${saved.count}. يُحتسب كل منها تسليماً واحداً.`}</L>}
        </View>
      )}
      {!!home.objections.length && (
        <View testID="incentive-objections">
          <Section title="طلبات المراجعة" />
          <Rows>{home.objections.map((o) => { const wait = o.status === "open"; return <Row key={o.order_id} icon={wait ? "hourglass" : "msg"} tone={wait ? "info" : undefined} title={number.has(o.order_id) ? `الطلب ${number.get(o.order_id)}` : wait ? "بانتظار الإدارة" : "ردّت الإدارة"} note={wait ? o.note : o.decision || "حُسم"} numberOfLines={3} onPress={onOrder ? () => onOrder(o.order_id) : undefined} />; })}</Rows>
        </View>
      )}
    </>
  );
}

/** The paper of the cycle that runs. */
export function CycleBody({ home, say, eye, onTry, onOrders, onOrder, onCycle }: {
  home: IncentiveHome; say: Say; eye: React.ReactNode; onTry: () => void; onOrders: (group: OrdersGroup) => void; onOrder?: (id: string) => void; onCycle: (id: string) => void;
}) {
  const c = useLeaf(), sm = home.summary!, { m, bare } = say, next = untilNext(sm), after = next?.late ? afterLate(sm, home.tiers, next.late) : null, past = home.history.filter((h) => h.id !== home.cycle!.id), rank = sm.tier?.rank ?? 0;
  return (
    <View>
      {!!next && sm.denominator > 0 && (
        <Note testID="incentive-next" icon="flag" tone="warn" title={next.title} action={sm.late > 0 ? <WordLink testID="incentive-simulate" label="جرّب أعداداً أخرى" onPress={onTry} /> : undefined}>
          {after ? `يصير تقدير حافزك ${m(after.amount)}\nبدل ${m(sm.expected)}.` : "تسليم الطلبات المتأخرة ومتابعة المواعيد يرفع نسبتك نحوها."}
        </Note>
      )}
      <Section title="تقدير الدورة حتى الآن" end={eye || "ليس نهائياً"} first={!next || !sm.denominator} />
      <SumPanel testID="incentive-estimate" items={sm.tier ? [
        { label: `${sm.delivered} × ${tierRate(sm.per_order, sm.currency)}`, value: bare(sm.orders_amount), testID: "incentive-per-order" },
        Number(sm.bonus) > 0 && { label: "حافز الباقة، مرة واحدة", value: bare(sm.bonus), testID: "incentive-bonus" },
        { label: "التقدير", value: m(sm.expected), total: true, testID: "incentive-expected" },
      ] : [{ label: "التقدير", value: home.tiers.length ? `يبدأ من نسبة ${ltr(percent(home.tiers[0].min_percent))}` : "0", words: true, testID: "incentive-expected" }]} />
      <L testID="incentive-state" size={13} color={c.muted} style={{ marginTop: 9 }}>تثبت الباقة عند نهاية الدورة وبعد مراجعة الإدارة. يُصرف الحافز بخصمه من عهدتك، لا نقداً. طلبات الشحن خارج الحساب.</L>
      <Counts sm={sm} title="ما الذي يحدد نسبتك؟" onOrders={onOrders} />
      <Followed home={home} onOrder={onOrder} />
      <Section title="الباقات" />
      <Rows>{home.tiers.map((t) => <Row key={t.key} icon={t.rank <= rank ? "checkc" : "star"} title={`${t.name}، من ${ltr(percent(t.min_percent))}`} note={tierPays(t, sm.currency).replace(" للطلب + ", " لكل طلب، و").replace(" للطلب", " لكل طلب")} />)}</Rows>
      <PastCycles rows={past} say={say} onCycle={onCycle} />
      <L size={13} color={c.muted} style={{ marginTop: 14 }}>{`آخر حساب ${moment(sm.computed_at || sm.measured_at || "")}`}</L>
    </View>
  );
}
const tierRate = (n: number, currency: string) => tierPays({ per_order: n, bonus: 0 }, currency).replace(" للطلب", "");

const became: Record<string, string> = { open: "الدورة الجارية", ready: "تنتظر المراجعة", review: "قيد المراجعة", approved: "اعتُمد ولم يُصرف بعد", paid: "صار لك" };
export function PastCycles({ rows, say, onCycle, title = "دورات سابقة" }: { rows: IncentiveHome["history"]; say: Say; onCycle: (id: string) => void; title?: string }) {
  if (!rows.length) return null;
  const names: Record<string, string> = { bronze: "البرونزية", silver: "الفضية", gold: "الذهبية", platinum: "البلاتينية" };
  return (
    <View testID="incentive-history">
      <Section title={title} />
      <Rows>{rows.map((h) => {
        const part = h.state === "approved" && Number(h.paid) > 0, state = part ? "صُرف جزء منه" : became[h.state] ?? "", head = `الدورة ${h.cycle_no}، ${h.tier ? names[h.tier] : "دون باقة"}`, note = `${cycleSpan(h).replace(" – ", " إلى ")}. ${state}`;
        return <Row key={h.id} testID={"incentive-history-" + h.cycle_no} icon="receipt" title={head} note={note} chevron={false} end={h.amount !== null ? <L weight={600} end>{say.bare(part ? Number(h.paid) : h.amount)}</L> : undefined} label={`${head}، ${note}${h.amount !== null ? "، " + say.m(h.amount) : ""}`} onPress={() => onCycle(h.id)} />;
      })}</Rows>
    </View>
  );
}

/** What the leaf says about a cycle that ended. */
export function StatementLead({ home, hide, eye, currency }: { home: IncentiveHome; hide: boolean; eye: React.ReactNode; currency: string }) {
  const lead = cycleLead(home), last = home.ledger?.payments.at(-1);
  const sentence = lead.kind === "estimate" ? "تقدير فقط، وقد يتغيّر مع المراجعة. لم تتغيّر عهدتك." : lead.kind === "approved" ? "يُخصم من عهدتك عند الصرف. لم تتغيّر بعد."
    : lead.kind === "part" ? (hide ? "الباقي تخصمه الإدارة من عهدتك لاحقاً." : `بقي ${tierRate(lead.left, currency)} تخصمها الإدارة من عهدتك لاحقاً.`) : lead.kind === "deducted" ? `خصمته الإدارة من عهدتك${last?.created_at ? " " + moment(last.created_at) : ""}، فلا تنتظر نقداً.` : "وصلك كاملاً من الإدارة.";
  return <MoneyLead testID="incentive-statement" label={lead.label} end={eye} value={lead.value} hidden={hide} currency={currency} amountTestID="incentive-statement-amount" sentence={sentence} />;
}
/** The paper of a cycle that ended: its days, its tier, what it came to, what was paid, and the orders that made it. */
export function StatementBody({ home, say, first, past, onOrders, onOrder, onCycle }: {
  home: IncentiveHome; say: Say; /** Where it is the screen itself, the other cycles stand under it. */ first?: boolean; past: IncentiveHome["history"]; onOrders: (group: OrdersGroup) => void; onOrder?: (id: string) => void; onCycle: (id: string) => void;
}) {
  const c = useLeaf(), { m, bare } = say, cy = home.cycle!, sm = home.summary!, lead = cycleLead(home), st = lead.kind === "estimate" ? null : home.statement, total = Number(st?.amount ?? sm.expected), bonus = Number(st?.bonus ?? sm.bonus), rate = Number(st?.per_order ?? sm.per_order);
  const tier = st?.tier ? home.tiers.find((t) => t.key === st.tier)?.name : sm.tier?.name;
  return (
    <View>
      <SumPanel testID="incentive-statement-split" items={[
        { label: "الدورة", value: `${dayName(cy.starts_at)} إلى ${dayName(cy.ends_at)}`, words: true },
        { label: "الباقة عند نهايتها", value: tier ?? "دون باقة", words: true },
        sm.denominator > 0 && { label: "نسبتك", value: `${ltr(percent(sm.ratio_display))}، ${sm.delivered} من ${sm.denominator}`, words: true },
        !!tier && { label: `${countAr(sm.delivered, ORDERS)} بـ ${tierRate(rate, sm.currency)}`, value: bare(total - bonus) },
        !!tier && bonus > 0 && { label: "حافز الباقة، مرة واحدة", value: bare(bonus), testID: "incentive-bonus" },
        { label: st ? "المستحق" : "التقدير", value: m(total), total: true, testID: "incentive-ledger-المستحق" },
        !!st && lead.kind === "part" && { label: "المدفوع", value: bare(home.ledger!.paid), testID: "incentive-ledger-المدفوع" },
        !!st && lead.kind === "part" && { label: "المتبقي", value: bare(home.ledger!.remaining), testID: "incentive-ledger-المتبقي" },
      ]} />
      {!!st && <L size={13} color={c.muted} style={{ marginTop: 9 }}>{`اعتمدته الإدارة${st.approved_at ? " " + moment(st.approved_at) : ""}. أجور التوصيل لم تتغيّر.`}</L>}
      {home.state === "review" && <L size={13} color={c.muted} style={{ marginTop: 9 }}>تستطيع أن تطلب مراجعة أي طلب تراه محتسباً عليك خطأً.</L>}
      {!!home.ledger?.payments.length && (
        <View>
          <Section title="ما صُرف لك" />
          <Rows>{home.ledger.payments.map((p) => { const cut = p.reference === CUSTODY; return <Row key={p.id} icon={cut ? "wallet" : "cash"} title={cut ? "خُصم من عهدتك" : "دفعة من الإدارة"} note={[p.paid_on ? dayName(p.paid_on) : date(p.created_at), !cut && p.reference && "المرجع " + p.reference].filter(Boolean).join("، ")} end={<L weight={600} end>{bare(p.amount)}</L>} />; })}</Rows>
        </View>
      )}
      {sm.denominator + sm.on_time + sm.excluded > 0 && <Counts sm={sm} title="ما الذي حدّد نسبتك؟" onOrders={onOrders} />}
      <Followed home={home} onOrder={onOrder} />
      {first && <PastCycles rows={past} say={say} onCycle={onCycle} />}
    </View>
  );
}

/** Before the first cycle. */
export function NotYetLead() {
  const dew = useDew(), letters = useLetters(), room = usePageWidth();
  return (
    <View testID="incentive-inactive" style={{ paddingTop: 12, paddingBottom: 4 }}>
      <L testID="incentive-title" accessibilityRole="header" size={Math.min(38, (room * 0.1) / Math.min(letters, 1.2))} weight={800} color="#FFFFFF" style={{ lineHeight: undefined }}>لم تبدأ حوافزك بعد</L>
      <L color={dew.soft} style={{ marginTop: 6 }}>تبدأ عندما تفعّلها الإدارة لحسابك، وتمتد شهراً من ذلك اليوم.</L>
    </View>
  );
}
export function HowItWorks() {
  return (
    <View testID="incentive-how">
      <Section title="كيف تعمل؟" first />
      <Story items={[
        { title: "تسلّم الطلبات وتتابع المتأخر منها", note: "نسبة تسليمك تحدد باقتك، ولكل باقة حافز عن كل طلب وحافز إضافي مرة واحدة" },
        { title: "تراجع الإدارة الدورة عند نهايتها", note: "وتستطيع طلب مراجعة أي طلب احتُسب عليك", ahead: true },
        { title: "يُخصم الحافز من عهدتك", note: "فيبقى المبلغ لك، دون نقد إضافي", ahead: true },
      ]} />
    </View>
  );
}

/** «لو سلّمت المتأخر»: a try that changes nothing. */
export function TryWindow({ sm, tiers, say, onOrders, onClose }: { sm: IncentiveSummary; tiers: Tier[]; say: Say; onOrders: () => void; onClose: () => void }) {
  const c = useLeaf(), [n, setN] = useState(Math.min(sm.late, untilNext(sm)?.late || 1)), after = afterLate(sm, tiers, n), now = sm.tier?.rank ?? 0, then = after.tier?.rank ?? 0, big = isBig(useLetters()), room = usePageWidth();
  const words = `${after.tier ? `${then > now ? "تصعد إلى" : "تبقى في"} ${after.tier.name}` : "دون باقة"}، ${ltr(percent(Math.floor(after.ratio * 1000) / 10))}`;
  return (
    <MoneyWindow testID="incentive-try" title="لو سلّمت المتأخر" detail="تجربة فقط، لا تغيّر شيئاً" onClose={onClose} footer={<LeafButton testID="incentive-try-orders" icon="clock" label="اعرض الطلبات المتأخرة" onPress={onOrders} />}>
      <View style={[big ? { gap: 10 } : rtlRow, { alignItems: big ? "stretch" : "center", justifyContent: "space-between" }]}>
        <View style={{ flexShrink: 1 }}><L weight={700}>كم طلباً متأخراً تسلّم؟</L><L size={13} color={c.muted}>من أصل {sm.late}</L></View>
        <Quantity testID="incentive-try-count" label="عدد الطلبات" value={n} min={0} max={sm.late} onChange={setN} />
      </View>
      <TierTrack tiers={tiers} ratio={sm.ratio} ghost={after.ratio} />
      <View accessibilityLiveRegion="polite" style={{ marginTop: 18 }}>
        <L testID="incentive-try-tier" weight={600} color={c.muted}>{words}</L>
        <Amount testID="incentive-try-amount" value={after.amount} hidden={say.hidden} currency={say.hidden ? "" : say.currency} size={47} room={room} color={c.text} name={words} />
        <L size={14} color={c.muted}>{say.hidden ? "تقدير الدورة. المبالغ مخفية." : `تقدير الدورة، بدل ${say.m(sm.expected)} الآن.`}</L>
      </View>
    </MoneyWindow>
  );
}
