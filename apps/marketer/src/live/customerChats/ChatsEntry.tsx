import React, { useEffect, useState } from "react";
import { View } from "react-native";
import { Button, Skeleton, Txt } from "../../design/kit";
import { space } from "../../design/tokens";

// «محادثات الزبائن» loads when she opens it, not with the storefront, which keeps the first web load within its budget
// (scripts/build-marketer-web.cjs), the way AdsRootEntry does for «إعلاناتي».
type ChatsProps = React.ComponentProps<typeof import("./ChatsScreen").ChatsScreen>;

export function ChatsEntry(props: ChatsProps) {
  const [module, setModule] = useState<typeof import("./ChatsScreen")>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    import("./ChatsScreen").then((value) => { if (live) { setModule(value); setFailed(false); } }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [attempt]);
  if (module) return <module.ChatsScreen {...props} />;
  if (failed) return <View style={{ padding: space.lg, gap: space.md }} testID="customer-chats-load-failed">
    <Txt accessibilityLiveRegion="polite">تعذّر فتح «محادثات الزبائن» الآن. تحقّقي من الاتصال ثم أعيدي المحاولة.</Txt>
    <Button title="إعادة المحاولة" variant="secondary" onPress={() => { setFailed(false); setAttempt((n) => n + 1); }} />
  </View>;
  return <View style={{ padding: space.lg, gap: space.md }} accessibilityLabel="جارٍ فتح «محادثات الزبائن»…" testID="customer-chats-opening">
    <Skeleton height={140} /><Skeleton height={44} /><Skeleton height={180} />
  </View>;
}
