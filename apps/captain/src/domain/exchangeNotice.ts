import type { ExchangeTask } from "./exchanges";

export type ExchangeNotice = { event: string; exchange: string };
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

export function exchangeLink(link: string, origin: string): ExchangeNotice | null {
  try {
    const url = new URL(link);
    const params = url.searchParams;
    if (url.origin !== new URL(origin).origin || url.pathname !== "/captain" ||
        url.username || url.password || url.hash || params.has("order") ||
        params.getAll("event").length !== 1 || params.getAll("exchange").length !== 1) return null;
    const event = params.get("event")!, exchange = params.get("exchange")!;
    return uuid.test(event) && uuid.test(exchange) ? { event, exchange } : null;
  } catch { return null; }
}

// The account epoch changes on logout even if the same person signs in again.
// Both reads must be current; no snapshot or first-page fallback is permitted.
export async function resolveExchangeNotice(
  notice: ExchangeNotice, current: () => Promise<boolean>,
  read: (event: string, exchange: string) => Promise<ExchangeTask | null>,
): Promise<ExchangeTask | null> {
  if (!uuid.test(notice.event) || !uuid.test(notice.exchange) || !await current()) return null;
  const task = await read(notice.event, notice.exchange);
  if (!await current() || task?.id !== notice.exchange || task.shipping !== false ||
      task.status !== "assigned" || !Number.isSafeInteger(task.revision)) return null;
  return task;
}
