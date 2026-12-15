import React, { useEffect, useState } from "react";
import { Modal, View } from "react-native";
import { ToastLayer } from "@naturecare/ui";
import { BrandLoading } from "../../design/BrandLoading";
import { Banner, Button } from "../../design/kit";
import { useWebBack } from "../web/history";

type Module = typeof import("./Studio");

// The editor and artwork are only needed once a seller opens a design.
export function Studio(props: React.ComponentProps<Module["Studio"]>) {
  const [loaded, setLoaded] = useState<Module | false | null>(null);
  useWebBack(!loaded, props.close);
  useEffect(() => {
    if (loaded !== null) return;
    let active = true;
    import("./Studio").then(
      value => { if (active) setLoaded(value); },
      () => { if (active) setLoaded(false); },
    );
    return () => { active = false; };
  }, [loaded]);
  if (loaded) return <loaded.Studio {...props} />;
  return <Modal transparent visible onRequestClose={props.close}>
    <View style={{ flex: 1, justifyContent: "center", backgroundColor: "rgba(0,0,0,0.5)", padding: 20, gap: 12 }}>
      {loaded === false ? <Banner tone="danger" message="تعذّر فتح تصاميمي."
        action={{ title: "إعادة المحاولة", onPress: () => setLoaded(null) }} />
        : <BrandLoading label="جارٍ فتح تصاميمي…" />}
      <Button title="إغلاق" onPress={props.close} />
    </View>
    <ToastLayer />
  </Modal>;
}
