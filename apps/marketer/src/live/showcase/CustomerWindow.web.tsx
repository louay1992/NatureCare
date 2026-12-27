import { Studio } from "./Studio";
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronRight, Share2 } from "lucide-react-native";
import type { PreviewProps } from "./customerPreview";

const origin = "https://shop.nature-care.net";
export const embeddedShop = typeof location !== "undefined" && location.origin === "https://web.nature-care.net";
const button: React.CSSProperties = {
  color: "#124c32", background: "#eef6ef", borderRadius: 22, border: 0, minWidth: 44, minHeight: 44,
  padding: "0 12px", font: "inherit", fontWeight: 700, whiteSpace: "nowrap", cursor: "pointer",
  display: "inline-flex", alignItems: "center", justifyContent: "center",
};
const active = { background: "#09452a", color: "white" };
const row: React.CSSProperties = { display: "flex", alignItems: "center", gap: 5, padding: "4px 6px" };

// Keep the document mounted when a seller opens a sheet. The sheet, not the
// storefront frame, owns all writes and the signed-in session.
export function CustomerWindow({ build, edit, action, controls }: PreviewProps) {
  const box = useRef<HTMLDialogElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [wide,setWide]=useState(()=>window.innerWidth>860);
  useEffect(()=>{
    const update=()=>setWide(window.innerWidth>860);
    window.addEventListener("resize",update);
    return ()=>window.removeEventListener("resize",update);
  },[]);
  const [attempt, retry] = useState(0);
  const [status, set] = useState<"opening" | "ready" | "visible" | "failed">("opening");
  const suspended = controls?.suspended;
  useLayoutEffect(() => {
    const dialog = box.current;
    if (!dialog || suspended) return;
    dialog.showModal();
    return () => dialog.close();
  }, [suspended]);
  useLayoutEffect(() => {
    const receive = (e: MessageEvent) => {
      if (!frame.current?.contentWindow || e.source !== frame.current.contentWindow || e.origin !== origin) return;
      if (e.data === "shop-ready") set("ready");
      if (e.data === "shop-rendered") set("visible");
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, []);
  const connected = status === "ready" || status === "visible";
  useEffect(() => {
    if (connected) frame.current?.contentWindow?.postMessage(build(), origin);
  }, [build, connected]);
  useEffect(() => {
    const timer = setTimeout(() => set(s => s === "visible" ? s : "failed"), 20000);
    return () => clearTimeout(timer);
  }, [attempt]);
  if (!embeddedShop || !controls) return null;
  const { close, switchEdit, manage, review, share, notice } = controls;
  const show=!!(edit&&controls.studio);
  return <dialog dir="rtl" data-testid="showcase-v3" aria-label="معرض الزبائن" ref={box} onCancel={e => { e.preventDefault(); close(); }}
    style={{ width: "100%", height: "100%", maxWidth: "none", maxHeight: "none", margin: 0, border: 0, padding: 0,
      color: "#124c32", background: "#fffefa", fontFamily: "inherit", fontSize: 14 }}>
    <div style={{ display: "flex", height: "100%", flexDirection: "column", paddingTop: "env(safe-area-inset-top)", boxSizing: "border-box" }}>
      <div style={{ ...row, justifyContent: "space-between",background:"#f7faf6",flexShrink:0 }}>
        <button style={button} aria-label="رجوع" onClick={close}><ChevronRight size={20} color="#124c32" /></button>
        {switchEdit ? <div data-testid="showcase-mode" style={{ ...row, padding: 0 }}>
          {["المتجر", "تحرير المتجر"].map((label, i) =>
            <button key={label} aria-pressed={edit === !!i} style={{ ...button, padding: "0 8px", whiteSpace: "normal", ...(edit === !!i ? active : {}) }}
              data-testid={i ? "showcase-mode-edit" : "showcase-mode-customer"} onClick={() => switchEdit(!!i)}>{label}</button>)}
        </div> : <strong>كما يراه الزبون</strong>}
        {share ? <button style={button} aria-label="بطاقة المتجر للمشاركة" onClick={share}><Share2 size={19} color="#124c32" /></button> : <span style={{ width: 44 }} />}
      </div>
      {(notice || review) && <div style={{ ...row, justifyContent: "space-between",background:"#f7faf6",flexShrink:0 }}>
        <span role="status">{notice}</span>
        {review && <button style={{ ...button, ...active }} data-testid="showcase-review" onClick={review}>مراجعة ونشر</button>}
      </div>}
      <div style={{flex:1,minHeight:0,display:"flex",background:"#eff3ef",justifyContent:"center",gap:show&&wide?20:0,padding:show&&wide?16:0}}>
        {show&&controls.studio&&<div style={{flex:1,minWidth:0,maxWidth:540,background:"white",display:"flex",flexDirection:"column",borderRadius:wide?22:0,overflow:"hidden"}}>
          <Studio key={controls.studio.state.store.id} {...controls.studio} />
          <div style={{...row,justifyContent:"space-evenly",borderTop:"1px solid #dfe8df",flexShrink:0,paddingBottom:"max(5px,env(safe-area-inset-bottom))"}}>
            <button type="button" style={button} data-testid="showcase-tool-identity" onClick={()=>action("identity")}>هوية متجري</button>
            <button type="button" style={button} onClick={manage}>المنتجات والإعدادات</button>
          </div>
        </div>}
      <div style={{flex:1,minHeight:0,minWidth:0,display:show&&!wide?"none":"flex",maxWidth:show?468:undefined,background:"white",borderRadius:show?22:0,overflow:"hidden"}}>
      {status !== "visible" && <div role="status" style={{ margin: "auto", padding: 16, textAlign: "center" }}>
        {status !== "failed" ? "جارٍ فتح المعرض…" : <>
          <p>تعذّر تحميل المتجر. تحقّقي من الاتصال ثم أعيدي المحاولة.</p>
          <button style={button} onClick={() => { set("opening"); retry(n => n + 1); }}>إعادة المحاولة</button>
        </>}
      </div>}
      <iframe ref={frame} key={attempt} title="متجر الزبون" sandbox="allow-scripts allow-same-origin" referrerPolicy="no-referrer"
        src={origin + "/showcase/"} style={{ display: status === "visible" ? "block" : "none", flex: 1, minHeight: 0, width: "100%", border: 0 }} />
      </div></div>
    </div>
  </dialog>;
}
