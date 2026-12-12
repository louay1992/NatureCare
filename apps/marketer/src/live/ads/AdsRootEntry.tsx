import React, { useEffect, useState } from "react";
import { View } from "react-native";
import { Button, Skeleton, Txt } from "../../design/kit";
import { space } from "../../design/tokens";

// «إعلاناتي» (the wizard, the Meta connection, the campaign details) loads when she opens it, not with the storefront:
// it is the heaviest section and the least visited, and this keeps the first web load within its budget
// (scripts/build-marketer-web.cjs), the way RewardVoucherEntry does for the prize vouchers.
type AdsRootProps = React.ComponentProps<typeof import("./AdsRoot").AdsRoot>;

export function AdsRootEntry(props: AdsRootProps) {
  const [module, setModule] = useState<typeof import("./AdsRoot")>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    import("./AdsRoot").then((value) => { if (live) { setModule(value); setFailed(false); } }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [attempt]);
  if (module) return <module.AdsRoot {...props} />;
  if (failed) return <View style={{ padding: space.lg, gap: space.md }} testID="ads-load-failed">
    <Txt accessibilityLiveRegion="polite">تعذّر فتح «إعلاناتي» الآن. تحقّقي من الاتصال ثم أعيدي المحاولة.</Txt>
    <Button title="إعادة المحاولة" variant="secondary" onPress={() => { setFailed(false); setAttempt((n) => n + 1); }} />
  </View>;
  return <View style={{ padding: space.lg, gap: space.md }} accessibilityLabel="جارٍ فتح «إعلاناتي»…" testID="ads-loading">
    <Skeleton height={56} /><Skeleton height={120} /><Skeleton height={120} />
  </View>;
}
