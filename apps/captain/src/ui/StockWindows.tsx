// The two windows of «المخزون»: everything he does about his goods («أعمال المخزون»), and how his list stands («العرض والترتيب»).
import React, { useState } from "react";
import { View } from "react-native";
import { Facts, LeafButton, PageTool, Row, Rows } from "@naturecare/ui";
import { useAuditEnabled } from "../services/quickCount";
import { stockOrder, type StockOrder } from "../domain/stockTools";
import { askStock, Part } from "./goodsParts";
import { Win } from "./InnerPage";
import type { StockShape } from "./useStock";

/** What the captain's account may do with goods now. What is missing here is not offered. */
export type StockWork = {
  /** Ask the company for what he lacks; how many of his orders wait for goods. */ supply?: { waiting: number; open: () => void };
  give?: () => void; ask?: () => void; invoice?: () => void;
  /** «قائمة الاستلام»: what he collects for orders that wait. */ pickup?: { note: string; open: () => void };
};

export function WorkWindow({ work, counting, packs, onCount, onPacks, onDisplay, onRefresh, onClose }: {
  work: StockWork; counting?: { saved?: { rows: unknown[]; counts: Record<number, number> } }; packs: boolean;
  onCount: () => void; onPacks: () => void; onDisplay?: () => void; onRefresh?: () => void; onClose: () => void;
}) {
  const leave = (then?: () => void) => () => { onClose(); then?.(); }, saved = counting?.saved;
  const first = !!(work.supply || work.give || work.ask || work.invoice);
  return (
    <Win title="أعمال المخزون" onClose={onClose}>
      <View>
        {first && (
          <Rows>
            {!!work.supply && <Row testID="stock-supply" icon="msg" title="اطلب من الشركة" note={work.supply.waiting ? `${work.supply.waiting === 1 ? "طلب واحد ينتظر" : work.supply.waiting === 2 ? "طلبان ينتظران" : `${work.supply.waiting} طلبات تنتظر`} مخزونك، ومعها نواقصك` : "نواقصك، ومعها ما هو في الطريق"} onPress={leave(work.supply.open)} />}
            {!!work.give && <Row testID="peer-new-stock" icon="swap" title="أعطِ كابتناً منتجات" note="من المتاح عندك، وتُحجز حتى يستلمها" onPress={leave(work.give)} />}
            {!!work.ask && <Row testID="peer-ask-stock" icon="inbound" title="اطلب منتجات من كابتن" onPress={leave(work.ask)} />}
            {!!work.invoice && <Row testID="stock-invoice-new" icon="receipt" title="أدخل فاتورة وصلتك" note="تدخل مخزونك بعد اعتماد الإدارة" onPress={leave(work.invoice)} />}
          </Rows>
        )}
        <View style={{ marginTop: first ? 12 : 0 }}>
          <Rows>
            {!!counting && <Row testID="stock-audit" icon="calc" title={saved ? `أكمل العدّ، ${Object.keys(saved.counts).length} من ${saved.rows.length}` : "عدّ سريع"} note="تقارن ما على الرف بالسجل، ولا يتغيّر رصيد" onPress={onCount} />}
            {packs && <Row testID="stock-packs" icon="unpack" title="علب وظروف" note="افتح علبة مغلقة أو أعد تجميعها" onPress={onPacks} />}
            {!!work.pickup && <Row testID="stock-pickup" icon="hourglass" title="قائمة الاستلام" note={work.pickup.note} onPress={leave(work.pickup.open)} />}
            {!!onDisplay && <Row testID="stock-display" icon="sliders" title="العرض والترتيب" onPress={onDisplay} />}
            {!!onRefresh && <Row icon="refresh" title="حدّث الأرقام الآن" chevron={false} onPress={onRefresh} />}
          </Rows>
        </View>
      </View>
    </Win>
  );
}

const SHAPES: [StockShape, string][] = [["list", "قائمة واحدة"], ["group", "حسب التصنيف"], ["tiles", "دليل التصنيفات أولاً"]];
const ORDERS: [StockOrder, string, string?][] = [["priority", "ما يحتاجك أولاً", "النافد، ثم ما قارب على النفاد"], ["available", "الأقل متاحاً"], ["reserved", "الأكثر حجزاً"], ["name", "حسب الاسم"]];
export function DisplayWindow({ shape, order, tight, low, onShape, onOrder, onTight, onClose }: {
  shape: StockShape; order: StockOrder; tight: boolean; low: number; onShape: (shape: StockShape) => void; onOrder: (order: StockOrder) => void; onTight: (tight: boolean) => void; onClose: () => void;
}) {
  return (
    <Win title="العرض والترتيب" onClose={onClose} footer={<LeafButton kind="second" label="اعرض مخزوني" name="عرض النتائج" onPress={onClose} />}>
      <View>
        <Part first title="شكل المخزون"><Rows ground role="radiogroup" label="شكل المخزون">{SHAPES.map(([key, title]) => <Row key={key} mark="radio" on={shape === key} title={title} onPress={() => onShape(key)} />)}</Rows></Part>
        <Part title="الترتيب"><Rows ground role="radiogroup" label="الترتيب">{ORDERS.filter(([key]) => key in stockOrder).map(([key, title, note]) => <Row key={key} mark="radio" on={order === key} title={title} note={note} onPress={() => onOrder(key)} />)}</Rows></Part>
        <View style={{ marginTop: 12 }}><Row mark="switch" on={tight} title="صفوف أقصر" label="تكثيف الصفوف" onPress={() => onTight(!tight)} /></View>
        <Part title="ماذا تعني الأرقام؟">
          <Facts items={[{ label: "الرقم الكبير", value: "المتاح لك الآن", words: true }, { label: "«من 14»", value: "كل ما معك، وفيه المحجوز", words: true }, { label: "محجوز", value: "لطلبات أو كباتن، لا تبعه", words: true }, { label: "قارب على النفاد", value: `عند ${low} أو أقل`, words: true }]} />
        </Part>
      </View>
    </Win>
  );
}

/** The same three tools on «الوارد» and «الفواتير»: looking for a product, scanning it and counting lead to «معي», where his goods are. */
export function StockTools({ owner, work, onStock }: { owner: string; work: StockWork; onStock: () => void }) {
  const [open, show] = useState(false), counts = useAuditEnabled(), ask = (what: "find" | "scan" | "count") => () => { show(false); askStock(owner, what); onStock(); };
  return (
    <>
      <PageTool testID="stock-find" icon="search" label="ابحث في مخزونك" onPress={ask("find")} />
      <PageTool testID="stock-scan" icon="scan" label="مسح باركود" onPress={ask("scan")} />
      <PageTool testID="stock-work" icon="more" label="أعمال المخزون" onPress={() => show(true)} />
      {open && <WorkWindow work={work} counting={counts ? {} : undefined} packs={false} onCount={ask("count")} onPacks={() => {}} onClose={() => show(false)} />}
    </>
  );
}
