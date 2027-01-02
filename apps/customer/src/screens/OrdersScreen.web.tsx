import { visibleImage } from "../v3/imageLoading";
import React, { useLayoutEffect, useRef, useState } from "react";
import { WifiOff } from "lucide-react-native";
import { StateGlyph } from "@naturecare/ui/src/StateGlyph";
import { SkeletonBlock } from "@naturecare/ui/src/Skeleton";
import { arDigits, damascusDate, money, piecesText } from "../format";
import { NoticeBell } from "../NoticeBell";
import { appointmentWords, cardAction, cardTiles, emptyWords, returnsBadge, stageNote, summaryText, TAB_LABELS, type OrderCard } from "../orders";
import { PushSettingsRow } from "../PushNotice";
import { ORDER_TABS, type OrdersTab } from "../route";
import { Art, CartIcon, Parcel } from "./OrderArt";
import { OrderProgress, OrderTag } from "./OrderProgress";
import type { OrdersProps } from "./OrdersScreen";

const key = (tab: OrdersTab) => "naturecare.customer.orders.scroll." + tab;
const positions = new Map<OrdersTab, number>();
function save(tab: OrdersTab, top: number) {
  positions.set(tab, top);
  try { sessionStorage.setItem(key(tab), String(Math.round(top))); } catch { /* private mode */ }
}
function read(tab: OrdersTab) {
  if (positions.has(tab)) return positions.get(tab)!;
  try { return Number(sessionStorage.getItem(key(tab))) || 0; } catch { return 0; }
}

function Ticket({ order, open, index }: { order: OrderCard; open: () => void; index: number }) {
  const id = order.id, label = "طلب رقم " + arDigits(String(order.order_no));
  const summary = arDigits(summaryText(order.summary)), action = cardAction(order);
  const badge = returnsBadge(order), totalLabel = badge ? "الصافي بعد الإرجاع" : order.tab === "cancelled" ? "قيمة الطلب" : "الإجمالي";
  const amount = money(badge ? order.net : order.total);
  const slot = order.tab === "active" ? appointmentWords(order.appointment) : null;
  const note = slot?.short || stageNote(order);
  const tiles = cardTiles(order.images ?? [], order.summary.lines, 3);
  return <article className="ord-ticket" style={{ "--at": Math.min(4, index) } as React.CSSProperties}
    data-testid={`order-card-${id}`}>
    <div className="ord-top"><div><h2>{label}</h2><small>{damascusDate(order.created_at)}</small></div>
      <OrderTag order={order} testID={`card-stage-${id}`} /></div>
    <OrderProgress order={order} testID={`card-steps-${id}`} />
    <div className="ord-info">
      <div className="ord-photos">{tiles.map(({ uri }, i) => <img ref={visibleImage} loading="lazy" decoding="async" width={50} height={53} alt="" key={i} src={uri || "/v3/logo0.webp"}
        onError={e => { if (!e.currentTarget.src.endsWith("/v3/logo0.webp")) e.currentTarget.src = "/v3/logo0.webp"; }} />)}
        {!!tiles.at(-1)?.more && <bdi data-testid="card-more">+{arDigits(String(tiles.at(-1)?.more))}</bdi>}
      </div>
      <div className="grow"><b>{summary}</b><small>{piecesText(order.summary.pieces)}</small></div>
    </div>
    {note && <div className="ord-note" data-testid={`card-${slot ? "window" : "note"}-${id}`}>
      <Art name={slot ? "calendar" : "info"} size={18} /><span>{note}</span></div>}
    {badge && <div className="ord-note" data-testid={`card-returns-${id}`}><Art name="replay" size={18} />{badge}</div>}
    <div className="ord-bottom">
      <div><small>{totalLabel}</small><b data-testid={`card-total-${id}`}>{amount}</b></div>
      <button className="primary" onClick={open} aria-label={`${action.label}، ${label}، ${order.stage_label}`}>
        {action.label}<Art name="left" size={17} />
      </button>
    </div>
  </article>;
}

