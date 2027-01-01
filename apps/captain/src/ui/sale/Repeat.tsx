// «كرّر البيع»: an old sale read again at today's prices and against what he holds now, before any of it enters the cart.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { Bill, LeafButton, Note, useLeaf } from "@naturecare/ui";
import { api } from "../../services/api";
import { countAr, PIECES } from "../../domain/arabic";
import { isFreeItem } from "../../domain/offers";
import { priceShift, repeatRows } from "../../domain/sales";
import type { CatalogProduct, Order } from "../../domain/types";
import { UnitRow, Window, pictureOf } from "./parts";

export function RepeatWindow({ order, currency, onClose, onRepeat }: { order: Order; currency: string; onClose: () => void; /** The sale, or the part of it he can take, with the products as they stand now. */ onRepeat: (order: Order, products: CatalogProduct[]) => void }) {
  const c = useLeaf(), close = useRef<(() => void) | null>(null), [products, setProducts] = useState<CatalogProduct[] | null>(null), [problem, setProblem] = useState(""), [again, retry] = useState(0);
  useEffect(() => {
    let live = true;
    const ids = [...new Set(order.order_items.filter((i) => !isFreeItem(i)).map((i) => i.product_id).filter((id): id is string => !!id))];
    const read = async () => {
      const rows: CatalogProduct[] = [];
      for (let at = 0; at < ids.length; at += 32) rows.push(...(await api.saleSelection({ ids: ids.slice(at, at + 32) })).products);
      if (live) setProducts(rows);
    };
    read().catch((e: Error) => { if (live) setProblem(e.message); });
    return () => { live = false; };
  }, [order, again]);
  const { rows, short, part } = useMemo(() => repeatRows(order, products ?? []), [order, products]), can = rows.reduce((n, r) => n + r.can, 0);
  const footer = problem ? <LeafButton kind="second" icon="refresh" label="أعد المحاولة" onPress={() => { setProblem(""); retry((n) => n + 1); }} />
    : !products ? <LeafButton label="نقرأ أسعار اليوم" soft onPress={() => {}} />
    : !can ? <LeafButton kind="second" label="لا أكرّره" onPress={() => close.current?.()} />
    : <LeafButton testID="repeat-go" icon="cart" label={short ? `ابدأ سلة بالمتاح: ${countAr(can, PIECES)}` : "افتحها في السلة"} onPress={() => onRepeat(part, products)} />;
  return (
    <Window title={"كرّر البيع " + order.order_no} detail="بأسعار اليوم والمتاح الآن" onClose={onClose} closeRef={close} footer={footer} testID="repeat-window">
      <View style={{ gap: 12 }}>
        {!!problem && <Note alert icon="info" tone="bad" title="تعذّرت قراءة الأسعار">{problem}</Note>}
        {!!products && short && <Note icon="info" tone="warn" title="المتاح لا يكفي لتكراره كاملاً">{rows.filter((r) => r.can < r.want).map((r) => `${r.name}: ${r.can ? `${r.can} من ${r.want}` : "نفد"}`).join("، ")}</Note>}
        <Bill>
          {rows.map((r) => (
            <UnitRow key={r.id} image={pictureOf(r.image, r.name)} figure={products ? r.can : "؟"} times={false} title={r.name} noteText={products && r.can < r.want ? `من ${r.want}` : undefined}
              note={products ? priceShift(r.was, r.now, currency) : "نقرأ السعر والمتاح"} noteColor={products && r.was !== r.now ? c.warn : undefined} />
          ))}
        </Bill>
      </View>
    </Window>
  );
}
