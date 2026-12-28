import { sharedSalesWeb } from "./salesPlatform";
import { sellerStorage } from "./web/salesAccess";
import { supervisorApp } from "./variant";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import { rpc, service, ServerError } from "./api";
import { vault } from "./vault";
import { needsPaymentCheck } from "./submissionRecovery";
import { accepted, asksFirst, expressReview, quoteChange, readOutbox, refusedPrice, retried, type OutboxEntry } from "./storefront/outboxModel";
import { splitAreas, type Policy } from "./storefront/expressLive";
import { createSyncScheduler } from "../../../../packages/naturecare-ui/src/syncScheduler";
import { OUTBOX_RETRY } from "./workspaceSync";

/** The area's Express terms; unread for any reason, the order stays kept and is tried again (never called a refusal of it). */
const expressTerms = (area: string) => rpc<Record<string, Policy | string>>("express_areas", {}).then((all) => splitAreas(all).areas[area] as Policy | undefined,
  (e) => { throw new ServerError((e as Error).message, false, true, e instanceof ServerError ? e.status : undefined); });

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

  // Serialize the change, not an already-computed list. A reconnect cannot see an unsaved request,
  // and a later successful save must never carry forward an entry whose own save failed.
  const restored = useRef<string | null>(null);
  const commit = useCallback((change: (rows: OutboxEntry[]) => OutboxEntry[]) => {
    const write = writes.current.then(async () => {
      if (restored.current !== key) throw Error("تعذّر قراءة الطلبات المحفوظة. أعيدي فتح التطبيق قبل المتابعة.");
      const next = change(list.current);
      if (next === list.current) return;
      await vault.set(key, next);
      if (restored.current !== key) return;
      list.current = next;
      if (mounted.current) setEntries(next);
    });
    writes.current = write.catch(() => {});
    return write;
  }, [key]);
  const patch = useCallback((id: string, change: Partial<OutboxEntry>) =>
    commit(rows => rows.map((e) => (e.id === id ? { ...e, ...change, updatedAt: Date.now() } : e))), [commit]);

  useEffect(() => {
    mounted.current = true;
    let live = true;
    void vault.get<unknown>(key).then((stored) => {
      if (!live) return;
      const next = readOutbox(stored, Date.now());
      restored.current = key;
      list.current = next;
      setEntries(next);
    }).catch(() => {}).finally(() => { if (live) setReady(true); });
    return () => { live = false; mounted.current = false; restored.current = null; };
  }, [key]);

  /** Sends every queued entry in turn. False when it stopped for the connection (a failure for the retry's backoff); true
   *  when nothing queued is left (sent, failed for good, or waiting for her), or another flush is already on it. */
  const flush = useCallback(async (): Promise<boolean> => {
    if (flushing.current) return true;
    flushing.current = true;
    try {
      for (;;) {
        // A failed write of the result can leave an interrupted "sending" row. The single flight owns it now.
        const entry = list.current.find(e => (e.state === "queued" || e.state === "sending") && !needsPaymentCheck(e.packet));
        if (!entry || restored.current !== key) return true;
        await patch(entry.id, { state: "sending", error: undefined });
        if (!list.current.some((e) => e.id === entry.id)) continue;
        try {
          let packet = entry.packet;
          if (!packet.p_revision) {
            const asks = asksFirst(entry);
            const [quote, terms] = await Promise.all([service.quote(packet.p_province, packet.p_area, packet.p_items, packet.p_options, undefined, undefined, supervisorSale),
              asks ? expressTerms(packet.p_area) : undefined]);
            // She chose Express for it: it waits for her at the terms of now, and is never sent as regular delivery instead.
            if (asks) { await patch(entry.id, expressReview(entry, quote, terms)); continue; }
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
          if (restored.current !== key) return false;
          const orderId = await service.submit(packet, supervisorSale);
          if (!orderId) throw Error("لم يصل تأكيد الطلب.");
          await patch(entry.id, { state: "sent", orderId, sentAt: Date.now(), error: undefined });
          // A presentation failure after confirmation must not requeue an accepted order.
          if (restored.current === key) {
            try { sent.current(entry, orderId); } catch { /* already saved */ }
          }
        } catch (problem) {
          const error = problem instanceof ServerError ? problem : null;
          // Express goes out only on her word, so asking her again is never a loop; a price alone is asked again four times.
          const again = error?.definitive && (entry.packet.p_service || entry.attempts < 4) ? refusedPrice(entry, error.message) : null;
          if (again) { await patch(entry.id, again); continue; }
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
    } catch {
      // The vault refused a transition. Retry only the last durable state, with its original request ID.
      return false;
    } finally { flushing.current = false; }
  }, [patch, supervisorSale, key]);

  const enqueue = useCallback(async (entry: OutboxEntry) => {
    if (needsPaymentCheck(entry.packet)) throw Error("يتطلّب هذا الطلب اتصالاً بالخادم.");
    await commit(rows => {
      if (rows.some(row => row.id === entry.id)) throw Error("هذا الطلب محفوظ بالفعل.");
      return [entry, ...rows];
    }).catch(() => { throw Error("تعذّر حفظ الطلب على الجهاز. بقي الطلب في السلة."); });
    void flush();
  }, [commit, flush]);
  const retry = useCallback(async (id: string) => {
    await commit(rows => rows.map(e => e.id === id && (e.state === "queued" || e.state === "failed") ? retried(e) : e));
    void flush();
  }, [commit, flush]);
  /** She accepts the new price the server quoted (`regular`: without her Express): the entry is sent with that revision. */
  const accept = useCallback(async (id: string, regular?: boolean) => {
    await commit(rows => rows.map(e => e.id === id && e.state === "review" && e.review
      ? { ...e, ...accepted(e, regular), updatedAt: Date.now() } : e));
    void flush();
  }, [commit, flush]);
  const remove = useCallback((id: string) => commit(rows => {
    if (rows.some(e => e.id === id && e.state === "sending")) throw Error("الطلب قيد الإرسال.");
    return rows.filter(e => e.id !== id);
  }), [commit]);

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
