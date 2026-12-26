// The window over her gallery: «ساعدني» and «قوالبي» (PricingRoom) and «أسعاري» (PriceList). Loaded when she first opens it.
import React, { useMemo, useRef, useState } from "react";
import { ScreenTransition, useToast } from "@naturecare/ui";
import { duration } from "@naturecare/ui/src/motion";
import { useNotify } from "../../design/Feedback";
import type { Catalog, Product } from "../model";
import type { CustomerStart, Profits } from "./CustomerPricing";
import { useUndoPricing } from "./CustomerStatus";
import { suggestedPlan, type ReviewProposal } from "../storefront/guidedPricing.ts";
import { customersDesk, sellerCards, sellerUnits, type SellerDesk } from "./desk.ts";
import type { Notice } from "./PlanDesk";
import { PriceList } from "./PriceList";
import type { PricedRow } from "./priceGroups.ts";
import { PricingRoom, type Journey, type Start } from "./PricingRoom";
import { keepNotice, sellerOf, useProfits, useSeller } from "./seller";
import { PricingWindow, type Origin, type WindowHandle } from "./Window";
import { changedText } from "./words.ts";

const isRoom = (start: CustomerStart): start is Start => start === "desk" || start === "library";

export default function CustomerWindow({ owner, catalog, category, start, hint, origin, refresh, onProfits, onOpenProduct, onClosed }: {
  owner: string; catalog: Catalog; category: string; start: CustomerStart; hint?: ReviewProposal; origin?: Origin; refresh: () => void; onProfits: Profits; onOpenProduct: (product: Product) => void; onClosed: () => void;
}) {
  const seller = sellerOf(owner), { store, backend } = seller;
  const view = useSeller(seller);
  useProfits(seller, onProfits);
  const toast = useToast(), notify = useNotify(), undo = useUndoPricing(seller);
  const page = useRef<WindowHandle>(null), inside = useRef<(() => boolean) | null>(null);
  const [room, setRoom] = useState<Start | undefined>(isRoom(start) ? start : undefined);
  const [includeScope, include]=useState<string|null>(null);
  const [scope, setScope] = useState(hint?.category ?? category);
  const [notice, setNotice] = useState<Notice>();
  const guidance = view.data?.guidance;
  const units = useMemo(() => sellerUnits(catalog, guidance), [catalog, guidance]);
  const journey = useMemo<Journey<SellerDesk>>(() => ({
    key: "customers:" + owner, title: "أسعار زبائني", nameLimit: 40, store, backend, refresh,
    desk: (data, at) => ({...customersDesk(data, catalog, units, at, includeScope===at),toggleCustom:(v:boolean)=>include(v?at:null)}), cards: sellerCards, auto: data => data.auto,
    setAuto: (card, on, replace) => backend.auto({ active: on, template: { id: card.id, version: card.version }, ...(replace && { replace }) }),
  }), [owner, store, backend, refresh, catalog, units, includeScope]);
  // The assistant's suggestion is a place in the administration's plans: read against the plans of now.
  const plan = hint && view.data ? suggestedPlan(hint, view.data.book) : undefined;
  const close = () => page.current?.close();
  const leaveRoom = () => { if (isRoom(start)) close(); else setRoom(undefined); };
  const back = () => {
    if (store.get().busy) return;
    if (!room) close();
    else if (!inside.current?.()) leaveRoom();
  };
  const pin = (row: PricedRow, pinned: boolean) => {
    setNotice(undefined);
    void store.send("pin", () => backend.pin(row.ids, pinned), row.card.id).then(r => {
      if (!r) return;
      notify(true);
      toast.show({ meaning: "done", title: pinned ? "ثُبّت السعر" : "فُكّ التثبيت", message: row.card.name });
    }).catch((e: unknown) => {
      notify(false);
      setNotice({ tone: "danger", message: e instanceof Error ? e.message : "لم يتغيّر التثبيت.",
        ...(store.get().unsure && { action: { title: "تحقّقي من النتيجة", onPress: () => { setNotice(undefined); void store.check().catch(() => {}); } } }) });
    });
  };
  // A category that left the catalogue never widens what she prices in silence: the picker shows «كل المنتجات».
  const safeScope = scope && !catalog.categories.some(c => c.id === scope) ? "" : scope;
  return (
    <PricingWindow ref={page} label={room === "library" ? "قوالبي" : room ? "ساعدني بالتسعير" : "أسعاري"} origin={origin} onBack={back} onClosed={onClosed}>
      <ScreenTransition kind={room ? "slideIn" : "slideBack"} transitionKey={room ? "room" : "list"} initial={false} duration={duration.enter}>
        {room || !view.data ? (
          <PricingRoom key={hint && !view.data ? "waiting" : "room"} journey={journey} start={room ?? "desk"} plan={plan}
            said={hint && view.data && !plan ? { tone: "info", message: "تغيّرت خطط الإدارة بعد هذا الاقتراح. هذه الخطط الحالية." } : undefined} scope={safeScope} onScope={at=>{include(null);setScope(at);}} backRef={inside} onClose={leaveRoom}
            onUndo={ticket=>{if(store.get().data?.undo?.ticket===ticket)undo();else toast.show({meaning:"attention",title:"انتهت مهلة التراجع"})}}
            onApplied={answer => {
              close();
              keepNotice(seller, toast.show({ meaning: "done", title: answer.changed_products===0?"تمّ تحديث التثبيت":changedText(answer.changed_products??answer.count ?? 0), durationMs: 6000,
                message: answer.saved ? "وحُفظ القالب. الأسعار الجديدة ظهرت في متجركِ." : "الأسعار الجديدة ظهرت في معرضكِ ومتجركِ.",
                ...(answer.ticket && { action: { label: "تراجع", onPress: undo } }) }));
            }} />
        ) : (
          <PriceList data={view.data} catalog={catalog} first={isRoom(start) ? "waiting" : start} busy={!!view.busy || view.unsure} busyId={view.busyId} notice={notice}
            onPin={pin} onOpen={product => { onOpenProduct(product); close(); }} onHelp={() => setRoom("desk")} onBack={back} />
        )}
      </ScreenTransition>
    </PricingWindow>
  );
}
