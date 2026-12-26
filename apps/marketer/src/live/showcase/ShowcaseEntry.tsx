import React, { useEffect, useState } from "react";
import { View } from "react-native";
import { Button, Skeleton, Txt } from "../../design/kit";
import { ThemeProvider, useAppearance } from "../../design/Theme";
import { space } from "../../design/tokens";

// «معرض الزبائن» loads when she opens it, not with the storefront, which keeps the first web load within its budget
// (scripts/build-marketer-web.cjs), the way AdsRootEntry does for «إعلاناتي».
type ShowcaseProps = React.ComponentProps<typeof import("./ShowcaseScreen").ShowcaseScreen>;

export function ShowcaseEntry(props: ShowcaseProps) {
  const appearance = useAppearance();
  const [module, setModule] = useState<typeof import("./ShowcaseScreen")>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    import("./ShowcaseScreen").then((value) => { if (live) { setModule(value); setFailed(false); } }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [attempt]);
  if (module) return <ThemeProvider value={{ ...appearance, theme: "nature" }}><module.ShowcaseScreen {...props} /></ThemeProvider>;
  if (failed) return <View style={{ padding: space.lg, gap: space.md }} testID="showcase-load-failed">
    <Txt accessibilityLiveRegion="polite">تعذّر فتح «معرض الزبائن» الآن. تحقّقي من الاتصال ثم أعيدي المحاولة.</Txt>
    <Button title="إعادة المحاولة" variant="secondary" onPress={() => { setFailed(false); setAttempt((n) => n + 1); }} />
  </View>;
  return <View style={{ padding: space.lg, gap: space.md }} accessibilityLabel="جارٍ فتح «معرض الزبائن»…" testID="showcase-opening">
    <Skeleton height={140} /><Skeleton height={44} /><Skeleton height={180} />
  </View>;
}
