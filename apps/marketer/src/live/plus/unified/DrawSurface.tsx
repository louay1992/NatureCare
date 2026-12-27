import React, { useCallback, useEffect, useRef } from "react";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { useDrawTheme } from "./useDrawTheme";
import type { DrawProps } from "./drawHost";

import script from "../../../../.expo/plus-drawDocument.js";
const source={html:`<!doctype html><html dir="rtl" lang="ar"><head><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src https: data:; font-src data:">
<style>body{margin:0}</style></head><body><main></main><style id="draw-theme"></style>
<script>
${script}
document.querySelector("main").innerHTML=drawMarkup;
window.setDrawTheme=css=>{document.getElementById("draw-theme").textContent=css};
let serial=0; const pending=new Map();
const send=data=>window.ReactNativeWebView.postMessage(JSON.stringify(data));
window.answer=(n,error,value)=>{const entry=pending.get(n);if(!entry)return;pending.delete(n);if(error)entry.reject(Error(error));else entry.resolve(value)};
const bridge=mountDraw(window,document,{
  endDraw(destination){bridge.leave();send({kind:"close",destination})},
  sound(key){send({kind:"sound",key})},
  drawRequest(action,payload){return new Promise((resolve,reject)=>{const n=++serial;pending.set(n,{resolve,reject});send({kind:"request",action,payload,n})})}
});
window.addEventListener("pagehide",()=>bridge.leave(),{once:true});
send({kind:"ready"});
</script></body></html>`};

export default function DrawSurface({state,mute,reduce,hidden,endDraw,sound,drawRequest}:DrawProps) {
 const {background,css}=useDrawTheme();
 const web=useRef<WebView<object>>(null),ready=useRef(false);
 const invoke=useCallback((call:string,...values:unknown[])=>{
   const args=JSON.stringify(values).replace(/</g,"\\u003c");
   web.current?.injectJavaScript(call+".apply(null,"+args+");true;");
 },[]);
 const receive=useCallback((event:WebViewMessageEvent)=>{
   let message;
   try{message=JSON.parse(event.nativeEvent.data)}catch{return}
   if(!message || typeof message!=="object")return;
   const {kind,key,action,payload,n,destination}=message;
   if(kind==="ready"){ready.current=true;invoke("window.setDrawTheme",css);invoke("window.bridge.open",state,mute,reduce,hidden);return}
   if(!ready.current)return;
   if(kind==="close"){endDraw(destination==="vouchers"?destination:undefined);return}
   if(kind==="sound"&&typeof key==="string"){sound(key);return}
   if(kind!=="request"||!Number.isSafeInteger(n)||!payload||typeof payload!=="object")return;
   void drawRequest(action,payload).then(result=>invoke("window.answer",n,null,result),()=>invoke("window.answer",n,"تعذّر تأكيد العملية. تحقّقي من الاتصال وحاولي مجدداً."));
 },[endDraw,drawRequest,hidden,mute,reduce,sound,state,invoke,css]);
 useEffect(()=>{if(ready.current)invoke("window.setDrawTheme",css)},[css,invoke]);
 useEffect(()=>{if(ready.current)invoke("window.bridge.refresh",state)},[state,invoke]);
 return <WebView style={{backgroundColor:background}} ref={web} source={source} onMessage={receive} originWhitelist={["about:blank"]} allowFileAccess={false}
    onShouldStartLoadWithRequest={e=>e.url==="about:blank"} domStorageEnabled={false} setSupportMultipleWindows={false}
    onContentProcessDidTerminate={()=>web.current?.reload()}/>;
}
