import { sharedSalesWeb } from "./salesPlatform";
import { sellerStorage } from "./web/salesAccess";
import { supervisorApp } from "./variant";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import { service, ServerError } from "./api";
import { vault } from "./vault";
import { priceMoved, quoteChange, readOutbox, retried, type OutboxEntry } from "./storefront/outboxModel";
import { orderMargin } from "./storefront/reconfirm";
import { createSyncScheduler } from "../../../../packages/naturecare-ui/src/syncScheduler";
import { OUTBOX_RETRY } from "./workspaceSync";

// The phone's queue of orders confirmed without a connection, stored encrypted per account. Each entry is sent in
// turn when the server answers again: on opening the app, when it returns to the foreground, when the connection comes
// back (Shell, and the browser's online event), when the marketer taps «إعادة المحاولة», and while something waits on
// a retry that backs off from 15 s to 5 minutes ±20% (OUTBOX_RETRY). Nothing is tried while the connection is down
// (`netDown`: NetInfo or the browser said so). An entry is never sent twice under different ids.
export function useOutbox(owner: string, onSent: (entry: OutboxEntry, orderId: string) => void, supervisorSale = supervisorApp, netDown = false) {
  const key = "outbox." + sellerStorage(owner, sharedSalesWeb && supervisorSale);
  const [entries, setEntries] = useState<OutboxEntry[]>([]);
  const [ready, setReady] = useState(false);
  const list = useRef<OutboxEntry[]>([]);
  const writes = useRef(Promise.resolve());
  const flushing = useRef(false);
  const mounted = useRef(true);
  const sent = useRef(onSent);
  useEffect(() => { sent.current = onSent; }, [onSent]);

  const commit = useCallback((next: OutboxEntry[]) => {
    list.current = next;
    if (mounted.current) setEntries(next);
    const write = writes.current.then(() => vault.set(key, next));
    writes.current = write.catch(() => {});
    return write;
  }, [key]);
  const patch = useCallback((id: string, change: Partial<OutboxEntry>) =>
    commit(list.current.map((e) => (e.id === id ? { ...e, ...change, updatedAt: Date.now() } : e))), [commit]);

  useEffect(() => {
    mounted.current = true;
    let live = true;
    void vault.get<unknown>(key).then((stored) => {
      if (!live) return;
      const next = readOutbox(stored, Date.now());
      list.current = next;
      setEntries(next);
    }).catch(() => {}).finally(() => { if (live) setReady(true); });
    return () => { live = false; mounted.current = false; };
  }, [key]);

  /** Sends every queued entry in turn. False when it stopped for the connection (a failure for the retry's backoff); true
   *  when nothing queued is left (sent, failed for good, or waiting for her), or another flush is already on it. */
  const flush = useCallback(async (): Promise<boolean> => {
    if (flushing.current) return true;
    flushing.current = true;
    try {
      for (;;) {
        const entry = list.current.find((e) => e.state === "queued");
        if (!entry) return true;
        await patch(entry.id, { state: "sending", error: undefined });
        try {
          let packet = entry.packet;
          if (!packet.p_revision) {
            const quote = await service.quote(packet.p_province, packet.p_area, packet.p_items, packet.p_options, undefined, undefined, supervisorSale);
            const reason = quoteChange(entry.expected, quote);
            if (reason) {
              await patch(entry.id, { state: "review", review: { revision: quote.revision, items_total: quote.items_total,
                delivery_fee: quote.delivery_fee, total: quote.total, reason, priced: quote } });
              continue;
            }
            packet = { ...packet, p_revision: quote.revision };
            // The fixed revision is stored before the order leaves the phone, so every resend is the same packet.
            await patch(entry.id, { packet, priced: quote, expected: { ...entry.expected, delivery_fee: quote.delivery_fee, total: quote.total } });
          }
          await patch(entry.id, { reached: true, attempts: entry.attempts + 1 });
          const orderId = await service.submit(packet, supervisorSale);
          await patch(entry.id, { state: "sent", orderId, sentAt: Date.now(), error: undefined });
          sent.current(entry, orderId);
        } catch (problem) {
          const error = problem instanceof ServerError ? problem : null;
          if (error?.definitive && priceMoved(error.message) && entry.attempts < 4) {
            // The server refused the old price before creating anything: price it again and ask her.
            await patch(entry.id, { packet: { ...entry.packet, p_revision: "" }, state: "queued", reached: false });
            continue;
          }
          if (error?.definitive) {
            await patch(entry.id, { state: "failed", error: error.message });
            continue;
          }
          // No connection (or the session needs refreshing): keep it queued and stop until the next chance.
          await patch(entry.id, { state: "queued", error: error?.status === 401 || error?.status === 403
            ? "سجّلي الدخول مجدداً ليُرسل الطلب." : "بانتظار عودة الاتصال." });
          return false;
        }
      }
    } finally { flushing.current = false; }
  }, [patch, supervisorSale]);

  const enqueue = useCallback(async (entry: OutboxEntry) => {
    await commit([entry, ...list.current.filter((e) => e.id !== entry.id)]);
    void flush();
  }, [commit, flush]);
  const retry = useCallback(async (id: string) => {
    const entry = list.current.find((e) => e.id === id);
    if (entry) await patch(id, retried(entry));
    void flush();
  }, [patch, flush]);
  /** She accepts the new price the server quoted: the entry is sent with that revision. */
  const accept = useCallback(async (id: string) => {
    const entry = list.current.find((e) => e.id === id);
    if (!entry?.review) return;
    const { priced } = entry.review;
    await patch(id, { state: "queued", review: undefined, packet: { ...entry.packet, p_revision: entry.review.revision }, ...(priced ? { priced } : {}),
      expected: { items_total: entry.review.items_total, delivery_fee: entry.review.delivery_fee, total: entry.review.total,
        profit: (priced && orderMargin(priced)) ?? entry.expected.profit } });
    void flush();
  }, [patch, flush]);
  const remove = useCallback((id: string) => commit(list.current.filter((e) => e.id !== id)), [commit]);

  // Try whenever there is a chance: on load, on returning to the app, on the browser's online event, and on a retry that
  // backs off with jitter (15 s, 30 s, 1, 2, 4 then 5 minutes ±20%), so phones do not all retry in step after an outage.
  // Never while the connection is down: Shell flushes at once when it comes back. "sending" counts as waiting so a failed
  // attempt (sending → queued) does not restart the retry and try again at once.
  const waiting = entries.some((e) => e.state === "queued" || e.state === "sending");
  useEffect(() => {
    if (!ready || !waiting || netDown) return;
    const hidden = AppState.currentState != null && AppState.currentState !== "active";
    const retry = createSyncScheduler({ ...OUTBOX_RETRY, hidden, run: () => flush() });
    retry.now();
    const sub = AppState.addEventListener("change", (state) => { if (state === "active") { retry.show(); retry.now(); } else retry.hide(); });
    const web = Platform.OS === "web" && typeof window !== "undefined" ? window : null;
    const online = () => retry.online();
    web?.addEventListener?.("online", online);
    return () => { retry.stop(); sub.remove(); web?.removeEventListener?.("online", online); };
  }, [ready, waiting, netDown, flush]);

  return { entries, ready, enqueue, retry, accept, remove, flush };
}
export type Outbox = ReturnType<typeof useOutbox>;
