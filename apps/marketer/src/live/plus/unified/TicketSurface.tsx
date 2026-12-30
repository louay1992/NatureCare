import React, { useCallback, useEffect, useRef } from "react";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { createTicketBridge, ticketDocumentOrigin, type TicketSurfaceProps } from "./ticketBridge";
import { applyTicket } from "./ticketApi";
import { tearDocument } from "./tearNative";

const source = { html: tearDocument };

export default function TicketSurface({ initial, settings, close, ready, failed }: TicketSurfaceProps) {
  const web = useRef<WebView<object>>(null);
  const bridge = useRef<ReturnType<typeof createTicketBridge> | null>(null);
  const send = useCallback((text: string) => {
    const literal = JSON.stringify(text).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
    web.current?.injectJavaScript("window.dispatchEvent(new MessageEvent('message',{data:" + literal + ",source:window}));true;");
  }, []);
  const receive = useCallback((event: WebViewMessageEvent) => {
    if (!ticketDocumentOrigin(event.nativeEvent.url)) return;
    const connection = bridge.current ??= createTicketBridge({ initial, settings, close, ready, send, apply: applyTicket });
    connection.receive(event.nativeEvent.data);
  }, [initial, settings, close, ready, send]);
  useEffect(() => { bridge.current?.update(settings); }, [settings]);
  useEffect(() => () => {
    bridge.current?.stop();
    bridge.current = null;
  }, []);

  return <WebView
    style={{ backgroundColor: "transparent" }} containerStyle={{ backgroundColor: "transparent" }} ref={web}
    source={source} onMessage={receive} originWhitelist={["about:blank"]} onShouldStartLoadWithRequest={event => event.url === "about:blank"}
    allowFileAccess={false} domStorageEnabled={false} setSupportMultipleWindows={false}
    onError={failed} onContentProcessDidTerminate={failed} onRenderProcessGone={failed} />;
}
