// One order in a list, in the approved design: its number on a leaf, the customer, where, and what he takes there. Three densities: a line, a
// roomy line with its next act, and one row of a statement. A press opens the order, the number goes straight to the customer, a long press
// opens its menu; pulled aside it calls or records a result, and both also stand as buttons.
import React from "react";
import { Platform, Text, View } from "react-native";
import * as Haptics from "expo-haptics";
import { SwipeActions } from "@naturecare/ui/src/SwipeActions";
import { L, LeafButton, LeafIcon, OrderPlace, OrderRow, RoundButton, useLeaf, useThumbRow, type NameParts } from "@naturecare/ui";
import { countAr, ORDERS } from "../domain/arabic";
import { money as pounds, openStatuses } from "../domain/model";
import { actOf, amountOf, linesOf, rowTone, take, type Act, type Known, type Line } from "../domain/stand";
import type { Order } from "../domain/types";
import { alike } from "../domain/alike";

export type Density = "comfortable" | "compact" | "dense";
export type TagActions = {
  onOpen: (order: Order) => void; onCustomer: (order: Order) => void; onCall: (order: Order) => void; onMenu: (order: Order) => void; onAct: (order: Order, act: Act) => void; onResult: (order: Order) => void;
};
export type TagLook = { density: Density; hidden: boolean; call: boolean; items: boolean; note: boolean; swipe: boolean; quick: boolean; haptics: boolean; readonly?: boolean; /** Nothing at the end of the line: his next customers, on the round's page. */ bare?: boolean; /** The order whose page lies beside the list, on an open phone. */ open?: string };

/** An amount at the end of a line stands without its currency. */
export const figures = (n: number) => pounds(n, "");
const products = (order: Order) => order.order_items.map((item) => item.products.name + (Number(item.qty) > 1 ? ` ×${item.qty}` : "")).join("، ");

/** More orders than a screen of cards can hold: the statement shows them all. */
export function DenseHint({ count, onShow, onHide }: { count: number; onShow: () => void; onHide: () => void }) {
  return (
    <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 4, marginBottom: 6 }}>
      <LeafButton kind="second" size="small" icon="receipt" label={`${countAr(count, ORDERS)}، اعرضها في كشف واحد`} onPress={onShow} testID="dense-hint" style={{ flex: 1 }} />
      <RoundButton icon="x" label="أخفِ هذا الاقتراح" onPress={onHide} testID="dense-hint-hide" />
    </View>
  );
}

/** The words of a line, with what no longer holds struck through. */
export function Said({ line }: { line: Line }) {
  const at = line.was ? line.text.indexOf(line.was) : -1;
  return at < 0 ? <>{line.text}</> : <>{line.text.slice(0, at)}<Text style={{ textDecorationLine: "line-through" }}>{line.was}</Text>{line.text.slice(at + line.was!.length)}</>;
}

