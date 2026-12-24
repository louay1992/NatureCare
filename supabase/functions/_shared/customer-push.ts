// The customer-push function's loop (phase 4.3a): claim the due pushes (customer_push_claim), send each to her
// browsers, report back with the same claim (customer_push_settle). The database decides what is due, checks the
// recipient again and retries failures; this only delivers. The message a browser receives holds the generic text,
// the opaque tag and the link, never the order's details.
//
// Bounded so the report always comes before the five-minute claim lapses: at most `parallel` messages in flight (10),
// each message's browsers at once, and no new round claimed once `budgetMs` (60 s) has passed since the start.

export type CustomerPushTarget = { id: string; endpoint: string; p256dh: string; auth: string };
export type CustomerPushMessage = {
  id: number; claim: string; kind: string; title: string; body: string; url: string; tag: string;
  targets: CustomerPushTarget[];
};
export type CustomerPushOutcome = "sent" | "expired" | "unsupported" | "failed";
export type CustomerPushReport = {
  claim: string | null;
  results: { id: number; sent: boolean; error?: string }[];
  expired: CustomerPushTarget[];
};
type Settled = { sent?: number; retry?: number; failed?: number; removed?: number };

export async function drainCustomerPush(
  deps: {
    claim: () => Promise<CustomerPushMessage[]>;
    send: (target: CustomerPushTarget, payload: string) => Promise<CustomerPushOutcome>;
    settle: (report: CustomerPushReport) => Promise<Settled>;
  },
  { maxRounds = 10, parallel = 10, budgetMs = 60_000, now = Date.now }:
    { maxRounds?: number; parallel?: number; budgetMs?: number; now?: () => number } = {},
) {
  const total = { rounds: 0, messages: 0, sent: 0, retry: 0, failed: 0, removed: 0 };
  const started = now();
  while (total.rounds < maxRounds && now() - started < budgetMs) {
    const batch = await deps.claim();
    if (!batch.length) break;
    total.rounds++;
    total.messages += batch.length;
    const reports = new Map<string, CustomerPushReport>();
    for (const message of batch) {
      if (!reports.has(message.claim)) reports.set(message.claim, { claim: message.claim, results: [], expired: [] });
    }
    const outcomes = new Array<{ took: boolean; expired: CustomerPushTarget[] }>(batch.length);
    let next = 0;
    const worker = async () => {
      while (next < batch.length) {
        const index = next++;
        const message = batch[index];
        const payload = JSON.stringify({ title: message.title, body: message.body, tag: message.tag, url: message.url });
        const sent = await Promise.all(message.targets.map(async (target) => {
          try { return await deps.send(target, payload); } catch { return "failed" as CustomerPushOutcome; }
        }));
        outcomes[index] = {
          took: sent.includes("sent"),
          expired: message.targets.filter((_, i) => sent[i] === "expired"),
        };
      }
    };
    await Promise.all(Array.from({ length: Math.max(1, Math.min(parallel, batch.length)) }, worker));
    // Reports keep the batch's order.
    batch.forEach((message, index) => {
      const report = reports.get(message.claim)!;
      const outcome = outcomes[index];
      report.results.push(outcome.took ? { id: message.id, sent: true } : { id: message.id, sent: false, error: "NO_BROWSER_TOOK_IT" });
      report.expired.push(...outcome.expired);
    });
    for (const report of reports.values()) {
      const settled = await deps.settle(report);
      total.sent += settled.sent ?? 0;
      total.retry += settled.retry ?? 0;
      total.failed += settled.failed ?? 0;
      total.removed += settled.removed ?? 0;
    }
  }
  return total;
}
