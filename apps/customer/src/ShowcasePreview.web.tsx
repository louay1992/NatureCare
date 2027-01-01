import {changeMark,type SavedChoices} from "./glass/marks";
import { ComparePanel } from "./glass/ComparePanel";
// The seller sends a display-only projection to this window. No Router, sign-in,
// persisted cart, order submission, seller session or chat connection.
import React, { useEffect, useReducer, useState } from "react";
import { View } from "react-native";
import { useToast } from "@naturecare/ui/src/Toast";
import { useArea } from "./area";
import { cartCount, cartReducer, emptyCart, type Cart, type CartAction } from "./cart";
import { CartSheet } from "./CartSheet";
import { config } from "./config";
import type { OpenStore } from "./model";
import type { StoreView, Tab } from "./route";
import { ProductScreen } from "./screens/ProductScreen";
import { SavedScreen } from "./screens/SavedScreen";
import { SectionsScreen } from "./screens/SectionsScreen";
import { StoreScreen } from "./screens/StoreScreen";
import { BottomBar } from "./StoreBar";
import { useCartMoves, useShelfActions } from "./useShelfActions";
import { isList } from "./route";

type Preview = { focus?:{target:string;stamp:number}; store: OpenStore; edit: boolean; avatar?: string; coverPhoto?: string };
type Bridge = { postMessage: (message: string) => void };
const native = (window as Window & { ReactNativeWebView?: Bridge }).ReactNativeWebView;
const host = config.env === "production" ? "https://web.nature-care.net" : location.origin;
const embedded = window.parent !== window && location.pathname.startsWith("/showcase/");
const owner = embedded ? window.parent : window.opener;
function send(action: string) {
  if (native) native.postMessage(action);
  else owner?.postMessage(action, host);
}

export function ShowcasePreview() {
  const [data, set] = useState<Preview>();
  useEffect(() => {
    const receive = (e: MessageEvent) => {
      if (native ? e.source !== window || e.origin !== location.origin : !owner || e.source !== owner || e.origin !== host) return;
      if (e.data?.type === "shop-draft" && e.data.store?.store?.code === "PREVIEW") set(e.data);
    };
    window.addEventListener("message", receive);
    send("shop-ready");
    return () => window.removeEventListener("message", receive);
  }, []);
  useEffect(() => {
    if (data && embedded) send("shop-rendered");
  }, [data]);
  if (data) return <Show data={data} />;
  return <div dir="rtl" className="v3 loading" role="status">
    {owner || native ? "جارٍ فتح متجركِ…" : "افتحي «متجري» من حسابكِ في تطبيق المبيعات."}
  </div>;
}

function Show({ data: { store, edit, avatar, coverPhoto, focus } }: { data: Preview }) {
  const [tab, select] = useState<Tab | "saved">("home");
  const [view, setView] = useState<StoreView>({});
  const [id, setId] = useState("");
  const [option, setOption] = useState<string>();
  const product = (next:string, choice?:string) => { setId(next); setOption(choice); };
  const target=focus?.target, stamp=focus?.stamp;
  useEffect(()=>{
    if(!target)return;
    const [where,key]=target.split(":");
    const frame=requestAnimationFrame(()=>{
    product(where==="product"?key:"");
    select(where==="cats"?"sections":"home");
    setView(where==="cat"?{cat:key}:where==="collections"?{sec:"c-"+key}:where==="routines"?{sec:"r-"+key}:where==="group"?{sec:"b-"+key}:{});
    });return ()=>cancelAnimationFrame(frame);
  },[target,stamp]);
  const [bookmarks, save] = useState<SavedChoices>({saved:[]});
  const [basket, dispatch] = useReducer((c: Cart, a: CartAction) => cartReducer(c, a), "PREVIEW", code => emptyCart(code));
  const area = useArea("PREVIEW");
  const cart = { cart: basket, dispatch, loaded: true, soldOut: [], changes: [], dismissChanges: () => {} };
  const { moves, undo } = useCartMoves(store, cart, tab === "cart");
  const toast = useToast();
  const explain = () => toast.show({ title: "معاينة فقط", message: "المحادثة والحساب والطلبات متاحة للزبون في متجره.", meaning: "info" });
  const toggle = (id:string, choice?:string):undefined => void save(m=>changeMark(m,id,choice));
  const marks = { ...bookmarks, isSaved: new Set(bookmarks.saved), recent: [], visits: 0, ready: true, toggle, rememberOption: () => undefined };
  const actions = useShelfActions({ moves, open: product, choose: product, ask: explain, save: toggle });
  const go = (to: Tab | "saved") => {
    if (to === "orders" || to === "account") { explain(); return; }
    product(""); setView({}); select(to);
  };
  const openList = (next: StoreView) => { product(""); select("home"); setView(next); };
  const home = () => go("home");
  const openCart = () => go("cart");
  const openSaved = () => go("saved");
  const common = { store, cart, area, openCart, openArea: explain, restore: false, marks, actions, openList };
  return <View style={{ flex: 1 }}>
    {!embedded && <div className="v3 draftTools" dir="rtl">
      <button onClick={() => { send("close"); if (!native) window.close(); }}>رجوع</button>
      {edit ? (["identity", "offers", "collections", "routines", "arrange"] as const).map((key, index) =>
        <button key={key} onClick={() => send(key)}>{["هوية متجري", "عروضي", "مجموعاتي", "روتيناتي", "ترتيب"][index]}</button>)
        : <span>معاينة المتجر · لا تُرسل طلبات</span>}
    </div>}
    {id ? <ProductScreen {...common} moves={moves} id={id} option={option} openProduct={product} back={() => product("")} ask={explain} />
      : tab === "saved" ? <SavedScreen {...common} back={home} shop={home} />
      : tab === "cart" ? <CartSheet {...common} openSaved={openSaved} open moves={moves} undo={undo} close={home} browse={home} openProduct={product} cards={{ actions, isSaved: marks.isSaved }} />
      : tab === "sections" ? <SectionsScreen {...common} open={openList} />
      : <StoreScreen {...common} view={view} setView={setView} leaveList={home} clearSearch={home}
          openSaved={openSaved} otherStore={explain} previewAvatar={avatar} previewCover={coverPhoto} openSections={() => go("sections")} chat={{ open: explain, unread: 0 }} />}
    <ComparePanel store={store} cart={cart} area={area} openArea={explain} openCart={openCart} openProduct={product} openCategory={id=>openList({cat:id})} marks={marks} door={0} offline={false} />
    <BottomBar tab={id || tab === "saved" ? null : isList(view) ? "sections" : tab} count={cartCount(basket)} open={go} />
  </View>;
}
