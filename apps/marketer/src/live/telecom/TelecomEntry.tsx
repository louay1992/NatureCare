import React, { useEffect, useState } from "react";
import { BrandLoading } from "../../design/BrandLoading";
import { Banner } from "../../design/kit";

type Module = typeof import("./Telecom");
type Props = React.ComponentProps<Module["Telecom"]> & { enabled: boolean; loading: boolean; retry: () => void };

// Neither the logos nor the charge flow belong to the storefront's first bundle.
// A restored link must still pass the server's feature and account checks.
export function TelecomEntry({ enabled, loading, retry, ...props }: Props) {
  const [loaded, setLoaded] = useState<Module | false | null>(null);
  useEffect(() => {
    if (!enabled || loaded !== null) return;
    let live = true;
    import("./Telecom").then(
      value => { if (live) setLoaded(value); },
      () => { if (live) setLoaded(false); },
    );
    return () => { live = false; };
  }, [loaded, enabled]);
  if (!loading && !enabled) return <Banner message="خدمات الاتصالات غير متاحة لهذا الحساب حالياً." action={{ title: "تحديث", onPress: retry }} />;
  if (loaded === false) return <Banner tone="danger" message="تعذّر فتح خدمات الاتصالات." action={{ title: "إعادة المحاولة", onPress: () => setLoaded(null) }} />;
  if (loading || !loaded) return <BrandLoading label="جارٍ فتح خدمات الاتصالات…" />;
  return <loaded.Telecom key={props.owner} {...props} />;
}
