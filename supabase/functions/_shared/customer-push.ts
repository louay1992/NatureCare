// The customer-push function's loop (phase 4.3a): claim the due pushes (customer_push_claim), send each to her
// browsers, report back with the same claim (customer_push_settle). The database decides what is due, checks the
// recipient again and retries failures; this only delivers. The message a browser receives holds the generic text,
// the opaque tag and the link, never the order's details.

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
  { maxRounds = 10 }: { maxRounds?: number } = {},
) {
  const total = { rounds: 0, messages: 0, sent: 0, retry: 0, failed: 0, removed: 0 };
  while (total.rounds < maxRounds) {
    const batch = await deps.claim();
    if (!batch.length) break;
    total.rounds++;
    total.messages += batch.length;
    // One claim per batch; group by claim in case a caller hands several.
    const reports = new Map<string, CustomerPushReport>();
    for (const message of batch) {
      const report = reports.get(message.claim) ?? { claim: message.claim, results: [], expired: [] };
      reports.set(message.claim, report);
      const payload = JSON.stringify({ title: message.title, body: message.body, tag: message.tag, url: message.url });
      let took = false;
      for (const target of message.targets) {
        let outcome: CustomerPushOutcome;
        try { outcome = await deps.send(target, payload); } catch { outcome = "failed"; }
        if (outcome === "sent") took = true;
        else if (outcome === "expired") report.expired.push(target);
      }
      report.results.push(took ? { id: message.id, sent: true } : { id: message.id, sent: false, error: "NO_BROWSER_TOOK_IT" });
    }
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
