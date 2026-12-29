import React, { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { Button, Field, Txt } from "../../design/kit";
import { formatDate, formatMoney } from "../../design/format";
import type { Order } from "../model";
import { vault } from "../vault";
import { Sheet, rtlRow } from "../storefront/controls";
import { ContactButtons } from "../storefront/ContactButtons";
import { SyrianMobileText } from "../SyrianMobileText";
import { isShippingOutcome, type ShippingOrder } from "../storefront/shipping";
import { destination } from "../storefront/ordersJasmine";
import type { OrderFilters } from "../storefront/orderHistory";
import { OrdersMenu, OrderCover } from "./OrdersJasmine";

export type OrderPanel = { kind: "quick" | "bill" | "contact" | "note" | "alarm"; id: string };
type Mark = { pinned?: boolean; note?: string; due?: number };
type Journal = { marks: Record<string,Mark>; filters?: OrderFilters };
const blank: Journal = { marks:{} };

/** Local, owner-scoped organisation. Neither a note nor a reminder is sent to a customer or a captain. */
export function useOrderJournal(owner?: string) {
  const [state,setState] = useState<{ owner?: string; data: Journal }>();
  const data = owner && state?.owner === owner ? state.data : blank;
  const [failed,setFailed] = useState(false);
  const [now,setNow] = useState(Date.now);
  const sequence = useRef(0);
  const writes = useRef(Promise.resolve());
  useEffect(() => {
    if (!owner) return;
    const current = ++sequence.current;
    let live = true;
    void vault.get<Journal>("orders.organiser." + owner).then(value => {
      if (!live || current !== sequence.current) return;
      setFailed(false);
      setState({owner,data:value?.marks && typeof value.marks === "object" ? value : blank});
    }).catch(() => { if (live && current === sequence.current) setFailed(true); });
    return () => { live = false; };
  },[owner]);
  function persist(next: Journal) {
    if (!owner) return;
    setState({owner,data:next});
    const current = ++sequence.current;
    writes.current = writes.current.then(async () => {
      try {
        await vault.set("orders.organiser."+owner,next);
        if (current === sequence.current) setFailed(false);
      } catch {
        if (current === sequence.current) setFailed(true);
      }
    });
  }
  const nextDue = Object.values(data.marks).reduce((min,item) => item.due && item.due > now ? Math.min(item.due,min) : min,Infinity);
  useEffect(() => {
    if (!Number.isFinite(nextDue)) return;
    const timer = setTimeout(() => setNow(Date.now()),Math.min(2147483647,Math.max(10,nextDue-Date.now()+10)));
    return () => clearTimeout(timer);
  },[nextDue,now]);
  return { ...data,failed,now,ready:!!owner && state?.owner === owner,
    saveFilters: (filters:OrderFilters) => persist({...data,filters}),
    mark: (id:string,changes:Mark) => {
      const marks = {...data.marks,[id]:{ ...data.marks[id],...changes }};
      if (!marks[id].note && !marks[id].due && !marks[id].pinned) delete marks[id];
      persist({...data,marks});
    },
  };
}

export function OrderActions({ order, shipping, kind, open, close, show, journal, hidden, repeat }: {
  order: Order; shipping?: ShippingOrder; kind: OrderPanel["kind"]; open: () => void; close: () => void; show: (panel: OrderPanel) => void;
  journal: ReturnType<typeof useOrderJournal>; hidden: boolean; repeat?: (order: Order) => void;
}) {
  const id = order.id, mark = journal.marks[id];
  const [note,setNote] = useState(mark?.note ?? "");
  const dismiss = useRef<(() => void) | null>(null);
  const go = (kind:OrderPanel["kind"]) => () => show({id,kind});
  const cover = <OrderCover order={order} shipping={shipping} />;
  if (kind === "contact") return <Sheet title="التواصل مع الزبون" onClose={close}>
    {cover}
    <View style={{ ...rtlRow,justifyContent:"space-between",flexWrap:"wrap" }}>
      <SyrianMobileText value={order.customer_phone} />
      <ContactButtons name={order.customer_name} phone={order.customer_phone} orderNo={order.order_no} />
    </View>
    <Txt selectable>{destination(order,shipping)}</Txt>
    <Button title="تفاصيل الطلب" onPress={() => {close();open();}} />
  </Sheet>;
  if (kind === "note") return <Sheet title="ملاحظة خاصة" onClose={close} closeRef={dismiss}>
    {cover}
    <Field multiline label="نتيجة التواصل" value={note} onChangeText={setNote} maxLength={500} hint="تُحفظ على هذا الجهاز لهذا الحساب فقط." />
    <Button title="حفظ الملاحظة" onPress={() => {journal.mark(id,{note:note.trim()});dismiss.current?.();}} />
  </Sheet>;
  if (kind === "alarm") {
    const at = (minutes:number) => () => journal.mark(id,{due:minutes ? Date.now()+minutes*60000 : undefined});
    return <OrdersMenu title="تذكير بالمتابعة" close={close} choices={[
      {name:"بعد 30 دقيقة",icon:"clock",choose:at(30)},
      {name:"بعد ساعتين",icon:"clock",choose:at(120)},
      {name:"بعد يوم",icon:"calendar",choose:at(1440)},
      ...(mark?.due ? [{name:"إلغاء التذكير",icon:"off" as const,choose:at(0)}] : []),
    ]}>
      {cover}
      <Txt kind="small" tone="soft">يظهر التذكير داخل طلباتي على هذا الجهاز فقط.</Txt>
    </OrdersMenu>;
  }
  return <OrdersMenu title="خيارات الطلب" close={close} choices={[
    {name:"تفاصيل الطلب",icon:"order",choose:open},
    ...(!isShippingOutcome(shipping) ? [{name:"الفاتورة والربح",icon:"clipboard" as const,note:hidden ? undefined : formatMoney(order.total),choose:go("bill")}] : []),
    {name:"اتصال وواتساب",icon:"phone",choose:go("contact")},
    ...(journal.ready ? [
      {name:mark?.pinned ? "إزالة التثبيت" : "تثبيت في القائمة",icon:"pin" as const,choose:() => journal.mark(id,{pinned:!mark?.pinned})},
      {name:"ذكّريني بالمتابعة",icon:"clock" as const,note:mark?.due ? formatDate(new Date(mark.due).toISOString()) : undefined,choose:go("alarm")},
      {name:"ملاحظة خاصة",icon:"book" as const,note:mark?.note ? "تعديل الملاحظة" : undefined,choose:go("note")},
    ] : []),
    ...(repeat && order.status === "delivered" && !isShippingOutcome(shipping) ? [{name:"إعادة الطلب",icon:"repeat" as const,choose:() => repeat(order)}] : []),
  ]}>{cover}</OrdersMenu>;
}
