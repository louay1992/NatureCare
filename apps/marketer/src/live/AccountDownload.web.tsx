import React, { useEffect, useState } from "react";
import type { DownloadProps } from "./AccountDownload";
import { BrandLoading } from "../design/BrandLoading";
import { AccountLoadError } from "./AuthScreen";
export { requestedDownload, finishDownload } from "./AccountDownloadRequest";

// Keep the optional UI out of the initial sales-web bundle and out of native builds.
type Panel = typeof import("./AccountDownloadPanel.web").default;
export function AccountDownload(props: DownloadProps) {
  const [View, setView] = useState<Panel>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    void import("./AccountDownloadPanel.web")
      .then(mod => { if (active) setView(() => mod.default); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, []);
  if (failed) return <AccountLoadError phone="" error="تعذّر تحميل دليل التطبيق. تحقّقي من الاتصال وأعيدي المحاولة."
    onRetry={props.refresh} onLogout={props.logout} />;
  return View ? <View {...props} /> : <BrandLoading label="نجهّز دليل حسابكِ…" />;
}
