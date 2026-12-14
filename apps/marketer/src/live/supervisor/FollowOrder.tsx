import React, { useEffect, useState, useSyncExternalStore } from "react";
import { AppState, Linking, Modal, Platform, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ScreenTransition, ToastLayer } from "@naturecare/ui";
import { KitTheme } from "../../design/KitBridge";
import { BrandLoading } from "../../design/BrandLoading";
import { usePalette } from "../../design/Theme";
import { client, rpc } from "../api";
import { confirmOnDevice } from "../authProtection";
import { supervisorApp } from "../variant";
import { webPush } from "../web/webPush";
import { vault } from "../vault";
import { useStableCallback } from "../stable";
import { TeamRecord } from "./TeamRecords";
import { createFollowInbox, resolveFollowTap, type FollowTap, type FollowTarget } from "./followTap";

const inbox = createFollowInbox();
export const acceptWebFollow = inbox.acceptWeb;

// Live above the access gate. No fetch, marking-as-read or navigation until
// the signed-in supervisor reaches Shell and the device binding matches.
export function observeFollowTaps() {
  if (!supervisorApp || Platform.OS !== "android") return;
  let active = true;
  const live = Linking.addEventListener("url", ({ url }) => inbox.accept(url));
  void Linking.getInitialURL().then(url => {
    if (active && url) inbox.accept(url, true);
  }).catch(() => {});
  return () => { active = false; live.remove(); };
}

type Props = {
  owner: string; walletLock: boolean; hidden: boolean;
  onBell: () => void; onOpened: (notice: string) => void;
};

export function FollowOrder(props: Props) {
  const tap = useSyncExternalStore(inbox.subscribe, inbox.current);
  return tap ? <FollowView {...props} tap={tap} key={props.owner + tap.binding + tap.notice + props.walletLock} /> : null;
}

function FollowView({ owner, walletLock, hidden, tap, onBell, onOpened }: Props & { tap: FollowTap }) {
  const c = usePalette();
  const [target, setTarget] = useState<FollowTarget>();
  const [waiting, setWaiting] = useState(false);
  const close = useStableCallback(() => inbox.discard(tap));
  const fallback = useStableCallback(onBell);
  const opened = useStableCallback(onOpened);
  useEffect(() => {
    let mounted = true, started = false;
    const start = () => {
      if (!mounted || started || AppState.currentState !== "active") return;
      started = true;
      const active = () => mounted && inbox.current() === tap;
      void resolveFollowTap(tap, owner, {
        active,
        device: async () => {
          if (Platform.OS === "web") {
            if (!await webPush.ownsBinding(tap.binding, "supervisor")) return null;
            const session = (await client.auth.getSession()).data.session;
            return session?.user.id === owner ? { id: tap.binding, binding: tap.binding, owner } : null;
          }
          const device = await vault.get<{id:string; binding?:string; owner?:string}>("device");
          return (await client.auth.getSession()).data.session?.user.id === owner ? device : null;
        },
        unlock: async () => !walletLock || confirmOnDevice("فتح طلب الفريق"),
        resolve: installation => {
          setWaiting(true);
          if (Platform.OS === "web") return rpc<FollowTarget | null>("supervisor_web_follow_destination", {
            p_notice: tap.notice, p_binding: tap.binding,
          });
          return rpc<FollowTarget | null>("supervisor_follow_destination", {
            p_notice: tap.notice, p_installation: installation, p_binding: tap.binding,
          });
        },
      }).then(next => {
        if (!active()) return;
        if (next === "ignore" || AppState.currentState === "background") { close(); return; }
        if (next === "bell") { close(); fallback(); return; }
        setTarget(next);
        opened(tap.notice);
      }).catch(() => { if (active()) close(); });
    };
    const state = AppState.addEventListener("change", start);
    start();
    return () => { mounted = false; state.remove(); };
  }, [owner, walletLock, tap, close, fallback, opened]);
  // Use the existing read-only order screen on a separate native surface so
  // Back restores the exact underlying storefront/team screen and any draft.
  if (!waiting) return null;
  return <Modal visible onRequestClose={close} animationType="none">
    <KitTheme><SafeAreaView style={{ flex: 1, backgroundColor: c.ivory }}>
      {target ? <ScreenTransition kind="forward">
        <TeamRecord team={target.team} id={target.record} order hidden={hidden} back={close} profile={close} manage={close} />
      </ScreenTransition> : <View style={{ flex: 1, justifyContent: "center" }}><BrandLoading label="جارٍ فتح طلب الفريق…" /></View>}
      <ToastLayer />
    </SafeAreaView></KitTheme>
  </Modal>;
}
