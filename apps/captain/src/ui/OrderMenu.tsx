// Everything he can do with one order, in one window: the daily things as four keys, then a line for each of the rest. It opens from a long touch
// on its row, or from «•••». Only what is possible now stands here; what the order's own page shows is not repeated as a second button.
import React from "react";
import { View } from "react-native";
import { Chip, Keys, L, LeafButton, LeafIcon, Note, Row, Rows, Section, useLeaf } from "@naturecare/ui";
import { canHandOff, canEditItems } from "../domain/operations";
import { adminPayment, canChangePayment, canOpenPayment, openStatuses, paymentAction } from "../domain/model";
import { isShipping, shippingActionLabel, shippingOps } from "../domain/shipping";
import { actOf, take, type Act, type Known } from "../domain/stand";
import type { Order } from "../domain/types";
import { Sheet } from "./Sheet";

export type MenuActions = {
  call: (o: Order) => void; whatsapp: (o: Order) => void; map: (o: Order) => void; result: (o: Order) => void; act: (o: Order, act: Act) => void; open: (o: Order) => void;
  copy: (o: Order, what: "phone" | "address" | "amount" | "waybill") => void; pin: (o: Order) => void; eta: (o: Order) => void; plan: (o: Order) => void; remind: (o: Order) => void; postpone: (o: Order) => void; resume: (o: Order) => void; give: (o: Order) => void; decide: (o: Order) => void;
  edit: (o: Order) => void; payment: (o: Order, kind: "confirm" | "method") => void; revision: (o: Order) => void; sources: (o: Order) => void; stock: (o: Order) => void; message: (o: Order) => void; resolve: (o: Order) => void;
  /** The page of the customer's reply, or the window that sends him the order's link. */ reply: (o: Order, start?: "whats") => void;
  track?: (o: Order) => void; reassign?: (o: Order) => void; pickup?: (o: Order) => void;
};
export type MenuFacts = { pinned: boolean; canPin: boolean; address: boolean; /** What he chose to stand first for an order that is not confirmed yet. */ first?: "log" | "whatsapp" | "page"; /** The customer sees his arrival on the order's page. */ eta: boolean; tracked: boolean; pickupDue: boolean; reminded: boolean; /** Opened from the order's own page. */ inside?: boolean };

