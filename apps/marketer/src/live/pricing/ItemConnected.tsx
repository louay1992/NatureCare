import React, { useEffect, useState } from "react";
import { randomUUID } from "expo-crypto";
import { useToast } from "@naturecare/ui";
import { openSeller, sellerOf, useSeller, useProfits } from "./seller";
import { PriceCard, type PriceCardProps } from "../storefront/PriceCard";
import type { Source, ExitGuard } from "./itemChoice";
import type { Profits } from "./CustomerPricing";

export type PricingAccount = { owner: string; onProfits: Profits; guard: ExitGuard };
export function ItemConnected({ account, ...props }: PriceCardProps & { account: PricingAccount }) {
  const seller = sellerOf(account.owner);
  const { data, busy, unsure, error } = useSeller(seller);
  const [problem, setProblem] = useState("");
  const toast = useToast();
  const { id: sku, price: base } = props.product;
  useProfits(seller, account.onProfits);
  useEffect(() => {
    openSeller(seller);
  }, [seller]);
  const pref = data?.prefs[sku];
  const save = async (source: Source, amount: number) => {
    if (!data || busy || unsure) return false;
    setProblem("");
    const payload = { id: sku, base, source, amount, op: randomUUID(), revision: data.book.revision, version: pref?.[2] ?? null };
    try {
      const result = await seller.store.send("save", () => seller.backend.item(payload), sku);
      if (result?.status === "ok" && result.prefs[sku]?.[0] === amount && result.prefs[sku]?.[4] === source) {
        toast.show({ meaning: "done", title: "حُفظ ربحكِ لهذا المنتج" });
        return true;
      }
      setProblem("تغيّر السعر أو الخطة. راجعي القيم قبل الحفظ.");
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "تعذّر حفظ الربح");
    }
    return false;
  };
  const pin = async () => {
    if (!pref || busy || unsure) return;
    setProblem("");
    try {
      const result = await seller.store.send("pin", () => seller.backend.pin([sku], !pref[1]), sku);
      if (result && result.prefs[sku]?.[1] === !pref[1])
        toast.show({ meaning: "done", title: pref[1] ? "أُلغي التثبيت وبقي ربحكِ محفوظاً" : "ثبّتنا السعر. لن يتغيّر مع التسعير الجماعي." });
      else setProblem("راجعي حالة التثبيت.");
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "تعذّر التثبيت");
    }
  };
  return (
    <PriceCard
      {...props}
      item={{
        pref,
        book: data?.book,
        busy: !!busy,
        unsure,
        guard: account.guard,
        pin,
        problem: problem || error,
        retry: () => {
          setProblem("");
          void (unsure ? seller.store.check() : seller.store.read()).catch(() => setProblem("تعذّر التحقّق. أعيدي المحاولة."));
        },
        save,
      }}
    />
  );
}
