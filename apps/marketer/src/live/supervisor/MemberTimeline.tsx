import React, { useRef, useState } from "react";
import { View } from "react-native";
import { ChevronLeft, Gift, PackageCheck, RefreshCw, Repeat2, ShoppingBag, Ticket, Undo2, XCircle } from "lucide-react-native";
import { ScreenTransition, StatePanel } from "@naturecare/ui";
import { ActionPressable as Pressable } from "../../design/ActionPressable";
import { Button, Txt } from "../../design/kit";
import { usePalette } from "../../design/Theme";
import { font, radius, space, touch } from "../../design/tokens";
import { isolateLtr } from "../../design/format";
import { rpc } from "../api";
import { rtlRow, Sheet } from "../storefront/controls";
import { type VoucherState } from "./data";
import { reportDate, reportTime } from "./memberReport";
import { shownMoney } from "./overview";
import { FilterRail, Line, ListCard, Loading, Problem } from "./parts";
import { useLoad } from "./useLoad";
import { voucherStateLabel } from "./voucher";

const kinds = {
  created: { title: "إنشاء طلب", icon: ShoppingBag },
  delivered: { title: "تسليم الطلب", icon: PackageCheck },
  returned: { title: "إرجاع منتجات", icon: Undo2 },
  cancelled: { title: "إلغاء طلب", icon: XCircle },
  cash: { title: "مكافأة نقدية", icon: Gift },
  voucher: { title: "قسيمة شراء", icon: Ticket },
  exchange: { title: "تبديل منتجات", icon: Repeat2 },
};
type Filter = "all" | "orders" | "returns" | "rewards";
type Event = {
  id: string; kind: keyof typeof kinds; at: string; order_id?: string; order_no?: number;
  amount?: number; qty?: number; state?: VoucherState | "paid";
};
type Page = { rows: Event[]; more: boolean };
type Props = { team: string; member: string; hidden: boolean; openOrder?: (id: string) => void; rewards: boolean };
const eventKey = (event: Event) => event.kind + ":" + event.id;
const orderRef = (n: number) => "الطلب " + isolateLtr("#" + n);
const stateText = (row: Event) => row.state === "paid" ? "مدفوعة" : row.state ? voucherStateLabel[row.state] : "";
const valueTitle = (row: Event) => row.kind === "voucher" ? "قيمة القسيمة" : row.kind === "returned" ? "قيمة المرتجع" : "المبلغ المدفوع";

export function MemberTimeline(props: Props) {
  const [filter, setFilter] = useState<Filter>(props.rewards ? "rewards" : "all");
  return <View style={{gap:space.sm}} testID="member-timeline">
    <FilterRail prefix="member-activity" value={filter} onChange={setFilter} options={[
      {key:"all",label:"الكل"}, {key:"orders",label:"الطلبات"}, {key:"rewards",label:"المكافآت"}, {key:"returns",label:"المرتجعات والتبديل"},
    ]}/>
    <Txt kind="caption" tone="soft">سجلّ هذه المسوّقة في الفريق · كل الفترات بتوقيت دمشق</Txt>
    <Events {...props} filter={filter} key={props.team + props.member + filter} />
  </View>;
}

