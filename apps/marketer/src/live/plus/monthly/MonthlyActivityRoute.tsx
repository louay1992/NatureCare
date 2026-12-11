import React, { useEffect, useState, type ComponentProps } from "react";
import { BrandLoading } from "../../../design/BrandLoading";
import { Banner } from "../../../design/kit";

type ActivityModule = typeof import("./MonthlyActivity");
type ActivityProps = ComponentProps<ActivityModule["MonthlyActivityScreen"]>;

// Expo splits this import on the web; native keeps it in the tested application bundle.
// A failed download keeps the shell's Back action and an explicit retry available.
export function MonthlyActivityRoute(props: ActivityProps) {
  const [module, setModule] = useState<ActivityModule | null | false>(null);
  useEffect(() => {
    if (module !== null) return;
    let live = true;
    import("./MonthlyActivity").then((value) => {
      if (live) { setModule(value); }
    }, () => { if (live) setModule(false); });
    return () => { live = false; };
  }, [module]);
  if (module) return <module.MonthlyActivityScreen {...props} />;
  if (module === false) return <Banner tone="danger" message="تعذّر تحميل النشاط الشهري. أعيدي المحاولة."
    action={{ title: "إعادة المحاولة", onPress: () => setModule(null) }} />;
  return <BrandLoading />;
}
