import React, { useEffect, useState } from "react";
import { AppState, View } from "react-native";
import { Banner } from "../../design/kit";
import { space } from "../../design/tokens";
import { availabilityAge, labelLifetime } from "./availabilityRefresh";
import { loadAvailabilityCatalogue, useAvailabilityCatalogue, useLabelRefresh } from "./availabilityService";

export function AvailabilityNotice({ offline }: { offline: boolean }) {
  const labels = useAvailabilityCatalogue();
  const status = useLabelRefresh();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const update = () => { if (AppState.currentState === "active") setNow(Date.now()); };
    const timer = setInterval(update, 30_000);
    const sub = AppState.addEventListener("change", update);
    return () => { clearInterval(timer); sub.remove(); };
  }, []);
  const stale = labels && (!status.at || now - status.at >= labelLifetime);
  if (!status.failures && !stale && !(offline && labels)) return null;
  const age = availabilityAge(labels?.checked_at, now);
  const message = (status.loading ? "جارٍ تحديث التوفّر." : status.failures ? "تعذّر تحديث التوفّر." : "قد يكون التوفّر تغيّر.") +
    (age ? " آخر تحقق " + age + "." : " تحقّقي قبل الطلب.");
  return <View style={{ paddingHorizontal: space.md }}>
    <Banner tone="warning" animate={false} message={message} action={offline || status.loading ? undefined :
      { title: "إعادة المحاولة", onPress: () => { setNow(Date.now()); void loadAvailabilityCatalogue(true); } }} />
  </View>;
}
