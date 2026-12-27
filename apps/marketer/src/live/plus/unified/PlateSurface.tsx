import React, { useEffect, useRef, useCallback, useMemo } from "react";
import { StyleSheet } from "react-native";
import { WebView } from "react-native-webview";
import { NativeStars } from "./NativeStars";
import type { PlateProps } from "./sceneModel";

import script from "../../../../.expo/plus-plates.js";
const source={html:`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'">
<style>body{margin:0;overflow:hidden}canvas{position:absolute;left:0;width:100%;height:100%}#art{width:48%;max-width:215px;height:auto;top:50%;transform:translateY(-50%)}</style>
<canvas id="field" width="720" height="360"></canvas><canvas id="art" width="450" height="450"></canvas>
<script>${script}
window.plates=mountPlates(document.getElementById('art'),document.getElementById('field'),()=>window.ReactNativeWebView.postMessage('seen'));</script>`};
export default function PlateSurface(props:PlateProps) {
  if(props.options.key==="stars"&&NativeStars)return <NativeStars options={props.options}/>;
  if(props.options.key==="off"&&props.options.reduce)return null;
  return <SeasonalPlate {...props}/>;
}
function SeasonalPlate({options,onSeen}:PlateProps) {
  const web=useRef<WebView<object>>(null);
  const message=useMemo(()=>JSON.stringify(options),[options]);
  const send=useCallback(()=>web.current?.injectJavaScript("window.plates?.update("+message+");true;"),[message]);
  useEffect(()=>{send()},[send]);
  // This small transparent canvas is decorative. Composite it in software on Android
  // so its frames do not compete for graphics buffers with the rewards gallery.
  return <WebView ref={web} androidLayerType="software" style={styles.transparent} source={source} scrollEnabled={false} onLoadEnd={send}
    onMessage={e=>{if(e.nativeEvent.data==="seen")onSeen()}} originWhitelist={["about:blank"]} allowFileAccess={false}
    onShouldStartLoadWithRequest={e=>e.url==="about:blank"} domStorageEnabled={false} setSupportMultipleWindows={false}/>;
}
const styles=StyleSheet.create({transparent:{backgroundColor:"transparent"}});
