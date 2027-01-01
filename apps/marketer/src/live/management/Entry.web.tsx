import { ToastLayer } from "@naturecare/ui";
import React, { useEffect, useRef, useState } from "react";
import { AppState, Modal, View } from "react-native";
import { Banner } from "../../design/kit";
import { BrandLoading } from "../../design/BrandLoading";
import { confirmOnDevice } from "../authProtection";
import { sharedSalesWeb } from "../salesPlatform";
import type { Destination, Entry, EntryOptions, Start } from "./types";
export { SalesMetrics } from "./Metrics.web";

type Board = typeof import("./Workspace.web");
function Load(props: Destination) {
  const [loaded, set] = useState<Board | null | false>(null);
  useEffect(() => {
    if (loaded !== null) return;
    let alive = true;
    import("./Workspace.web").then(module => { if (alive) set(module); }, () => { if (alive) set(false); });
    return () => { alive = false; };
  }, [loaded]);
  if (loaded) return <loaded.Workspace {...props}/>;
  if (loaded === null) return <BrandLoading label="جارٍ فتح مساحة المبيعات…" />;
  return <View style={{flex:1,justifyContent:"center",padding:18}}>
    <Banner tone="danger" message="تعذّر فتح مساحة المبيعات." action={{title:"إعادة المحاولة", onPress:()=>set(null)}}/>
    <button onClick={props.close}>رجوع</button>
  </View>;
}

export function useSalesWorkspace(opts: EntryOptions): { entry?: Entry; view: React.ReactNode } {
  const { enabled, profile, owner, locked } = opts;
  const manager = profile.sales_title === "general" || profile.sales_title === "team";
  const allowed = sharedSalesWeb && enabled && !profile.must_change_password && (profile.role === "supervisor" || manager);
  const key = JSON.stringify([owner,profile.role,profile.sales_title,locked,allowed]);
  const [active,set] = useState<{ key: string; start: Start }>();
  const pending = useRef(false);
  const epoch = useRef(0);
  if(active && active.key!==key)set(undefined);
  useEffect(() => {
    const close = () => { epoch.current++; set(undefined); };
    const sub = AppState.addEventListener("change", state => { if (state !== "active" && locked) close(); });
    const invalidate=()=>{epoch.current++;};
    return () => { invalidate(); sub.remove(); };
  }, [key, locked]);
  if (!allowed) return {view:null};
  const close = () => set(undefined);
  async function open(start: Start) {
    if (pending.current) return false;
    pending.current = true;
    const ticket = epoch.current;
    try {
      if (locked && !await confirmOnDevice("فتح مساحة المبيعات والأرباح")) return false;
      if (ticket !== epoch.current || AppState.currentState === "background") return false;
      set({key,start});
      return true;
    } catch { return false; }
    finally { pending.current = false; }
  }
  return { entry: {manager,open}, view: active?.key === key ?
    <Modal visible animationType="none" transparent onRequestClose={close}>
      <Load {...opts} key={key} start={active.start} close={close}/>
      <ToastLayer />
    </Modal> : null };
}