/** Drawn again only when it would show something else: a list answers a touch without drawing each of its orders. */
export const OrderTag = React.memo(function OrderTag({ order, known, money, name, place, now, look, on, swipes = true, quiet, gone, testID, children }: {
  order: Order; known: Known; money: (n: number) => string; name: NameParts | string; place: string;
  /** The customer he is on his way to. */ now?: boolean; look: TagLook; on: TagActions; swipes?: boolean;
  /** Only what stands under the name is left out. */ quiet?: boolean; /** It has just left this list; its line stands until he goes on. */ gone?: boolean; testID?: string; children?: React.ReactNode;
}) {
  const c = useLeaf(), flexDirection = useThumbRow(), dense = look.density === "dense", roomy = look.density === "comfortable", open = openStatuses.includes(order.status);
  const amount = amountOf(order, known, figures), tone = now ? "now" : gone && order.status !== "delivered" ? "off" : rowTone(order, known), act = actOf(order, known), stop = take(order, known.reply).kind === "stop";
  const lines = quiet || gone ? [] : linesOf(order, { ...known, note: roomy && look.note }, figures), away = order.status === "in_delivery" && !stop && !gone, id = testID ?? "order-" + order.id;
  const tap = () => { if (look.haptics && Platform.OS !== "web") void Haptics.selectionAsync().catch(() => {}); };
  const call = open && (look.call || stop) && !!order.customer_phone;
  const phone = <RoundButton key="call" icon="phone" label={`اتصل بـ ${order.customer_name}`} box onPress={() => on.onCall(order)} testID={"tag-call-" + order.id} />;
  const more = <RoundButton key="more" icon="more" label={`إجراءات الطلب ${order.order_no}`} onPress={() => on.onMenu(order)} testID={"tag-more-" + order.id} />;
  const row = (
    <OrderRow testID={id} selected={look.open ? look.open === order.id : undefined} no={order.order_no} name={name} place={place} dense={dense} tone={tone} done={order.status === "delivered"}
      amount={amount.text} amountColor={amount.tone === "stop" ? c.red : amount.tone === "wait" ? c.warn : amount.tone === "free" ? c.info : amount.tone === "done" ? c.green : amount.tone === "off" ? c.muted : c.text}
      lines={dense ? undefined : lines.map((line) => ({ ...line, text: <Said line={line} /> }))} onPress={() => on.onOpen(order)} onHeld={tap} onLongPress={() => on.onMenu(order)} onNumber={away ? () => on.onCustomer(order) : undefined}
      label={[`الطلب ${order.order_no}`, order.customer_name, place, amount.text === "•••••" ? "" : amountOf(order, known, money).text, ...lines.map((line) => line.text)].filter(Boolean).join("، ")}
      marks={dense && lines.length ? <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: "row-reverse", gap: 5, paddingTop: 3 }}>{lines.slice(0, 3).map((line) => <LeafIcon key={line.key} name={line.icon} size={17} color={line.tone === "quiet" ? c.muted : line.tone === "bad" ? c.red : line.tone === "info" ? c.info : c.warn} />)}</View> : undefined}
      tools={dense || roomy || look.bare || gone ? undefined : call ? phone : more}
      extra={!dense && (roomy || look.items) ? <L size={14} color={c.muted} numberOfLines={roomy ? 3 : 2} style={{ marginTop: 2 }}>{products(order)}</L> : undefined}>
      {children}
      {roomy && !gone && (
        <View style={{ flexDirection, alignItems: "center", gap: 8, marginTop: 4 }}>
          {act ? <LeafButton label={act.label} icon={act.icon} size="small" kind={now ? "main" : "second"} disabled={known.saving || (look.readonly && !["stopped", "receipt", "offer"].includes(act.key))} busy={known.saving} onPress={() => on.onAct(order, act)} testID={"tag-act-" + order.id} style={{ flex: 1 }} /> : <View style={{ flex: 1 }} />}
          {call && phone}
          {more}
        </View>
      )}
    </OrderRow>
  );
  if (!swipes || gone || !look.swipe) return <OrderPlace id={order.id}>{row}</OrderPlace>;
  return (
    <OrderPlace id={order.id}><SwipeActions testID={"swipe-" + order.id} enabled={!known.saving} haptics={look.haptics} quick={look.quick} guardEdges={16} radius={0}
      back={open && order.customer_phone ? { label: "اتصل", icon: null, color: c.action, onAction: () => on.onCall(order), drop: { icon: "phone", fill: c.greenFill, ink: c.green, ready: c.action, onReady: "#FFFFFF" } } : undefined}
      forward={open && !look.readonly ? { label: "سجّل نتيجة", icon: null, color: c.warn, onAction: () => on.onResult(order), drop: { icon: "flag", fill: c.warnFill, ink: c.warn, ready: c.warn, onReady: c.bg } } : undefined}>
      {row}
    </SwipeActions></OrderPlace>
  );
}, (was, now) => alike(was, now));
