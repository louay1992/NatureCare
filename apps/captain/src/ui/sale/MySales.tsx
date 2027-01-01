// «مبيعاتي»: his own sales by how they stand, day under day, and one sale found by its number or by what was in it.
import React, { useContext, useMemo, useState } from "react";
import { View } from "react-native";
import { ViewportList } from "@naturecare/ui/src/ImageWindow";
import { L, LeafButton, PageFrameProvider, PageList, PageTool, PaperPage, SearchField, Section, Strip, useGutter, useLeaf, usePageFrame, usePageList } from "@naturecare/ui";
import { countAr } from "../../domain/arabic";
import { money } from "../../domain/model";
import { clock } from "../../domain/operations34";
import { SALES, othersText, saleAt, saleDays, saleFind, saleFirst, saleState, salesOf, type SaleDay, type SaleState } from "../../domain/sales";
import type { Order } from "../../domain/types";
import { UiContext } from "../primitives";
import { Nothing } from "./Gallery";
import { OverPage, UnitRow, pictureOf } from "./parts";

const none: Record<SaleState, string> = { open: "لا بيع بانتظار التسليم", done: "لا مبيعات مسلّمة بعد", off: "لم تُلغِ أي بيع" };

export function MySales({ orders, currency, closeRef, onClose, onOpen, onProfits, onNew }: {
  orders: Order[]; currency: string; closeRef?: React.MutableRefObject<(() => void) | null>; onClose: () => void; onOpen: (order: Order) => void; onProfits: () => void; onNew: () => void;
}) {
  return <OverPage onClose={onClose} closeRef={closeRef} testID="private-section"><Body orders={orders} currency={currency} onOpen={onOpen} onProfits={onProfits} onNew={onNew} /></OverPage>;
}

function Body({ orders, currency, onOpen, onProfits, onNew }: { orders: Order[]; currency: string; onOpen: (order: Order) => void; onProfits: () => void; onNew: () => void }) {
  const { prefs } = useContext(UiContext), c = useLeaf(), side = useGutter(), frame = usePageFrame(), all = useMemo(() => salesOf(orders), [orders]), waits = all.filter((o) => saleState(o) === "open").length;
  const [part, setPart] = useState<SaleState>(waits ? "open" : "done"), [finding, setFinding] = useState(false), [text, setText] = useState(""), [days, setDays] = useState(8);
  const groups = useMemo(() => saleDays(finding && text.trim() ? saleFind(all, text) : all.filter((o) => saleState(o) === part)), [all, finding, text, part]);
  const cash = (n: number, unit = currency) => (prefs.hideBalance ? "••••" : money(n, unit));
  const placed = useMemo(() => (finding ? { ...frame, back: () => { setFinding(false); setText(""); } } : frame), [finding, frame]);
  return (
    <PageFrameProvider value={placed}>
      <PaperPage title="مبيعاتي" backLabel={finding ? "العودة من البحث" : undefined}
        middle={finding ? <SearchField testID="sales-search" label="ابحث في مبيعاتك" placeholder="رقم البيع أو اسم المنتج" value={text} onChange={setText} autoFocus /> : undefined}
        tools={finding ? undefined : [<PageTool key="find" testID="sales-find" icon="search" label="ابحث في مبيعاتك" onPress={() => setFinding(true)} />, <PageTool key="profits" testID="sales-profits" icon="chart" label="أرباحي" onPress={onProfits} />]}
        strip={finding ? undefined : <Strip inset={side} label="حالة البيع" value={part} onChange={(next) => { setPart(next); setDays(8); }} items={[
          { key: "open", label: "لم تُسلَّم", count: waits || undefined, testID: "sales-open" }, { key: "done", label: "سُلّمت", testID: "sales-done" }, { key: "off", label: "أُلغيت", testID: "sales-off" },
        ]} />}
        foot={finding || !groups.length ? undefined : <LeafButton testID="sales-new" kind="second" icon="plus" label="بيع جديد" onPress={onNew} />}>
        <Days high={finding} groups={groups.slice(0, days)} more={groups.length > days} onMore={() => setDays(days + 8)}
          empty={finding ? <Nothing icon="search" title={text.trim() ? "لا بيع مطابق" : "ابحث في مبيعاتك"} note="جرّب اسم منتج أو رقم البيع." />
            : <Nothing icon="cart" title={none[part]} action={<LeafButton kind="second" icon="plus" label="بيع جديد" onPress={onNew} />} />}
          row={(o) => {
            const { first, pieces, others } = saleFirst(o), off = saleState(o) === "off", note = [othersText(others), `البيع ${o.order_no}، ${clock(saleAt(o))}`].filter(Boolean);
            return (
              <UnitRow key={o.id} testID={"private-order-" + o.order_no} image={pictureOf(null, first?.products?.name)} figure={pieces} title={first?.products?.name ?? "بيع خاص"} amount={off ? undefined : cash(Number(o.total), "")} note={note.join("\n")}
                label={[`البيع ${o.order_no}`, first?.products?.name, othersText(others), off ? "ملغى" : cash(Number(o.total))].filter(Boolean).join("، ")} onPress={() => onOpen(o)} />
            );
          }}
          end={(day) => (day.count > 1 ? <L size={14} color={c.muted}>{`${countAr(day.count, SALES)}، ${cash(day.sum)}`}</L> : undefined)} />
      </PaperPage>
    </PageFrameProvider>
  );
}

function Days({ groups, high, more, onMore, empty, row, end }: { groups: SaleDay[]; /** No strip stands over it. */ high: boolean; more: boolean; onMore: () => void; empty: React.ReactElement; row: (order: Order) => React.ReactNode; end: (day: SaleDay) => React.ReactNode }) {
  const { contentContainerStyle } = usePageList();
  return (
    <PageList>
      <ViewportList data={groups} keyExtractor={(day) => day.day} contentContainerStyle={[contentContainerStyle, { flexGrow: 1 }, high && { paddingTop: 14 }]} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" ListEmptyComponent={empty}
        renderItem={({ item, index }) => <View><Section title={item.title} first={!index} end={end(item)} style={{ minHeight: 36 }} />{item.rows.map(row)}</View>}
        ListFooterComponent={more ? <LeafButton kind="quiet" label="مبيعات أقدم" onPress={onMore} style={{ marginTop: 14 }} /> : undefined} />
    </PageList>
  );
}
