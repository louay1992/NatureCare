import React, { createContext, useCallback, useContext, type ReactNode } from "react";
import { inTime, myOrders, sessionUser } from "../account";
import { activeRead } from "../activeRead";
import { canOrder, config } from "../config";
import { arDigits } from "../format";
import { appointmentWords, stageTag, type OrderCard } from "../orders";
import type { AccountState } from "../useAccount";
import { useActiveRead } from "../useActiveRead";
import { I } from "../v3/I";

type Scope = { code: string; user: string; openOrder: (id: string) => void; chat?: () => void };
const Owner = createContext<Scope | null>(null);

export function OrderStripProvider({ code, account, chat, openOrder, children }: {
  children: ReactNode; code: string; account: AccountState | null;
  openOrder: (id: string) => void; chat?: () => void;
}) {
  const session = account?.phase === "ready" ? account.session : null;
  const user = account?.phase === "ready" ? account.user : null;
  const enabled = !!user && code !== "PREVIEW" && canOrder() && !config.url.includes("demo.naturecare.invalid")
    && session?.relation === "linked" && session.link?.code === code && session.link.status === "open"
    && (!session.requested || session.requested.code === code);
  return <Owner.Provider value={enabled ? { code, user, openOrder, chat } : null}>{children}</Owner.Provider>;
}

// Keep only these public-facing words from the signed-in customer's newest
// active card. Never cache a previous visit, the whole order, a phone or a total.
type Status = { id: string; no: string; headline: string; detail: string };
const reads = activeRead<Status | null>(() => false);
const activeStages = new Set<OrderCard["stage"]>([
  "placed", "awaiting_captain", "preparing", "scheduled", "postponed", "on_the_way", "missed_call", "phone_off",
  "address_closed", "in_progress", "ship_waiting", "ship_moving", "ship_branch", "ship_failed", "returning"
]);

function visibleStatus(card?: OrderCard): Status | null {
  if (!card || card.tab !== "active" || !activeStages.has(card.stage) || !/^[0-9a-f-]{36}$/i.test(card.id) ||
    !/^[a-z0-9-]{1,22}$/i.test(String(card.order_no ?? ""))) return null;
  const appointment = card.appointment;
  const valid = appointment?.from && Number.isFinite(Date.parse(appointment.from)) &&
    (!appointment.to || (Number.isFinite(Date.parse(appointment.to)) && Date.parse(appointment.to) >= Date.parse(appointment.from)));
  const time = valid ? appointmentWords(appointment) : null;
  const detail = time?.confirmed ? time.when : time?.short ?? "تتبّع الطلب";
  const headline = card.stage === "on_the_way" || card.stage === "preparing" ? "طلبك " + stageTag(card) : stageTag(card);
  return { id: card.id, no: arDigits(String(card.order_no)), headline, detail };
}

export function OrderStrip({ code }: { code: string }) {
  const owner = useContext(Owner);
  const user = owner?.code === code ? owner.user : null;
  const key = user ? JSON.stringify([code,user]) : null;
  const read = useCallback(async (signal: AbortSignal) => {
    if (!user || await sessionUser() !== user || signal.aborted) return null;
    const page = await inTime(myOrders("active", null, 1));
    if (signal.aborted || page.tab !== "active" || await sessionUser() !== user) return null;
    return visibleStatus(page.orders[0]);
  }, [user]);
  const { state } = useActiveRead(reads, key, read, 30_000);
  const order = state.phase === "ready" && !state.stale && !state.error ? state.value : null;
  if (!order || !user || !owner) return null;
  return <div className="nc-current-order" data-testid="home-live-order">
    <button type="button" className="nc-current-status" onClick={() => owner.openOrder(order.id)}
      aria-label={["طلب " + order.no, order.headline, order.detail].join(" · ")}>
      <span className="nc-current-symbol" aria-hidden="true"><I name="truck" size={19} /></span>
      <span className="nc-current-copy" aria-live="polite" aria-atomic="true">
        <b>{order.headline} <bdi>{order.no}</bdi></b>
        <small>{order.detail}</small>
      </span>
    </button>
    {owner.chat && <button type="button" className="nc-current-chat" aria-label="اسأل عن الطلب الجاري" onClick={owner.chat}>
      <I name="chat" size={18} />
    </button>}
  </div>;
}
