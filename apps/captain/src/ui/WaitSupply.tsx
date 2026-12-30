// Orders the marketer confirmed «بانتظار التوفّر» (captain_wait_supply). The line under the order names what is missing and where it comes from;
// it opens «ما الذي ينقص؟» (collect it from the main warehouse, take it from a captain with a call or by giving him the order, or wait for a
// shipping transfer); «قائمة الاستلام» gathers every product to fetch, shared as WhatsApp text. Once the pieces reach his warehouse the line
// under the order says so.
import React, { useEffect } from "react";
import { AccessibilityInfo, Linking, Platform, Share, View } from "react-native";
import * as Haptics from "expo-haptics";
import { GoodsRow, Ground, L, LeafButton, PageScroll, PaperPage, Row, Rows, StateWord, useLeaf, useToast } from "@naturecare/ui";
import { countAr, ORDERS, PRODUCTS } from "../domain/arabic";
import { MAIN_WAREHOUSE, firstName, moreText, pickupCount, pickupEmpty, pickupText, readyTitle, routeShort, routeText, waitTitle, type OrderWaitLine, type PickupList, type PickupProduct, type WaitCaptain } from "../domain/wait-supply";
import { Part, pictureById } from "./goodsParts";
import { InnerPage } from "./InnerPage";
import { Empty } from "./primitives";
import { Sheet } from "./Sheet";
import { StatusLine } from "./StatusLine";

const native = Platform.OS !== "web";
const call = (phone: string | null) => { if (phone) void Linking.openURL("tel:" + phone.replace(/[^\d+]/g, "")).catch(() => {}); };

export function WaitStrip({ lines, onPress, dense, testID }: { lines: OrderWaitLine[]; onPress: () => void; dense?: boolean; testID?: string }) {
  // Up to two products, source first; a third and more are counted. Dense orders keep one line.
  const shown = dense ? 1 : 2, first = lines.length <= shown ? lines : lines.slice(0, shown - 1 || 1), more = lines.length - first.length;
  return <StatusLine testID={testID} icon={lines.every((x) => x.route === "shipping") ? "truck" : "store"} tone="info" title={waitTitle} says={lines.map((x) => x.product_id + x.route).join()}
    lines={dense ? [routeShort(lines[0]) + (more ? " " + moreText(more) : "")] : [...first.map(routeShort), ...(more ? [moreText(more)] : [])]} label={`${waitTitle}: ${lines.map(routeText).join("، ")}`} hint="يفتح طرق توفير المنتجات" onPress={onPress} />;
}

/** The products reached his warehouse. A press puts the line away. */
export function ReadyStrip({ onDismiss, testID }: { onDismiss: () => void; testID?: string }) {
  useEffect(() => { AccessibilityInfo.announceForAccessibility?.(readyTitle); }, []);
  return <StatusLine testID={testID} icon="checkc" tone="good" title={readyTitle} lines={["وصلت إلى مستودعك، والطلب جاهز للتوصيل"]} end="x" says="ready" label={`${readyTitle}، الطلب جاهز للتوصيل. إخفاء`} onPress={onDismiss} />;
}

const HOW = { shipping: "يصلك بمناقلة شحن، ويصبح جاهزاً عند استلامها", direct_peer: "ويصبح جاهزاً عند استلام مناقلته", direct_main: `من ${MAIN_WAREHOUSE}، ويصبح جاهزاً حين تُنزَّل عليك الفاتورة` } as const;
const how = (x: OrderWaitLine) => (x.route === "direct_peer" ? `من ${x.source_captain ? `الكابتن ${x.source_captain.name}` : "كابتن آخر"}، ${HOW.direct_peer}` : HOW[x.route]);

