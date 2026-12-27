import React, { useRef, useState } from "react";
import { Modal, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ToastLayer } from "@naturecare/ui";
import { WebView } from "react-native-webview";
import { Button } from "../../design/kit";
import { isTool, type PreviewProps } from "./customerPreview";

const uri = "https://shop.nature-care.net/s/preview/draft";
export function CustomerWindow({ build, edit, action, request }: PreviewProps) {
  const web = useRef<WebView<object>>(null);
  const [manual, set] = useState(false);
  const [closed, dismiss] = useState<number>();
  const open=manual || (!edit && request!==undefined && request!==closed);
  const close = () => { dismiss(request); set(false); };
  if (process.env.EXPO_PUBLIC_ACCEPTANCE_LOCAL === "1" || process.env.EXPO_PUBLIC_MARKETER_PREVIEW === "1" ||
      process.env.EXPO_PUBLIC_SUPERVISOR_CHANNEL === "supervisor-preview") return null;
  return <>
    <Button small variant="ghost" title={edit ? "تحرير بواجهة الزبون" : "فتح معاينة الزبون التفاعلية"} testID="showcase-v3" onPress={() => set(true)} />
    {open && <Modal visible onRequestClose={close}>
      <SafeAreaView style={{ flex: 1 }}>
        <View><Button small variant="ghost" title="إغلاق المعاينة" onPress={close} /></View>
        <WebView<object> ref={web} source={{ uri }} incognito allowFileAccess={false} mixedContentMode="never"
          onShouldStartLoadWithRequest={request => request.url === uri}
          onMessage={e => {
            if (e.nativeEvent.url !== uri) return;
            const key = e.nativeEvent.data;
            if (key === "shop-ready") web.current?.injectJavaScript("window.postMessage(" + JSON.stringify(build()) + ",location.origin);true;");
            else if (key === "close") close();
            else if (edit && isTool(key)) { close(); action(key); }
          }} />
      </SafeAreaView>
      <ToastLayer />
    </Modal>}
  </>;
}

export const embeddedShop = false;
