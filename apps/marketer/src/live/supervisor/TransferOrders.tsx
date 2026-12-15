import React, { useRef, useState } from "react";
import { View } from "react-native";
import { ChevronLeft, RefreshCw } from "lucide-react-native";
import { ScreenTransition } from "@naturecare/ui";
import { usePalette } from "../../design/Theme";
import { Banner, Button, Txt } from "../../design/kit";
import { font, space } from "../../design/tokens";
import { rpc } from "../api";
import { Sheet, rtlRow } from "../storefront/controls";
import { dayTime, type OpenOrder } from "./data";
import { Line, ListCard, Loading, Problem, money } from "./parts";
import { teamSettings } from "./teamSettings";
import { useLoad } from "./useLoad";

const settings = teamSettings(rpc);

/** The transfer check can include a blocker outside this team's order history.
 * Only the server can decide whether its details are available to this supervisor. */
export function TransferOrders({ member, orders, hidden, recheck }: {
  member: string; orders: OpenOrder[]; hidden: boolean; recheck: () => void;
}) {
  const c = usePalette();
  const [picked, setPicked] = useState<OpenOrder>();
  const close = useRef<(() => void) | null>(null);
  const checkOnClose = useRef(false);
  const read = useLoad(() => settings.blocker(member, picked!.id), member + "/" + (picked?.id ?? ""), 0, !!picked);
  const details = read.data;
  return (
    <>
      {orders.map(o => (
        <ListCard key={o.id} testID={"move-open-" + o.order_no} label={"فتح الطلب " + o.order_no + "، " + o.reason}
          onPress={() => setPicked(o)}>
          <View style={[rtlRow, { gap: space.md }]}>
            <View style={{ flex: 1 }}>
              <Txt style={{ fontFamily: font.bold }}>{"الطلب رقم " + o.order_no + " · " + o.reason}</Txt>
              <Txt kind="small" tone="soft">{dayTime(o.created_at)}</Txt>
            </View>
            <ChevronLeft size={20} color={c.inkSoft} aria-hidden />
          </View>
        </ListCard>
      ))}
      {picked && <Sheet title={"الطلب رقم " + picked.order_no} titleSelectable closeRef={close} onClose={() => {
        setPicked(undefined);
        if (checkOnClose.current) { checkOnClose.current = false; recheck(); }
      }} footer={<Button title="إعادة فحص النقل" icon={RefreshCw} testID="move-detail-check"
        onPress={() => { checkOnClose.current = true; close.current?.(); }} />}>
        {read.error ? <Problem message={read.error} retry={read.reload} />
          : !details ? <Loading label="جارٍ تحميل الطلب" count={2} />
          : <ScreenTransition kind="fade" fill={false} style={{ gap: space.md }}>
            <Banner tone="warning" message={details.waiting ? "بانتظار التوريد · " + details.reason : details.reason} />
            <Line label="فريق المنشأ" value={details.team} />
            <Line label="تاريخ الطلب" value={dayTime(details.created_at)} />
            <Line label="طريقة الاستلام" value={details.shipping ? "شحن" : "توصيل"} />
            <ListCard>
              {details.items.map((item, index) => <Line key={index} label={item.name} value={"× " + item.qty} />)}
              <Line strong label="الإجمالي" value={hidden ? "••••" : money(details.total)} />
            </ListCard>
            <Txt kind="small" tone="soft">أعيدي فحص النقل عند إغلاق هذا الطلب.</Txt>
          </ScreenTransition>}
      </Sheet>}
    </>
  );
}
