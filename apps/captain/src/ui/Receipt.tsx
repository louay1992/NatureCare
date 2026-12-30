// A delivery that is written down: its leaf takes its place in the flower of his day, what he took and whose it is, and the next customer.
// It opens only after the server confirmed, and again from «من الكيس» for an order that was delivered before.
import React, { useEffect, useRef, useState } from "react";
import { Share, View } from "react-native";
import { Bill, DayFlower, Facts, L, LeafButton, Note, OrderRow, PageScroll, PageTool, PaperPage, Row, Rows, Section, Segments, litLeaves, useLeaf } from "@naturecare/ui";
import type { NameParts, NumberTone } from "@naturecare/ui";
import { money } from "../domain/model";
import { clock, damascusDay } from "../domain/operations34";
import { custodyWord, receiptOf, receiptShare, roundWord } from "../domain/receipt";
import { dayWords } from "../domain/sales";
import type { Order } from "../domain/types";
import { useMotion } from "./primitives";
import { OverPage } from "./sale/parts";
import { CustodyFlow } from "./telecom/parts";

export type NextCustomer = { order: Order; name: NameParts | string; place: string; amount: string; tone: NumberTone; /** In the very same building. */ near: boolean };
export function DeliveryReceipt({ order: o, currency, captain, round, custody, next, fresh = false, hidden: kept = false, closeRef, onNext, onOrder, onClose }: {
  order: Order; currency: string; captain: string;
  /** How far this round has come with it. Not of this round: the flower is whole and nothing is counted. */ round?: { delivered: number; all: number };
  /** What he owed when he confirmed it, and what he owes now. */ custody?: { before: number; now: number };
  next?: NextCustomer; /** He has just delivered it. */ fresh?: boolean; hidden?: boolean; closeRef?: React.MutableRefObject<(() => void) | null>;
  onNext: () => void; onOrder: () => void; onClose: () => void;
}) {
  const c = useLeaf(), motion = useMotion(), own = useRef<(() => void) | null>(null), close = closeRef ?? own, [shown, setShown] = useState(false), hidden = kept && !shown;
  const it = receiptOf(o, currency), at = o.delivered_at ? new Date(o.delivered_at) : null, cash = (n: number) => (hidden ? "••••" : money(n, currency)), plain = (n: number) => (hidden ? "••••" : money(n, "").trim());
  const time = at ? `${damascusDay(at) === damascusDay() ? "" : dayWords(damascusDay(at)) + "، "}${clock(at.toISOString()).replace(" ", " ")}` : "";
  // The new custody comes with the next read: its place waits for it a little, then the bill says the same without it.
  const [late, setLate] = useState(false), moved = custody && custody.now !== custody.before, waits = custody && !moved && !late;
  useEffect(() => { const wait = setTimeout(() => setLate(true), 6000); return () => clearTimeout(wait); }, []);
  const facts = moved || waits ? it.facts.filter((f) => f.key !== "fee") : it.facts, bill = !!facts.length || !!it.offer || !(moved || waits);
  // The flower stands as it was, then its leaf opens.
  const now = round ? litLeaves(round.delivered, round.all) : 24, [lit, setLit] = useState(fresh && motion && round ? litLeaves(round.delivered - 1, round.all) : now);
  useEffect(() => { const wait = setTimeout(() => setLit(now), 420); return () => clearTimeout(wait); }, [now]);
  const word = round ? roundWord(round) : "", over = !!round && round.all > 0 && round.delivered >= round.all;
  return (
    <OverPage closeRef={close} onClose={onClose} testID="receipt-page">
      <PaperPage title={`إيصال الطلب ${o.order_no}`} tools={kept ? [<PageTool key="eye" icon={hidden ? "eye" : "eyeoff"} label={hidden ? "أظهر المبالغ" : "أخفِ المبالغ"} onPress={() => setShown(!shown)} />] : undefined}
        middle={<Segments<"order" | "receipt"> label="الطلب وإيصاله" value="receipt" onChange={(key) => { if (key === "order") onOrder(); }} items={[{ key: "order", label: "الطلب", testID: "receipt-order" }, { key: "receipt", label: "الإيصال" }]} style={{ flex: 1 }} />}
        foot={(
          <View style={{ gap: 4 }}>
            {next && <LeafButton testID="receipt-close" kind="text" label="عد إلى مكاني في القائمة" onPress={() => close.current?.()} />}
            {next ? <LeafButton testID="receipt-next" icon="bag" label={`التالي: الكيس ${next.order.order_no}`} onPress={onNext} /> : <LeafButton testID="receipt-close" label="عد إلى الجولة" onPress={() => close.current?.()} />}
          </View>
        )}>
        <PageScroll>
          <View testID="delivery-receipt" style={{ gap: 20 }}>
            <View accessibilityLiveRegion="polite" style={{ alignItems: "center" }}>
              <DayFlower lit={lit} size={196} />
              <L accessibilityRole="header" center size={27} weight={800} style={{ marginTop: 8 }}>{`سُلّم الطلب ${o.order_no}`}</L>
              <L center size={17}>{it.amount > 0 ? <><L size={17} weight={700}>{cash(it.amount)}</L>{` ${it.how}`}</> : it.how}{time ? `، ${time}` : ""}</L>
              {!!word && <L center size={15} color={c.muted}>{word}</L>}
            </View>
            {!!custody && (moved || waits) && <CustodyFlow done good before={custody.before} after={moved ? custody.now : null} hidden={hidden} say={moved ? custodyWord(o, custody.before, custody.now, currency) : ""} />}
            {bill && <Bill>
              <View style={{ paddingHorizontal: 18, paddingVertical: 12, gap: 6 }}>
                {!!facts.length && <Facts items={facts.map((f) => ({ label: f.label, value: f.key === "fee" ? cash(f.value) : plain(f.value), color: f.key === "fee" ? c.green : undefined }))} />}
                <L size={14} color={c.muted}>{it.say}</L>
                {!!it.offer && <L testID="receipt-order-offer" size={14} color={c.muted}>{hidden ? "عرض الإدارة على حسابها، وأجرتك كما هي." : it.offer}</L>}
              </View>
            </Bill>}
            {next ? (
              <View>
                <Section first title={next.near ? "الزبون التالي في البناء نفسه" : "الزبون التالي"} />
                <OrderRow no={next.order.order_no} name={next.name} place={next.place} amount={next.amount} amountColor={next.tone ? undefined : c.text} tone={next.tone || "now"} onPress={onNext} />
              </View>
            ) : over && <Note icon="checkc" tone="good" title="انتهت طلبات الجولة">بقي أن تعدّ النقد وتغلق جولتك.</Note>}
            <Rows>
              <Row testID="receipt-share" icon="share" chevron={false} title="شارك الإيصال" note={hidden ? undefined : `فاتورة ${money(o.total, currency)}`} onPress={() => void Share.share({ message: receiptShare(o, captain, currency) }).catch(() => {})} />
            </Rows>
          </View>
        </PageScroll>
      </PaperPage>
    </OverPage>
  );
}
