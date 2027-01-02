export type CampaignEvent = { id: string; card: string; kind: "open" | "click" };
type Send = (name: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { code?: string } | null }>;

// The caller persists these IDs before sending and removes only the acknowledged
// prefix. Replaying a lost reply uses the same IDs. A lone event stays one call.
export async function uploadCardEvents(owner: string, queue: CampaignEvent[], send: Send) {
  if (!queue.length) return 0;
  const { data, error } = await send("marketer_card_events_batch", { p_owner: owner, p_events: queue });
  if (error?.code !== "PGRST202") {
    return !error && typeof data === "number" && Number.isInteger(data) && data > 0 && data <= queue.length ? data : 0;
  }
  let sent = 0;
  for (const item of queue) {
    const result = await send("marketer_card_event", { p_id: item.id, p_card: item.card, p_kind: item.kind, p_owner: owner });
    if (result.error) break;
    sent++;
  }
  return sent;
}
