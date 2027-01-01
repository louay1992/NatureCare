import React, { useEffect, useRef, useState } from "react";
import { Modal, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ToastLayer } from "@naturecare/ui";
import { WebView } from "react-native-webview";
import { Button, Txt } from "../../design/kit";
import { isTool, type PreviewProps } from "./customerPreview";

const uri = "https://shop.nature-care.net/s/preview/draft";
const source = { uri };

// Keep the same isolated window until the seller closes it. A signed photo,
// a newly saved revision or a late public threshold read can arrive after
// shop-ready. Applying those updates must not reset the preview's basket.
function PreviewFrame({ build, edit, action, close }: PreviewProps & { close: () => void }) {
  const web = useRef<WebView<object>>(null);
  const [state, set] = useState<"opening" | "ready" | "failed">("opening");
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (state !== "opening") return;
    const timer = setTimeout(() => set("failed"), 20000);
    return () => clearTimeout(timer);
  }, [attempt, state]);
  useEffect(() => {
    if (state !== "ready") return;
    web.current?.injectJavaScript("window.postMessage(" + JSON.stringify(build()) + ",location.origin);true;");
  }, [build, state]);
  return <SafeAreaView style={{ flex: 1 }}>
    <Button small variant="ghost" title="إغلاق المعاينة" onPress={close} />
    {state === "failed" ? <View style={{ margin: 16, gap: 12 }}>
      <Txt accessibilityLiveRegion="polite">تعذّر فتح المتجر. تحقّقي من الاتصال وأعيدي المحاولة.</Txt>
      <Button title="إعادة المحاولة" onPress={() => { set("opening"); retry(n => n + 1); }} />
    </View> :
    <WebView<object> key={attempt} ref={web} source={source} incognito allowFileAccess={false} mixedContentMode="never"
      onError={() => set("failed")} onContentProcessDidTerminate={() => set("failed")}
      onShouldStartLoadWithRequest={request => request.url === uri}
      onMessage={e => {
        if (e.nativeEvent.url !== uri) return;
        const key = e.nativeEvent.data;
        if (key === "shop-ready") set("ready");
        else if (key === "close") close();
        else if (edit && isTool(key)) { close(); action(key); }
      }} />}
  </SafeAreaView>;
}

export function CustomerWindow(props: PreviewProps) {
  const { edit, request } = props;
  const [manual, set] = useState(false);
  const [closed, dismiss] = useState<number>();
  const open = manual || (!edit && request !== undefined && request !== closed);
  const close = () => { dismiss(request); set(false); };
  if (process.env.EXPO_PUBLIC_ACCEPTANCE_LOCAL === "1" || process.env.EXPO_PUBLIC_MARKETER_PREVIEW === "1" ||
      process.env.EXPO_PUBLIC_SUPERVISOR_CHANNEL === "supervisor-preview") return null;
  return <>
    <Button small variant="ghost" title={edit ? "تحرير بواجهة الزبون" : "فتح معاينة الزبون التفاعلية"} testID="showcase-v3" onPress={() => set(true)} />
    {open && <Modal visible onRequestClose={close}>
      <PreviewFrame {...props} close={close} />
      <ToastLayer />
    </Modal>}
  </>;
}

export const embeddedShop = false;
