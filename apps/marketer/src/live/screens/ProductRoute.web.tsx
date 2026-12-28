import React, { useEffect, useState, type ComponentProps } from "react";
import { BrandLoading } from "../../design/BrandLoading";
import { Banner } from "../../design/kit";
import { Sheet } from "../storefront/controls";

type Screens = typeof import("./Product");
let cached: Screens | undefined;
let flight: Promise<Screens> | undefined;

// Share the code only. Local input, selected option and price are per visit.
function load() {
  return flight ??= import("./Product").then(value => {
    cached = value;
    return value;
  }).finally(() => { flight = undefined; });
}

export function prepareProduct() {
  if (!cached) void load().catch(() => undefined);
}

function useProductScreens() {
  const [screens, setScreens] = useState<Screens | false | undefined>(() => cached);
  useEffect(() => {
    if (screens !== undefined) return;
    let live = true;
    load().then(module => { if (live) setScreens(module); }, () => { if (live) setScreens(false); });
    return () => { live = false; };
  }, [screens]);
  return { screens, retry: () => setScreens(cached) };
}

function Pending({ failed, retry }: { failed: boolean; retry: () => void }) {
  if (failed) return <Banner tone="danger" message="تعذّر فتح المنتج. تحقّقي من الاتصال."
    action={{ title: "إعادة المحاولة", onPress: retry }} />;
  return <BrandLoading label="جارٍ فتح المنتج…" />;
}

export function ProductScreen(props: ComponentProps<Screens["ProductScreen"]>) {
  const { screens, retry } = useProductScreens();
  return screens ? <screens.ProductScreen {...props} /> : <Pending failed={screens === false} retry={retry} />;
}

export function QuickProduct(props: ComponentProps<Screens["QuickProduct"]>) {
  const { screens, retry } = useProductScreens();
  return screens ? <screens.QuickProduct {...props} /> :
    <Sheet title="فتح المنتج" onClose={props.close}><Pending failed={screens === false} retry={retry} /></Sheet>;
}
