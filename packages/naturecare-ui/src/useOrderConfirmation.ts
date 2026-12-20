import { useEffect, useRef, useState } from "react";
import { AppState, Linking, Platform } from "react-native";
import {
  orderLinkUrl,
  type OrderLink,
  type LinkMode,
  type ReplyList,
} from "./orderConfirmation";

// One request per visible list, never a request per card. No link enters the offline snapshot.
export function useOrderReplies(
  owner: string | undefined,
  revision: unknown,
  read: () => Promise<ReplyList>,
  // The poll period. The captain app passes 15 minutes while its live channel covers the replies (it then changes
  // `revision` on each Express signal, which re-reads at once).
  period = 15000,
) {
  const [state, set] = useState<{ owner: string; byId: ReplyList }>();
  useEffect(() => {
    if (!owner) return;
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
    const timer = setInterval(refresh, period);
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") void refresh();
    });
    return () => {
      live = false;
      clearInterval(timer);
      sub.remove();
    };
  }, [owner, revision, read, period]);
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