function Events({ team, member, hidden, filter, openOrder }: Props & { filter: Filter }) {
  const read = (after?: Event) => rpc<Page>("supervisor_member_timeline", {
    p_team:team, p_member:member, p_kind:filter, p_before:after?.at ?? null,
    p_id:after?.id ?? null, p_type:after?.kind ?? null,
  });
  const result = useLoad(() => read(), team + member + filter);
  const [selected, setSelected] = useState<Event>();
  const [paging, setPaging] = useState<"idle" | "reading" | "error">("idle");
  const inFlight = useRef(false);
  const page = result.page;
  const rows = result.data?.rows ?? [];
  const c = usePalette();
  const next = async () => {
    if (!page || result.loading || inFlight.current || !result.data?.more || !rows.length) return;
    inFlight.current = true;
    setPaging("reading");
    try {
      const more = await read(rows[rows.length-1]);
      result.append(page, old => {
        const previous = new Set(old.rows.map(eventKey));
        return { more: more.more, rows: [...old.rows,...more.rows.filter(row => !previous.has(eventKey(row)))] };
      });
      setPaging("idle");
    } catch { setPaging("error"); }
    finally { inFlight.current = false; }
  };
  if (result.error) return <Problem message={result.error} retry={result.reload} />;
  if (!result.data) return <Loading count={3} label="جارٍ تحميل سجلّ العمليات" />;
  const refresh = <Button title="تحديث السجلّ" icon={RefreshCw} variant="ghost" small disabled={paging === "reading"}
    loading={result.loading} onPress={() => { setPaging("idle"); result.reload(); }} />;
  if (!rows.length) return <>
    <StatePanel title="لا عمليات في هذا العرض" body="تظهر هنا عمليات المسوّقة المسجّلة لهذا الفريق." />
    {refresh}
  </>;
  return <ScreenTransition kind="riseIn" fill={false} style={{ gap:space.md }}>
    <ListCard>
      {rows.map((event,index) => {
        const date = reportDate(event.at);
        const first = !index || date !== reportDate(rows[index-1].at);
        const { title, icon: Icon } = kinds[event.kind];
        const reward = event.kind === "cash" || event.kind === "voucher";
        const reverse = event.kind === "returned" || event.kind === "cancelled";
        const time = reportTime(event.at);
        const subtitle = [event.order_no != null ? orderRef(event.order_no) : stateText(event),
          event.amount != null && !hidden ? shownMoney(event.amount,hidden) : ""].filter(Boolean).join(" · ");
        return <View key={eventKey(event)} style={{ gap:space.sm }}>
          {first && <Txt kind="small" tone="soft" style={{fontFamily:font.bold}} accessibilityRole="header">{date}</Txt>}
          <Pressable onPress={() => setSelected(event)} testID={"member-event-" + eventKey(event)}
            accessibilityRole="button" accessibilityLabel={[title,subtitle,time].filter(Boolean).join("، ")}
            style={({pressed})=>[rtlRow,{ minHeight:touch, gap:space.sm, opacity:pressed ? 0.7 : 1 }]}>
            {!first && <View style={{position:"absolute", right:19, width:2, top:-space.md-2, height:20, backgroundColor:c.lineStrong}} />}
            <View style={{width:40,height:40,alignItems:"center",justifyContent:"center",borderRadius:radius.pill,
              backgroundColor:reward ? c.goldSoft : reverse ? c.dangerSoft : c.brandSoft}}>
              <Icon size={20} color={reward ? c.goldInk : reverse ? c.danger : c.brand} aria-hidden />
            </View>
            <View style={{flex:1}}>
              <View style={[rtlRow,{flexWrap:"wrap",justifyContent:"space-between",columnGap:space.xs}]}>
                <Txt style={{fontFamily:font.bold,flexShrink:1}}>{title}</Txt>
                <Txt kind="small" tone="soft" numeric>{time}</Txt>
              </View>
              {!!subtitle && <Txt kind="small" tone="soft">{subtitle}</Txt>}
            </View>
            <ChevronLeft size={17} color={c.brand} aria-hidden />
          </Pressable>
        </View>;
      })}
    </ListCard>
    {result.data.more && <Button title={paging === "error" ? "تعذّر تحميل الأقدم · إعادة المحاولة" : "عمليات أقدم"}
      small variant="ghost" disabled={result.loading} loading={paging === "reading"} onPress={next} testID="member-events-more"/>}
    {refresh}
    {selected && <Sheet title={kinds[selected.kind].title} onClose={() => setSelected(undefined)}>
      <ListCard testID="member-event-detail">
        {selected.order_no != null && <Txt kind="heading">{orderRef(selected.order_no)}</Txt>}
        <Line label={reportDate(selected.at)} value={reportTime(selected.at)} />
        {!!selected.qty && <Line label="عدد القطع" value={String(selected.qty)} />}
        {selected.amount != null && <Line label={valueTitle(selected)} value={shownMoney(selected.amount,hidden)} strong />}
        {!!selected.state && <Line label="الحالة الآن" value={stateText(selected)} />}
        {selected.order_id && openOrder && <Button title="فتح طلب الفريق" testID="member-event-open"
          onPress={() => { setSelected(undefined); openOrder(selected.order_id!); }} />}
      </ListCard>
    </Sheet>}
  </ScreenTransition>;
}
