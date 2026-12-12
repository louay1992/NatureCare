import React, { useEffect, useState, type ComponentProps } from "react";
import { BrandLoading } from "../../design/BrandLoading";
import { Banner } from "../../design/kit";

type Module = typeof import("./Wallet");
type Props = ComponentProps<Module["WalletScreen"]>;

// Statements and withdrawal forms are needed only when the wallet is opened.
export function WalletScreen(props: Props) {
  const [loaded, setLoaded] = useState<Module | false | null>(null);
  useEffect(() => {
    if (loaded !== null) return;
    let live = true;
    import("./Wallet").then(
      value => { if (live) setLoaded(value); },
      () => { if (live) setLoaded(false); },
    );
    return () => { live = false; };
  }, [loaded]);
  if (loaded) return <loaded.WalletScreen {...props} />;
  if (loaded === false) return <Banner tone="danger" message="تعذّر تحميل المحفظة."
    action={{ title: "إعادة المحاولة", onPress: () => setLoaded(null) }} />;
  return <BrandLoading />;
}
