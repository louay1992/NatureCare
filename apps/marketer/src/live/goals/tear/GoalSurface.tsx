import React, { useCallback, useEffect, useRef } from "react";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import script from "../../../../.expo/goal-scene.js";
import { isPrizeDocument, connectPrize, type SurfaceProps, type PrizeMessage } from "./protocol";

const html = `<!doctype html><html dir="rtl" lang="ar"><head>
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; media-src data:; font-src data:">
<style>html,body,main{position:absolute;inset:0;margin:0;background:#092f23}</style></head>
<body><main></main><script>
${script}
const surface=mountGoal(document.querySelector("main").attachShadow({mode:"open"}),action=>window.ReactNativeWebView.postMessage(action));
window.addEventListener("message",e=>{if(e.source===window)surface.receive(e.data)});
window.addEventListener("pagehide",()=>surface.leave(),{once:true});
window.ReactNativeWebView.postMessage("init");
</script></body></html>`;
const source = { html };
export default function GoalSurface(props: SurfaceProps) {
  const view = useRef<WebView<object>>(null);
  const link = useRef<ReturnType<typeof connectPrize> | null>(null);
  const send = useCallback((msg: PrizeMessage) => {
    const literal = JSON.stringify(msg)
      .replace(/</g, "\\u003c")
      .replace(/\u2028/g, "\\u2028")
      .replace(/\u2029/g, "\\u2029");
    view.current?.injectJavaScript(
      "window.dispatchEvent(new MessageEvent('message',{source:window,data:" + literal + "}));true;",
    );
  }, []);
  const receive = (e: WebViewMessageEvent) => {
    const { url, data } = e.nativeEvent;
    if (!isPrizeDocument(url)) return;
    if (data === "init") {
      if (link.current) {
        props.failed();
        return;
      }
      link.current = connectPrize(props, send);
      send(props.initial);
      return;
    }
    void link.current?.handle(data);
  };
  useEffect(
    () => () => {
      link.current?.stop();
      link.current = null;
    },
    [],
  );
  return (
    <WebView
      ref={view}
      source={source}
      onMessage={receive}
      originWhitelist={["about:blank"]}
      onShouldStartLoadWithRequest={(e) => e.url === "about:blank"}
      allowFileAccess={false}
      setSupportMultipleWindows={false}
      domStorageEnabled={false}
      onError={props.failed}
      onContentProcessDidTerminate={props.failed}
      onRenderProcessGone={props.failed}
    />
  );
}
