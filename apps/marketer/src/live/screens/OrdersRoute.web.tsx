import React, { useEffect, useState, type ComponentProps } from "react";
import { BrandLoading } from "../../design/BrandLoading";
import { Banner } from "../../design/kit";

type Screens = typeof import("./Orders");
let cached: Screens | undefined;

// The list, detail and customer order history share the same lazy module.
// Only the code is shared across mounts. Queues, orders and replies stay with the current account.
function useOrderScreens(active=true) {
  const [screens, setScreens] = useState<Screens | false | undefined>(() => cached);
  useEffect(() => {
    if (!active || screens !== undefined) return;
    let alive = true;
    import("./Orders").then(module => {
      cached = module;
      if (alive) setScreens(module);
    }, () => { if (alive) setScreens(false); });
    return () => { alive = false; };
  }, [screens,active]);
  return { screens, retry: () => setScreens(cached) };
}

function Pending({ failed, retry }: { failed: boolean; retry: () => void }) {
  if (failed) return <Banner tone="danger" message="تعذّر فتح الطلبات. تحقّقي من الاتصال."
    action={{ title: "إعادة المحاولة", onPress: retry }} />;
  return <BrandLoading label="جارٍ فتح الطلبات…" />;
}

export function OrdersScreen(props: ComponentProps<Screens["OrdersScreen"]>) {
  const { screens, retry } = useOrderScreens(props.active);
  if(!screens && props.active===false) return null;
  return screens ? <screens.OrdersScreen {...props} /> : <Pending failed={screens === false} retry={retry} />;
}

export function OrderDetail(props: ComponentProps<Screens["OrderDetail"]>) {
  const { screens, retry } = useOrderScreens();
  return screens ? <screens.OrderDetail {...props} /> : <Pending failed={screens === false} retry={retry} />;
}

export function OrderCard(props: ComponentProps<Screens["OrderCard"]>) {
  const { screens, retry } = useOrderScreens();
  return screens ? <screens.OrderCard {...props} /> : <Pending failed={screens === false} retry={retry} />;
}