type Ways = { readonly: boolean; onAssign?: (c: WaitCaptain) => void; onPickup?: () => void; /** Checks his stock now, when the order is held by it too. */ onCheck?: () => void };
/** What is missing with where each comes from, then what he can do about it. */
export function WaitPanel({ orderNo, lines, readonly, onAssign, onPickup, onCheck, inline }: Ways & { orderNo: number; lines: OrderWaitLine[]; /** Inside the order's own page. */ inline?: boolean }) {
  // One captain may bring several products: he is called once.
  const peers = lines.filter((x, i) => x.route === "direct_peer" && x.source_captain && lines.findIndex((y) => y.source_captain?.id === x.source_captain!.id) === i);
  return (
    <View testID="wait-panel" style={{ gap: 12 }}>
      <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 10 }}>
        <StateWord testID="wait-tag" icon="hourglass" tone="info" label={waitTitle} />
        {inline ? null : <StateWord label={`الطلب ${orderNo}`} />}
      </View>
      <Ground>{lines.map((x) => <GoodsRow key={x.product_id} testID={"wait-line-" + x.product_id} title={x.name} label={`${routeText(x)}، ${x.qty}`} block={{ image: pictureById(x.product_id, x.name), figure: x.qty, times: true }} bits={[how(x)]} />)}</Ground>
      <Rows>{[
        ...peers.flatMap((x) => { const peer = x.source_captain!; return [
          !!peer.phone && <Row key={"c" + peer.id} testID={"wait-call-" + x.product_id} icon="phone" title={`اتصل بالكابتن ${peer.name}`} note={peer.phone} label={`اتصال ب${firstName(peer.name)}`} onPress={() => call(peer.phone)} />,
          !!onAssign && !readonly && <Row key={"a" + peer.id} testID={"wait-assign-" + x.product_id} icon="user" title={`أسند الطلب إلى ${peer.name}`} note="المنتجات عنده، فيوصله مباشرة" label="إسناد الطلب له" onPress={() => onAssign(peer)} />,
        ]; }),
        !!onPickup && <Row key="pickup" testID="wait-open-pickup" icon="inbox" title="افتح قائمة الاستلام" onPress={onPickup} />,
        !!onCheck && !readonly && <Row key="check" testID="wait-check" icon="checkc" title="افحص الرصيد الآن" note="إن وصلت المنتجات إلى مستودعك" onPress={onCheck} />,
      ]}</Rows>
    </View>
  );
}
export function WaitWindow({ customer, lines, onClose, ...ways }: Ways & { orderNo: number; customer?: string | null; /** None: they arrived. */ lines?: OrderWaitLine[]; onClose: () => void }) {
  return (
    <Sheet title="ما الذي ينقص؟" detail={customer ? `الطلب ${ways.orderNo}، ${customer}` : `الطلب ${ways.orderNo}`} onClose={onClose} footer={<LeafButton kind="second" label="حسناً" onPress={onClose} />}>
      {lines?.length ? <WaitPanel lines={lines} {...ways} inline /> : <Empty testID="wait-cleared" icon="checkc" title={readyTitle} detail="وصلت إلى مستودعك، والطلب جاهز للتوصيل." />}
    </Sheet>
  );
}