export function OrdersScreen({ tab, setTab, state, retry, loadMore, openOrder, back, signIn, store, shop, restoreScroll, name, openCart, cartCount }: OrdersProps) {
  const [signedIn, setSignedIn] = useState(state.phase === "ready");
  if (state.phase === "ready" && !signedIn) setSignedIn(true);
  else if (state.phase === "signedOut" && signedIn) setSignedIn(false);
  const page = useRef<HTMLDivElement>(null);
  const initial = useRef(restoreScroll ? null : tab);
  const ready = state.phase === "ready";
  useLayoutEffect(() => {
    const node = page.current;
    if (!node || !ready) return;
    const wanted = initial.current === tab ? 0 : read(tab);
    initial.current = null;
    // The page can come back before the cards, push prompt and fonts have their final height.
    // Keep the original offset until it fits. Never pull the customer's own scroll back.
    let restoring = wanted > 0;
    const resize = new ResizeObserver(restore);
    function stop() { restoring = false; resize.disconnect(); }
    function restore() {
      if (!node || !restoring) return;
      node.scrollTop = wanted;
      if (Math.abs(node.scrollTop - wanted) < 1) stop();
    }
    if (restoring) {
      resize.observe(node.firstElementChild!);
      restore();
    } else node.scrollTop = 0;
    const keep = () => {
      if (!restoring && node.clientHeight && !node.closest('[aria-hidden="true"]')) save(tab, node.scrollTop);
    };
    node.addEventListener("scroll", keep, { passive: true });
    const inputs = ["pointerdown", "wheel", "keydown", "touchstart"];
    inputs.forEach(event => node.addEventListener(event, stop, { passive: true }));
    return () => {
      stop();
      node.removeEventListener("scroll", keep);
      inputs.forEach(event => node.removeEventListener(event, stop));
    };
  }, [tab, ready]);
  const empty = emptyWords(tab, store?.display_name ?? null);
  return <div dir="rtl" data-page="orders" data-testid="orders" ref={page} className="v3"
    style={{ flex: 1, overflowY: "auto", overflowAnchor: "none", minHeight: 0 }} aria-label={`طلباتي، ${TAB_LABELS[tab]}`}>
    <main id="screen"><div className="ord-wrap">
      <div className="bar">
        {back && <button className="ico" data-testid="orders-back" aria-label="رجوع" onClick={back}><Art name="right" /></button>}
        <h1>طلباتي</h1><NoticeBell /><CartIcon open={openCart} count={cartCount} />
      </div>
      <span className="nc-sr">{[name, store?.display_name].filter(Boolean).join("، ")}</span>
      <PushSettingsRow active={signedIn} invite />
      {state.phase !== "signedOut" && <div className="ord-tabs-bar">
        <div className="ord-tabs" role="group" data-testid="orders-tabs" aria-label="حالة الطلبات">
          <i style={{ "--slot": ORDER_TABS.indexOf(tab) } as React.CSSProperties} aria-hidden="true" />
          {ORDER_TABS.map(t => <button key={t} aria-pressed={t === tab} aria-controls="ord-list"
            data-testid={`orders-tab-${t}`} onClick={() => setTab(t)}>{TAB_LABELS[t]}</button>)}
        </div></div>}
      <div id="ord-list" aria-live="polite">
        {state.phase === "loading" && <div className="ord-grid" data-testid="orders-loading" aria-busy="true">
          {state.slow && <p data-testid="orders-slow">الاتصال بطيء. ما زلنا نحمّل طلباتك…</p>}
          <SkeletonBlock height={228} radius={24} /><SkeletonBlock height={228} radius={24} />
        </div>}
        {state.phase === "signedOut" && <section data-testid="orders-signed-out" className="ord-empty">
          <Parcel /><h2>ادخل لترى طلباتك</h2><p>طلباتك محفوظة في حسابك. ادخل برقم موبايلك، ونعيدك إلى هنا.</p>
          <button className="primary" data-testid="orders-sign-in" onClick={signIn}>الدخول برقم الموبايل</button>
        </section>}
        {state.phase === "failed" && <section data-testid="orders-failed" className="ord-empty">
          {state.kind === "offline"
            ? <span data-testid="orders-failed-offline"><WifiOff size={28} color="#924330" /></span>
            : <span data-testid="orders-failed-problem"><StateGlyph meaning="problem" size={30} /></span>}
          <h2>{state.kind === "offline" ? "لا اتصال بالإنترنت" : "تعذّر فتح طلباتك"}</h2><p>{state.message}</p>
          <button className="primary" data-testid="orders-retry" onClick={retry}>حاول مجدداً</button>
        </section>}
        {ready && <>
          {state.stale && <button className="ord-note wide" onClick={retry} data-testid="orders-stale">
            دون اتصال. هذه آخر قائمة حفظناها ({damascusDate(state.stale)}). اضغط لإعادة المحاولة.
          </button>}
          {state.orders.length === 0 ? <section key={tab} data-testid={`orders-empty-${tab}`} className="ord-empty">
            <Parcel /><h2>{empty.title}</h2><p>{empty.body}</p>
            <button data-testid="orders-empty-action" className={empty.to === "shop" ? "primary" : "subtle"}
              onClick={() => empty.to === "shop" ? shop() : setTab(empty.to)}>{empty.action}</button>
          </section> : <>
            <div className="ord-grid">{state.orders.map((o, i) => <Ticket key={o.id} order={o} index={i} open={() => openOrder(o.id)} />)}</div>
            <div className="ord-extra">
              {state.more === "failed" && <p role="alert">تعذّر تحميل المزيد. تحقّق من الاتصال وأعد المحاولة.</p>}
              {state.next ? <button className="subtle" disabled={state.more === "loading"} onClick={loadMore} data-testid="orders-more">
                {state.more === "loading" ? "نحمّل المزيد…" : "تحميل المزيد"}
              </button> : <small data-testid="orders-end">هذه كل طلباتك في هذا التبويب.</small>}
            </div>
          </>}
        </>}
      </div>
    </div></main>
  </div>;
}
