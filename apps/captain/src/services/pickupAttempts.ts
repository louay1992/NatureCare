import { vault } from "./vault";
import { sameAttempt, type PickupAttempt } from "../domain/pickupReceipt";

// Serialize read/modify/write across screen remounts. The account vault encrypts the
// minimum receipt fields and clears them at logout. These are never queued commands.
let writing = Promise.resolve();
const key = (scope: string) => "private:" + scope + ":pickup-attempts";
async function read(scope: string) {
  return (await vault.get<PickupAttempt[]>(key(scope))) ?? [];
}

export async function outstandingPickups(scope: string) {
  await writing;
  return read(scope);
}

export function rememberPickup(scope: string, attempt: PickupAttempt, acknowledged = false) {
  const operation = writing.then(async () => {
    const all = await read(scope);
    const previous = all.find(w => w.id === attempt.id);
    if (previous && !sameAttempt(previous, attempt))
      throw Error("تغيّر الطلب بعد محاولة الصرف. لا تدفع مجدداً وراجع الإدارة.");
    const remaining = all.filter(w => w.id !== attempt.id);
    if (!acknowledged) remaining.push(attempt);
    if (remaining.length) await vault.set(key(scope), remaining);
    else await vault.remove(key(scope));
  });
  writing = operation.catch(() => {});
  return operation;
}
