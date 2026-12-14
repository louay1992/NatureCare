// Only App.tsx is redirected here, so the lazy import resolves to the real team module.
import React, { useEffect, useState, type ComponentProps } from "react";
import { View } from "react-native";
import { BrandLoading } from "../../design/BrandLoading";
import { Button, Txt } from "../../design/kit";
import { space } from "../../design/tokens";

type TeamModule = typeof import("./SupervisorApp");

function TeamModuleGate({ children, leave, label }: {
  children: (screens: TeamModule) => React.ReactNode; leave: () => void; label: string;
}) {
  const [screens, setScreens] = useState<TeamModule | null | false>(null);
  useEffect(() => {
    if (screens !== null) return;
    let live = true;
    import("./SupervisorApp").then(
      module => { if (live) setScreens(module); },
      () => { if (live) setScreens(false); },
    );
    return () => { live = false; };
  }, [screens]);
  if (screens) return <>{children(screens)}</>;
  if (screens === null) return <BrandLoading label="جارٍ فتح مساحة الإشراف…" />;
  return <View style={{ flex: 1, justifyContent: "center", padding: space.lg, gap: space.md }}>
    <Txt accessibilityLiveRegion="polite">تعذّر تحميل مساحة الإشراف. تحقّقي من الاتصال ثم أعيدي المحاولة.</Txt>
    <Button title="إعادة المحاولة" onPress={() => setScreens(null)} />
    <Button title={label} variant="ghost" onPress={leave} />
  </View>;
}

export function SupervisorApp(props: ComponentProps<TeamModule["SupervisorApp"]>) {
  return <TeamModuleGate leave={props.close} label="العودة للمتجر">
    {screens => <screens.SupervisorApp {...props} />}
  </TeamModuleGate>;
}

export function SupervisorWaiting(props: ComponentProps<TeamModule["SupervisorWaiting"]>) {
  return <TeamModuleGate leave={props.logout} label="تسجيل الخروج">
    {screens => <screens.SupervisorWaiting {...props} />}
  </TeamModuleGate>;
}
