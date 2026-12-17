import React, { useEffect, useState, type ComponentProps } from "react";
import { BrandLoading } from "../../design/BrandLoading";
import { Banner } from "../../design/kit";

type Screens = typeof import("./Cart");
let cached: Screens | undefined;

// Load checkout and its receipt alongside the bag, before she taps “send”.
// Only the code is shared across mounts. Queues, orders and replies stay with the current account.
function useCartScreens() {
  const [screens, setScreens] = useState<Screens | false | undefined>(() => cached);
  useEffect(() => {
    if (screens !== undefined) return;
    let active = true;
    import("./Cart").then(module => {
      cached = module;
      if (active) setScreens(module);
    }, () => { if (active) setScreens(false); });
    return () => { active = false; };
  }, [screens]);
  return { screens, retry: () => setScreens(cached) };
}

function Pending({ failed, retry }: { failed: boolean; retry: () => void }) {
  if (failed) return <Banner tone="danger" message="تعذّر فتح السلّة. تحقّقي من الاتصال."
    action={{ title: "إعادة المحاولة", onPress: retry }} />;
  return <BrandLoading label="جارٍ فتح السلّة…" />;
}

export function CartScreen(props: ComponentProps<Screens["CartScreen"]>) {
  const { screens, retry } = useCartScreens();
  return screens ? <screens.CartScreen {...props} /> : <Pending failed={screens === false} retry={retry} />;
}

export function CheckoutScreen(props: ComponentProps<Screens["CheckoutScreen"]>) {
  const { screens, retry } = useCartScreens();
  return screens ? <screens.CheckoutScreen {...props} /> : <Pending failed={screens === false} retry={retry} />;
}
