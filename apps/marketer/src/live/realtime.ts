// The marketer app's live rooms (spec 1.4): the kit's transport over this app's supabase client (private channels,
// Broadcast from the database only), #493's connection watch as the rooms' network source (no other native module), and
// the seller's own Express topic from the signed-in session. No timer here: the rooms run on the shared core.
import { useEffect, useState } from "react";
import { createSupabaseTransport, type RealtimeClientLike } from "../../../../packages/naturecare-ui/src/live/supabaseTransport";
import { client } from "./api";
import { watchConnection } from "./connection";
import { networkFromWatch, sellerTopic } from "./liveNetwork";

export const liveTransport = createSupabaseTransport(client as unknown as RealtimeClientLike);
export const liveNetwork = networkFromWatch(watchConnection);

/** `seller:<her account id>` while she is signed in and the receipt needs it; null otherwise (no room). */
export function useSellerTopic(enabled: boolean): string | null {
  const [user, setUser] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled) return undefined;
    let alive = true;
    void client.auth.getSession().then(({ data }) => { if (alive) setUser(data.session?.user.id ?? null); }, () => undefined);
    const { data } = client.auth.onAuthStateChange((_event, session) => { if (alive) setUser(session?.user.id ?? null); });
    return () => { alive = false; data.subscription.unsubscribe(); };
  }, [enabled]);
  return enabled ? sellerTopic(user) : null;
}
