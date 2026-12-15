import React, { useEffect, useState } from "react";
import { BrandLoading } from "../../design/BrandLoading";
import { Banner } from "../../design/kit";

type Settings = typeof import("./AccountSettings");
let cached: Settings | undefined;

// Share the code only. A late download must never restore a previous account's props.
export function AccountSettings(props: React.ComponentProps<Settings["AccountSettings"]>) {
  const [loaded, setLoaded] = useState<Settings | false | undefined>(() => cached);
  useEffect(() => {
    if (loaded !== undefined) return;
    let active = true;
    import("./AccountSettings").then(module => {
      cached = module;
      if (active) setLoaded(module);
    }, () => { if (active) setLoaded(false); });
    return () => { active = false; };
  }, [loaded]);
  if (loaded === false) return <Banner tone="danger" message="تعذّر فتح إعدادات الحساب."
    action={{ title: "إعادة المحاولة", onPress: () => setLoaded(undefined) }} />;
  if (!loaded) return <BrandLoading label="جارٍ فتح إعدادات الحساب…" />;
  return <loaded.AccountSettings {...props} />;
}
