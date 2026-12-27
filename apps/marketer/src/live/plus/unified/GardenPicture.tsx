import React, { useRef, useCallback, useEffect } from "react";
import { WebView } from "react-native-webview";
import type { GardenFrame } from "./gardenScene";

import script from "../../../../.expo/plus-gardenScene.js";
const source={html:`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'">
<style>html,body{height:100%;margin:0;overflow:hidden;background:transparent}</style><body><script>${script}
window.update=mountGarden(document.body);</script></body>`};
export default function GardenPicture(props:GardenFrame){
 const frame=JSON.stringify(props),web=useRef<WebView<object>>(null);
 const send=useCallback(()=>web.current?.injectJavaScript("window.update?.("+frame+");true;"),[frame]);
 useEffect(()=>{send()},[send]);
 return <WebView androidLayerType="software" ref={web} source={source} scrollEnabled={false} onLoadEnd={send} style={{backgroundColor:"transparent"}}
    originWhitelist={["about:blank"]} allowFileAccess={false} onShouldStartLoadWithRequest={e=>e.url==="about:blank"} domStorageEnabled={false}/>;
}
