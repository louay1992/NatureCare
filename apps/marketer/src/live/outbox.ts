import { sharedSalesWeb } from "./salesPlatform";
import { sellerStorage } from "./web/salesAccess";
import { supervisorApp } from "./variant";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import { service, ServerError } from "./api";
import { vault } from "./vault";
import { priceMoved, quoteChange, readOutbox, type OutboxEntry } from "./storefront/outboxModel";

// The phone's queue of orders confirmed without a connection, stored encrypted per account. Each entry is sent in
// turn when the server answers again: on opening the app, when it returns to the foreground, every 15 seconds while
// something waits, and when the marketer taps «إعادة المحاولة». An entry is never sent twice under different ids.
export function useOutbox(owner: string, onSent: (entry: OutboxEntry, orderId: string) => void, supervisorSale = supervisorApp) {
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

  const flush = useCallback(async () => {
    if (flushing.current) return;
    flushing.current = true;
    try {
      for (;;) {
        const entry = list.current.find((e) => e.state === "queued");
        if (!entry) return;
        await patch(entry.id, { state: "sending", error: undefined });
        try {
          let packet = entry.packet;
          if (!packet.p_revision) {
            const quote = await service.quote(packet.p_province, packet.p_area, packet.p_items, packet.p_options, undefined, undefined, supervisorSale);
            const reason = quoteChange(entry.expected, quote);
            if (reason) {
              await patch(entry.id, { state: "review", review: { revision: quote.revision, items_total: quote.items_total,
                delivery_fee: quote.delivery_fee, total: quote.total, reason } });
              continue;
            }
            packet = { ...packet, p_revision: quote.revision };
            // The fixed revision is stored before the order leaves the phone, so every resend is the same packet.
            await patch(entry.id, { packet, expected: { ...entry.expected, delivery_fee: quote.delivery_fee, total: quote.total } });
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
          return;
        }
      }
    } finally { flushing.current = false; }
  }, [patch, supervisorSale]);

  const enqueue = useCallback(async (entry: OutboxEntry) => {
    await commit([entry, ...list.current.filter((e) => e.id !== entry.id)]);
    void flush();
  }, [commit, flush]);
  const retry = useCallback(async (id: string) => {
    await patch(id, { state: "queued", error: undefined });
    void flush();
  }, [patch, flush]);
  /** She accepts the new price the server quoted: the entry is sent with that revision. */
  const accept = useCallback(async (id: string) => {
    const entry = list.current.find((e) => e.id === id);
    if (!entry?.review) return;
    await patch(id, { state: "queued", review: undefined, packet: { ...entry.packet, p_revision: entry.review.revision },
      expected: { ...entry.expected, items_total: entry.review.items_total, delivery_fee: entry.review.delivery_fee, total: entry.review.total } });
    void flush();
  }, [patch, flush]);
  const remove = useCallback((id: string) => commit(list.current.filter((e) => e.id !== id)), [commit]);

  // Try whenever there is a chance: on load, on returning to the app, on the browser's online event, and every 15 s.
  // "sending" counts as waiting so a failed attempt (sending → queued) does not restart the timer and retry at once.
  const waiting = entries.some((e) => e.state === "queued" || e.state === "sending");
  useEffect(() => {
    if (!ready || !waiting) return;
    const attempt = () => { if (AppState.currentState === "active" || AppState.currentState == null) void flush(); };
    attempt();
    const timer = setInterval(attempt, 15_000);
    const sub = AppState.addEventListener("change", (state) => { if (state === "active") attempt(); });
    const web = Platform.OS === "web" && typeof window !== "undefined" ? window : null;
    web?.addEventListener?.("online", attempt);
    return () => { clearInterval(timer); sub.remove(); web?.removeEventListener?.("online", attempt); };
  }, [ready, waiting, flush]);

  return { entries, ready, enqueue, retry, accept, remove, flush };
}
export type Outbox = ReturnType<typeof useOutbox>;
