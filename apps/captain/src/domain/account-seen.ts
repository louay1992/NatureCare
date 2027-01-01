// What «حسابي» last showed. It stays while the app is open: coming back draws the page whole, and nothing moves under his finger while the
// new figures arrive. It belongs to one captain and one day; for anyone else the page starts empty.
import type { AccountOverview, CustodyLog, Round } from "./operations34";
import type { PaymentRequestsPage } from "./payment-requests";
import type { PeerTransfer } from "./peer-transfers";
import type { PaymentBreakdown } from "./types";

export type AccountSeen = { o?: AccountOverview; log?: CustodyLog; asked?: PaymentRequestsPage | null; pending?: PeerTransfer[]; round?: Round | null; pay?: PaymentBreakdown | null };

let of = "", page: AccountSeen = {};
const name = (owner: string, day: string) => `${owner} ${day}`;

export function accountSeen(owner: string, day: string): AccountSeen {
  if (of !== name(owner, day)) { of = name(owner, day); page = {}; }
  return page;
}
/** One part of the page, as it arrives. */
export function keepAccount(owner: string, day: string, part: AccountSeen) { page = { ...accountSeen(owner, day), ...part }; }
