import React, { useEffect, useState, type ComponentProps } from "react";
import { SkeletonBlock, SkeletonRegion } from "@naturecare/ui";
import { Button } from "../../design/kit";

type Module = typeof import("./ExchangeHub");
type Props = ComponentProps<Module["ExchangeHub"]>;

// Keep the evidence picker, quote and history out of the web startup path.
// The worker precaches this chunk. A failed download never blocks the order itself.
export function ExchangeHub(props: Props) {
  const [loaded, setLoaded] = useState<Module | false | null>(null);
  useEffect(() => {
    if (loaded !== null) return;
    let live = true;
    import("./ExchangeHub").then(
      value => { if (live) setLoaded(value); },
      () => { if (live) setLoaded(false); },
    );
    return () => { live = false; };
  }, [loaded]);
  if (loaded) return <loaded.ExchangeHub {...props} />;
  if (loaded === false) return <Button title="إعادة تحميل التبديلات" variant="ghost" onPress={() => setLoaded(null)} />;
  return <SkeletonRegion label="تحميل التبديلات" style={{ gap: 12 }}>
    <SkeletonBlock width="42%" height={22} />
    <SkeletonBlock height={80} />
    <SkeletonBlock height={80} />
  </SkeletonRegion>;
}
