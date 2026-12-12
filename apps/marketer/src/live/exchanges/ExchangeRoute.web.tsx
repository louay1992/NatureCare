import React, { useEffect, useState, type ComponentProps } from "react";
import { ActivityIndicator } from "react-native";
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
  return <ActivityIndicator accessibilityLabel="تحميل التبديلات" />;
}
