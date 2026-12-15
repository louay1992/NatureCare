import { trackingScheme } from "../storefront/notificationDestination.ts";

// A supervisor follow-up has its own intent. It never uses the seller's "order"
// route: the order id is not known to the phone until the server reauthorizes it.
export type FollowTap = { notice: string; binding: string };
export type FollowTarget = { team: string; record: string };
type Device = { id: string; binding?: string; owner?: string };
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export function parseFollowTap(value: string): FollowTap | null {
  try {
    const link = new URL(value);
    if (link.protocol !== trackingScheme("supervisor") + ":" || link.host !== "tracking" ||
        link.username || link.password || link.hash || (link.pathname && link.pathname !== "/")) return null;
    const binding = link.searchParams.get("binding"), route = link.searchParams.get("destination");
    if (!binding || !uuid.test(binding) || !route || !route.startsWith("/marketer.html?") ||
        [...link.searchParams.keys()].length !== 2) return null;
    const inner = new URL(route, "https://app.invalid");
    const notice = inner.searchParams.get("team_notice");
    return !inner.hash && inner.searchParams.get("notification") === "1" &&
      [...inner.searchParams.keys()].length === 2 && notice && uuid.test(notice) ? { notice, binding } : null;
  } catch { return null; }
}

// Shell is unmounted at the local lock. Keep at most the last opaque reference
// in memory and consume it only after the account's Shell is available again.
export function createFollowInbox() {
  let pending: FollowTap | null = null;
  let received = false;
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach(fn => fn());
  return {
    subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    current: () => pending,
    acceptWeb(tap: FollowTap | null) {
      if (pending?.notice === tap?.notice && pending?.binding === tap?.binding) return;
      pending = tap;
      emit();
    },
    accept(value: string, initial = false) {
      // The launch read can finish after a subsequent warm intent.
      if ((initial && received) || !value.startsWith(trackingScheme("supervisor") + "://tracking?")) return;
      received = true;
      const tap = parseFollowTap(value);
      if (tap && (pending?.notice !== tap.notice || pending.binding !== tap.binding)) {
        pending = tap;
        emit();
      } else if (!tap && pending) {
        // A newer personal order or generic notification should not be hidden
        // behind a previous follow-up, including while its lookup is pending.
        try {
          const link = new URL(value);
          if (link.searchParams.get("binding") === pending.binding &&
              (link.searchParams.has("order") || link.searchParams.has("destination"))) {
            pending = null;
            emit();
          }
        } catch { /* malformed, keep the old destination */ }
      }
    },
    discard(tap: FollowTap) {
      if (tap !== pending) return;
      pending = null;
      emit();
    },
  };
}

export async function resolveFollowTap(tap: FollowTap, owner: string, actions: {
  active: () => boolean;
  device: () => Promise<Device | null | undefined>;
  unlock: () => Promise<boolean>;
  resolve: (installation: string) => Promise<FollowTarget | null>;
}) {
  const match = async () => {
    const d = await actions.device();
    return actions.active() && d?.owner === owner && d.binding === tap.binding ? d : null;
  };
  const device = await match();
  if (!device || !await actions.unlock() || !actions.active()) return "ignore";
  // A stale or inaccessible notice goes back to the main bell. A different
  // signed-in account must not even have its current screen changed.
  const target = await actions.resolve(device.id).catch(() => null);
  if (!await match()) return "ignore";
  return target && uuid.test(target.team) && uuid.test(target.record) ? target : "bell";
}
