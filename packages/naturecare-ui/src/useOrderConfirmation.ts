import { useEffect, useRef, useState } from "react";
import { AppState, Linking, Platform } from "react-native";
import {
  orderLinkUrl,
  type OrderLink,
  type LinkMode,
  type ReplyList,
} from "./orderConfirmation";

// One request per visible list, never a request per card. No link enters the offline snapshot.
// `every` (15 s by default, the captain app) re-reads on a timer while the list is shown, and `resume` on every return to
// the app. The marketer app turns both off (owner, 19 December 2026: no side read has a timer of its own): her list
// follows `revision`, the orders lane, which every sync and every order notification move.
export function useOrderReplies(
  owner: string | undefined,
  revision: unknown,
  read: () => Promise<ReplyList>,
  // `every` is the poll period (null: no timer). The captain app passes 15 minutes while its live channel covers the
  // replies (it then changes `revision` on each Express signal, which re-reads at once).
  // Keep the last in-memory summary for the same account while the captain
  // is offline. Never poll, carry tickets or read a different owner's rows.
  { every = 15000, resume = true, paused = false }: { every?: number | null; resume?: boolean; paused?: boolean } = {},
) {
  const [state, set] = useState<{ owner: string; byId: ReplyList }>();
  useEffect(() => {
    if (!owner || paused) return;
    let live = true,
      running = false;
    const refresh = async () => {
      if (running || AppState.currentState === "background") return;
      running = true;
      try {
        const byId = await read();
        if (live)
          set((old) =>
            old?.owner === owner &&
            JSON.stringify(byId) === JSON.stringify(old.byId)
              ? old
              : { owner, byId },
          );
      } catch {
        /* Older servers still support the ordinary order list. */
      } finally {
        running = false;
      }
    };
    void refresh();
    let timer: ReturnType<typeof setInterval> | undefined;
    if (every) timer = setInterval(refresh, every);
    let sub: { remove(): void } | undefined;
    if (resume)
      sub = AppState.addEventListener("change", (s) => {
        if (s === "active") void refresh();
      });
    return () => {
      live = false;
      if (timer) clearInterval(timer);
      sub?.remove();
    };
  }, [owner, revision, read, every, resume, paused]);
  return owner && state?.owner === owner ? state.byId : undefined;
}

export function useOrderLink(orderId: string, revision: number) {
  const lock = useRef(false);
  const mounted = useRef(true);
  const [busy, setBusy] = useState<LinkMode>();
  const [problem, setProblem] = useState("");
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const open = async (mode: LinkMode, request: () => Promise<OrderLink>) => {
    if (lock.current || !orderId || !revision) return;
    lock.current = true;
    setBusy(mode);
    setProblem("");
    let tab: Window | null = null;
    try {
      if (Platform.OS === "web") {
        tab = window.open("about:blank", "_blank");
        if (tab) tab.opener = null;
      }
      const url = orderLinkUrl(mode, await request());
      if (!mounted.current) {
        tab?.close();
        return;
      }
      if (tab && !tab.closed) tab.location.replace(url);
      else if (Platform.OS === "web") window.location.assign(url);
      else await Linking.openURL(url);
    } catch {
      tab?.close();
      if (mounted.current)
        setProblem(
          mode === "whatsapp"
            ? "تعذّر فتح واتساب. حدّث الطلب وتحقّق من رقم الزبون."
            : "تعذّر فتح المتابعة. حدّث الطلب وحاول مجدداً.",
        );
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(undefined);
    }
  };
  return { open, busy, problem };
}
