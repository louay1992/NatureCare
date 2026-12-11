import React, { useEffect, useState, type ComponentProps } from "react";
import { BrandLoading } from "../../../design/BrandLoading";
import { Banner } from "../../../design/kit";

type ActivityModule = typeof import("./MonthlyActivity");
type ActivityProps = ComponentProps<ActivityModule["MonthlyActivityScreen"]>;

// Expo splits this import on the web; native keeps it in the tested application bundle.
// A failed download keeps the shell's Back action and an explicit retry available.
export function MonthlyActivityRoute(props: ActivityProps) {
  const [module, setModule] = useState<ActivityModule>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    import("./MonthlyActivity").then((value) => {
      if (live) { setModule(value); }
    }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [attempt]);
  if (module) return <module.MonthlyActivityScreen {...props} />;
  if (failed) return <Banner tone="danger" message="تعذّر تحميل النشاط الشهري. أعيدي المحاولة."
    action={{ title: "إعادة المحاولة", onPress: () => { setFailed(false); setAttempt((n) => n + 1); } }} />;
  return <BrandLoading label="جارٍ تحميل النشاط الشهري…" />;
}
