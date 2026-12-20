// The live rooms' network source and the seller's topic (spec 1.4). Pure, so the tests pin it: realtime.ts hands the
// rooms #493's connection watch (NetInfo on the phone with its probe off, the browser's online/offline on the web) through
// networkFromWatch; no other native module and no timer.
import type { LiveNetwork } from "../../../../packages/naturecare-ui/src/live/core";

type Watch = (handlers: { lost(): void; regained(): void; doubt?(): void }) => () => void;

/** A room hears lost as offline and regained as online. A network not validated yet ("doubt") is tried once, as the
 *  workspace sync does: online (a room already online ignores it). */
export function networkFromWatch(watch: Watch): LiveNetwork {
  return {
    subscribe: (fn) => watch({ lost: () => fn(false), regained: () => fn(true), doubt: () => fn(true) }),
  };
}

/** The seller's own Express topic: `seller:` and her account id, lower case (the server's canonical form). */
export function sellerTopic(userId: string | null | undefined): string | null {
  return userId ? "seller:" + userId.toLowerCase() : null;
}