/** «قائمة الاستلام»: what to fetch from the main warehouse, from each captain (with his call), and what comes by itself. */
export function PickupPage({ list, captainName, customerOf, onOrder, onIncoming, onClose }: { list: PickupList; captainName: string; /** Whose order it is, when it is on the phone. */ customerOf: (no: number) => string | undefined; onOrder: (no: number) => void; onIncoming?: () => void; onClose: () => void }) {
  const c = useLeaf(), toast = useToast(), empty = pickupEmpty(list), fetch = pickupCount(list);
  async function share() {
    const text = pickupText(list, captainName), url = "whatsapp://send?text=" + encodeURIComponent(text);
    try {
      if (native) void Haptics.selectionAsync().catch(() => {});
      if (native && (await Linking.canOpenURL(url))) await Linking.openURL(url); else await Share.share({ message: text });
    } catch { toast.show({ title: "تعذّرت المشاركة", message: "حاول مجدداً.", meaning: "problem" }); }
  }
  const line = (p: PickupProduct) => {
    const one = p.orders.length === 1 ? p.orders[0] : undefined, who = one !== undefined && customerOf(one);
    return (
      <GoodsRow key={p.product_id} testID={"pickup-" + p.product_id} title={p.name} block={{ image: pictureById(p.product_id, p.name), figure: p.qty, times: true }} onPress={one !== undefined ? () => onOrder(one) : undefined}
        bits={[one !== undefined && `للطلب ${one}${who ? `، ${who}` : ""}`, !!p.barcode && p.barcode]}>
        {p.orders.length > 1 && <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", marginRight: -12 }}>{p.orders.map((no) => <LeafButton key={no} kind="text" size="small" label={`للطلب ${no}`} name={`فتح الطلب رقم ${no}`} onPress={() => onOrder(no)} />)}</View>}
      </GoodsRow>
    );
  };
  const about = (text: string) => <L size={14} color={c.muted} style={{ marginTop: 4 }}>{text}</L>;
  return (
    <InnerPage label="إغلاق" onClose={onClose}>
      <PaperPage title="قائمة الاستلام" sub={empty ? undefined : `${countAr(list.orders, ORDERS)} بانتظار التوفّر${fetch ? `، ${countAr(fetch, PRODUCTS)} للاستلام` : ""}`} foot={empty ? undefined : <LeafButton testID="pickup-share" kind="second" icon="wa" label="شارك القائمة عبر واتساب" onPress={() => void share()} />}>
        <PageScroll testID="pickup-list">
          {empty && <Empty testID="pickup-empty" icon="checkc" title="لا منتجات تنتظر الاستلام" detail="تظهر هنا المنتجات حين تؤكد مسوّقة طلباً بانتظار التوفّر."><LeafButton kind="second" size="medium" label="إغلاق" onPress={onClose} /></Empty>}
          {list.main.length > 0 && <Part first testID="pickup-main" title={`من ${MAIN_WAREHOUSE}`}>{list.main.map(line)}{about("تصبح جاهزة عندما تُنزَّل عليك فاتورة المنتجات.")}</Part>}
          {list.peers.map((peer, i) => (
            <Part key={peer.captain.id} first={!i && !list.main.length} testID={"pickup-peer-" + peer.captain.id} title={`من الكابتن ${peer.captain.name}`} end={peer.captain.phone ? <LeafButton testID={"pickup-call-" + peer.captain.id} kind="text" size="small" icon="phone" label="اتصال" name={`اتصال ${peer.captain.phone}`} onPress={() => call(peer.captain.phone)} /> : undefined}>
              {peer.items.map(line)}{about("يرسلها لك بمناقلة، فتستلمها وتطابقها في «المناقلات».")}
            </Part>
          ))}
          {list.shipping.length > 0 && <Part first={!list.main.length && !list.peers.length} testID="pickup-shipping" title="تصلك بمناقلة من الشركة">{list.shipping.map(line)}{about("لا تذهب لاستلامها. طابق المناقلة عند وصولها.")}{onIncoming && <LeafButton kind="second" size="medium" icon="swap" label="المناقلات الواردة" onPress={onIncoming} style={{ marginTop: 8 }} />}</Part>}
        </PageScroll>
      </PaperPage>
    </InnerPage>
  );
}

/** On the round's page: the orders that wait and what he has to fetch for them. */
export function WaitFollowEntry({ orders, products, ready, onPress }: { orders: number; products: number; ready: number; onPress: () => void }) {
  if (!orders && !ready) return null;
  const label = orders ? `${countAr(orders, ORDERS)} بانتظار التوفّر${products ? `، ${countAr(products, PRODUCTS)} للاستلام` : ""}` : `${countAr(ready, ORDERS)} ${ready === 1 ? "صار جاهزاً" : "صارت جاهزة"}`;
  return <Row testID="home-wait-follow" icon={orders ? "hourglass" : "checkc"} tone={orders ? "info" : "good"} title="قائمة الاستلام" note={label} label={`طلبات بحاجة للمتابعة: ${label}. افتح قائمة الاستلام`} onPress={onPress} />;
}
