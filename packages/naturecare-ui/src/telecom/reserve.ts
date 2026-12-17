import { looksLikeRequest, readTransfer, reservation, type Home, type Quote, type Transfer } from "./model.ts";

type Dependencies = {
  current: () => boolean;
  verify: () => Promise<boolean>;
  home: () => Promise<Home>;
  remembered: () => Promise<unknown>;
  remember: (id: string) => Promise<void>;
  lookup: (id: string) => Promise<Transfer | null>;
  next: () => string;
  send: (args: NonNullable<ReturnType<typeof reservation>>) => Promise<unknown>;
};
type Result =
  | { kind: "cancel" | "stale" | "unavailable" }
  | { kind: "uncertain"; id: string }
  | { kind: "record"; row: Transfer }
  | { kind: "refused"; message: string };

// Only map known pre-insert business errors. Never display a raw upstream message or turn a
// timeout into a rejection. A dropped connection can mean a successful database commit.
function reason(cause: unknown) {
  const err = cause as { code?: string; definitive?: boolean; message?: string };
  if (!err?.definitive || err.code !== "P0001") return null;
  switch (err.message) {
    case "الرصيد المتاح غير كافٍ":
    case "تغيّر العرض، راجعي السعر قبل التأكيد":
    case "الخدمة غير متاحة أو انتهى السعر، حدّثي العروض":
    case "تغيّر الحساب، أعيدي مراجعة الطلب":
    case "الخدمة غير متاحة حالياً":
    case "طلب مطابق قيد المتابعة":
    case "تعذر حجز الرصيد":
      return err.message;
    default:
      return null;
  }
}

export async function reserve(owner: string, quote: Quote, port: Dependencies): Promise<Result> {
  let id: string;
  let args: ReturnType<typeof reservation>;
  try {
    if (!port.current() || !(await port.verify()) || !port.current()) return { kind: "cancel" };
    const previous = looksLikeRequest(await port.remembered());
    if (previous) {
      const row = await port.lookup(previous);
      if (row) return { kind: "record", row };
    }
    // A previous send may still be in flight. Even after a null status never allocate a
    // second key until its outcome is definitive. SQL rejects a different payload for this key.
    id = previous ?? port.next();
    args = reservation(owner, id, quote, await port.home());
    if (!args) return { kind: "stale" };
    if (!port.current()) return { kind: "cancel" };
    await port.remember(id);
    if (!port.current()) return { kind: "cancel" };
  } catch {
    return { kind: "unavailable" };
  }
  try {
    return { kind: "record", row: readTransfer(await port.send(args), id, quote.custody) };
  } catch (error) {
    const message = reason(error);
    if (message) return { kind: "refused", message };
    return { kind: "uncertain", id };
  }
}
