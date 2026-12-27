import { ToastLayer } from "@naturecare/ui";
import React, { useRef, useState } from "react";
import { Modal } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { WebView } from "react-native-webview";
import { Button } from "../../design/kit";
import { callbacks, readEditor } from "./studioController";
import type { StudioProps } from "./studioModel";

// The WebView runs the packaged editor, never a remote seller document.
const source = require("../../../node_modules/.naturecare/studio-native.js") as string;
const theme = require("../../../node_modules/.naturecare/studio-theme.js");
const html =
  '<!doctype html><html lang="ar" dir="rtl" style="height:100%"><meta name="viewport" content="width=device-width,initial-scale=1,interactive-widget=resizes-content"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src https: blob: data:; style-src \'unsafe-inline\'; script-src \'unsafe-inline\'; form-action \'none\'"><body class="editing"><script>const module={};' +
  source +
  "\nconst theme=" +
  JSON.stringify(theme) +
  ';const pending=new Map();let seq=0;function call(method,...args){return new Promise((ok,fail)=>{pending.set(++seq,{ok,fail});window.ReactNativeWebView.postMessage(JSON.stringify({seq,method,args}))})}window.start=input=>{window.editor=module.exports(document.body,input,{save:(...a)=>call("save",...a),preview:t=>call("preview",t),upload:d=>call("upload",d)},theme)};window.reply=(id,v,err)=>{const a=pending.get(id);pending.delete(id);if(a)err?a.fail(Error(err)):a.ok(v)};</script></body></html>';
const page = { html };
export function Studio(props: StudioProps) {
  const [open, setOpen] = useState(false);
  const [failed, fail] = useState(false);
  const ref = useRef<WebView<object>>(null);
  const close = () => {
    fail(false);
    setOpen(false);
  };
  const back = () => ref.current?.injectJavaScript("window.editor?.back();true;");
  const handlers = callbacks(() => props);
  return (
    <>
      <Button title="تحرير واجهة المتجر" onPress={() => setOpen(true)} />
      {open && (
        <Modal visible onRequestClose={back}>
          <SafeAreaView style={{ flex: 1 }}>
            <Button title={failed ? "تعذّر فتح المحرّر • إغلاق" : "رجوع"} onPress={failed ? close : back} />
            <WebView<object>
              ref={ref}
              source={page}
              originWhitelist={["*"]}
              allowFileAccess={false}
              incognito
              mixedContentMode="never"
              onShouldStartLoadWithRequest={(e) => e.url === "about:blank" || e.url.startsWith("data:text/html")}
              onLoad={() => {
                void readEditor(props)
                  .then((v) => ref.current?.injectJavaScript("window.start(" + JSON.stringify(v) + ");true;"))
                  .catch(() => fail(true));
              }}
              onError={() => fail(true)}
              onMessage={async (e) => {
                const { seq, method, args } = JSON.parse(e.nativeEvent.data);
                if (!Number.isSafeInteger(seq) || !Array.isArray(args)) return;
                if (method === "preview") {
                  close();
                  props.preview(args[0]);
                  return;
                }
                if (method !== "upload" && method !== "save") return;
                try {
                  const data = await (method === "upload" ? handlers.upload(args[0]) : handlers.save(args[0], args[1]));
                  ref.current?.injectJavaScript("window.reply(" + seq + "," + JSON.stringify(data) + ");true;");
                } catch {
                  ref.current?.injectJavaScript("window.reply(" + seq + ",null,'تعذّر الحفظ. أعيدي المحاولة');true;");
                }
              }}
            />
          </SafeAreaView>
          <ToastLayer />
        </Modal>
      )}
    </>
  );
}