export function OrderMenu({ order: o, known, facts, on, readonly, phone, onClose }: { order: Order; known: Known; facts: MenuFacts; on: MenuActions; readonly: boolean; /** His number as he reads it. */ phone: string; onClose: () => void }) {
  const c = useLeaf(), open = openStatuses.includes(o.status) && !isShipping(o), can = open && !readonly && !known.saving, ship = isShipping(o), said = take(o, known.reply), act = actOf(o, known), missed = o.status === "no_answer" || o.status === "closed";
  // Each of them takes the window away first: what it opens comes up alone.
  const go = (work?: () => void) => () => { onClose(); if (work) setTimeout(work, 0); };
  const main = act && act.key !== "stopped" && !(facts.inside && act.key === "customer") ? act : undefined;
  return (
    <Sheet testID="order-menu" title={`الطلب ${o.order_no}`} detail={[o.customer_name, phone].filter(Boolean).join("، ")} onClose={onClose}
      footer={main && !facts.inside ? <LeafButton icon={main.icon} label={main.label} disabled={!!known.saving || (readonly && main.key !== "receipt")} onPress={go(() => on.act(o, main))} testID="menu-act" /> : undefined}>
      <View style={{ gap: 6 }}>
        {readonly && <Note icon="unavailable" tone="warn">بلا اتصال: تتصل وتفتح الخريطة، وما يغيّر الطلب ينتظر عودته.</Note>}
        {known.saving && <Note icon="hourglass" tone="warn">يُحفظ شيء على هذا الطلب الآن.</Note>}
        {said.kind === "stop" && <Note icon="info" tone="bad" title="لا تسلّم ولا تحصّل الآن" action={<LeafButton size="small" kind="second" label="افتح التفاصيل" onPress={go(() => on.resolve(o))} />}>{said.why}</Note>}
        {!facts.inside && !!facts.first && <Rows><Row testID="menu-first" icon={{ log: "replyHistory", whatsapp: "wa", page: "share" }[facts.first]} title={{ log: "رد الزبون وسجله", whatsapp: "رسالة واتساب", page: "أرسل له رابط الطلب" }[facts.first]} note="لم يؤكد الزبون الطلب بعد"
          onPress={go(() => (facts.first === "whatsapp" ? on.whatsapp(o) : on.reply(o, facts.first === "page" ? "whats" : undefined)))} /></Rows>}
        <Keys items={[
          !!o.customer_phone && { icon: "phone", label: "اتصال", onPress: go(() => on.call(o)), testID: "menu-call" },
          !!o.customer_phone && { icon: "wa", label: "واتساب", onPress: go(() => on.whatsapp(o)), testID: "menu-whatsapp" },
          { icon: "pin", label: "الخريطة", onPress: go(() => on.map(o)), testID: "menu-map" },
          can && { icon: "flag", label: "نتيجة", name: "سجّل نتيجة أو غيّر الحالة", onPress: go(() => on.result(o)), testID: "menu-result" },
        ]} />
        <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", alignItems: "center", gap: 8, minHeight: 56 }}>
          <LeafIcon name="copy" size={20} color={c.primary} /><L weight={700} style={{ marginLeft: 6 }}>انسخ</L>
          {!!o.customer_phone && <Chip label="الرقم" name="انسخ رقم الزبون" onPress={go(() => on.copy(o, "phone"))} />}
          {facts.address && <Chip label="العنوان" name="انسخ العنوان" onPress={go(() => on.copy(o, "address"))} />}
          {said.due > 0 && !known.hidden && open && <Chip label="المبلغ" name="انسخ المبلغ" onPress={go(() => on.copy(o, "amount"))} />}
          {ship && !!o.waybill_no && <Chip label="البوليصة" name="انسخ رقم البوليصة" onPress={go(() => on.copy(o, "waybill"))} />}
        </View>
        <Rows>
          {!facts.inside && <Row icon="receipt" title="صفحة الطلب" note="المنتجات والعنوان وكل ما كُتب عنه" onPress={go(() => on.open(o))} testID="menu-open" />}
          {facts.canPin && <Row icon="star" title={facts.pinned ? "ألغِ تثبيته" : "ثبّته ليكون التالي"} note={facts.pinned ? undefined : "لهذه الجولة فقط"} onPress={go(() => on.pin(o))} chevron={false} testID="menu-pin" />}
          {facts.eta && can && <Row icon="clock" title="أخبره متى تصل" note="يظهر الوقت في صفحة طلبه" onPress={go(() => on.eta(o))} testID="menu-eta" />}
          {can && o.status === "in_delivery" && <Row icon="note" title="ملاحظتي ووقتي" note={o.captain_note || undefined} onPress={go(() => on.plan(o))} testID="menu-plan" />}
          {can && missed && !!o.customer_phone && <Row icon="wa" title="رسالة واتساب" note="رسالة جاهزة لمن لم يرد" onPress={go(() => on.message(o))} testID="menu-message" />}
          {can && missed && <Row icon="bell" title={known.call ? "عدّل موعد الاتصال" : "ذكّرني أن أتصل"} onPress={go(() => on.remind(o))} testID="menu-remind" />}
          {can && known.postpone && <Row icon="motorcycle" title="استأنف توصيله الآن" onPress={go(() => on.resume(o))} chevron={false} testID="menu-resume" />}
          {can && <Row icon="calendar" title={known.postpone ? "عدّل التأجيل" : "أجّل لموعد متفق عليه"} onPress={go(() => on.postpone(o))} testID="menu-postpone" />}
          {can && !known.locked && canHandOff(o) && <Row icon="user" title="أسنده إلى كابتن آخر" onPress={go(() => on.give(o))} testID="menu-give" />}
          {can && <Row icon="msg" title="اطلب قراراً من الإدارة" onPress={go(() => on.decide(o))} testID="menu-decide" />}
        </Rows>
        {(can || known.revision || known.wait?.length || known.hold) && ((!known.locked && (canEditItems(o) || canChangePayment(o))) || canOpenPayment(o) || known.revision || known.wait?.length || known.hold) && <>
          <Section title="المنتجات والدفع" />
          <Rows>
            {can && !known.locked && canEditItems(o) && <Row icon="edit" title="عدّل المنتجات" onPress={go(() => on.edit(o))} testID="menu-edit" />}
            {!!known.wait?.length && <Row icon="store" title="من أين تصل المنتجات؟" onPress={go(() => on.sources(o))} testID="menu-sources" />}
            {known.hold && <Row icon="boxes" title="ما الذي ينقصه من المخزون؟" onPress={go(() => on.stock(o))} testID="menu-stock" />}
            {can && said.kind !== "stop" && canOpenPayment(o) && <Row icon={adminPayment(o) ? "wallet" : "checkc"} title={paymentAction(o)} onPress={go(() => on.payment(o, "confirm"))} testID="menu-payment" />}
            {can && !known.locked && said.kind !== "stop" && canChangePayment(o) && <Row icon="wallet" title="غيّر طريقة الدفع" onPress={go(() => on.payment(o, "method"))} testID="menu-method" />}
            {known.revision && <Row icon="edit" title="تعديلات الطلب" note="من غيّره، وماذا تغيّر" onPress={go(() => on.revision(o))} testID="menu-revision" />}
          </Rows>
        </>}
        {ship && <><Section title="الشحنة" /><Rows>
          {on.pickup && facts.pickupDue && !readonly && !!o.customer_phone && <Row icon="wa" title={facts.reminded ? "ذكّر الزبون مجدداً" : "ذكّر الزبون بالاستلام"} onPress={go(() => on.pickup!(o))} />}
          {on.reassign && shippingOps(o).includes("reassign") && !readonly && <Row icon="swap" title="استبدل المستلم" onPress={go(() => on.reassign!(o))} />}
          {on.track && facts.tracked && <Row icon="pin" title="تتبّع الشحنة" onPress={go(() => on.track!(o))} />}
          {!main && !!shippingActionLabel(o) && <Row icon="truck" title={shippingActionLabel(o)!} onPress={go(() => on.open(o))} />}
        </Rows></>}
      </View>
    </Sheet>
  );
}
