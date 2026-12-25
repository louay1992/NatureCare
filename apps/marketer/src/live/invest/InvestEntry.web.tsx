// Only the two web hosts resolve here. The import below resolves to the actual investment stack.
import React, { useEffect, useState } from "react";
import { View } from "react-native";
import { BrandLoading } from "../../design/BrandLoading";
import { Button, Txt } from "../../design/kit";
import { space } from "../../design/tokens";
import type { InvestRootProps } from "./InvestRoot";

type InvestModule = typeof import("./InvestRoot");
export function InvestRoot(props: InvestRootProps) {
  const [screens, setScreens] = useState<InvestModule | null | false>(null);
  useEffect(() => {
    if (screens !== null) return;
    let live = true;
    import("./InvestRoot").then(
      module => { if (live) setScreens(module); },
      () => { if (live) setScreens(false); },
    );
    return () => { live = false; };
  }, [screens]);
  if (screens) return <screens.InvestRoot {...props} />;
  if (screens === null) return <BrandLoading label="جارٍ فتح محفظة استثماراتي…" />;
  return <View style={{ flex: 1, justifyContent: "center", padding: space.lg, gap: space.md }}>
    <Txt accessibilityLiveRegion="polite">تعذّر تحميل تفاصيل المحفظة. تحقّقي من الاتصال ثم أعيدي المحاولة.</Txt>
    <Button title="إعادة المحاولة" onPress={() => setScreens(null)} />
    <Button title="رجوع" variant="ghost" onPress={props.onExit} />
  </View>;
}
