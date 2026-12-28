import React from "react";
import { AppState, Platform, Text, View, Pressable } from "react-native";
import Constants from "expo-constants";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { requireOptionalNativeModule } from "expo";
import { createReporter, observeGlobals, safeToken } from "../../../diagnostics-core.js";
const config = Constants.expoConfig;
const native = Platform.OS === "android" ? requireOptionalNativeModule<{context(route:string,operation:string):void;persist(event:string):void;deviceInfo():{model:string;os:string}}>("NatureCareDiagnostics") : null;
let device={model:"unknown",os:Platform.OS+"-"+String(Platform.Version)};
try{device=native?.deviceInfo()||device;}catch{}
let client: any;
let currentRoute="startup",currentOperation="startup";
const info={app:"captain",platform:Platform.OS,version:config?.version||"0.0.0",build:config?.android?.versionCode||0,environment:process.env.EXPO_PUBLIC_ACCEPTANCE_LOCAL==="1"?"acceptance":config?.extra?.delivery?.preview?"preview":"production",commit:config?.extra?.delivery?.quickPreview?process.env.EXPO_PUBLIC_CAPTAIN_SOURCE_COMMIT||null:config?.extra?.sourceCommit||null,os:device.os,device:device.model};
const endpoint=Constants.expoConfig?.extra?.delivery?.supabaseUrl + "/functions/v1/app-diagnostics";
export const diagnostics=createReporter({storage:AsyncStorage,info,events:globalThis,persist:event=>{try{event.severity==="fatal"&&native?.persist(JSON.stringify(event));}catch{}},
 send:async(event,actor)=>{
  const session=(await client?.auth.getSession())?.data.session;
  const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),4000);
  try {const response=await fetch(endpoint,{method:"POST",signal:controller.signal,headers:{"content-type":"application/json",apikey:Constants.expoConfig?.extra?.delivery?.supabaseAnonKey,...(actor&&session?.user.id===actor?{Authorization:"Bearer "+session.access_token}:{})},body:JSON.stringify(event)});
   if(response.status===400||response.status===413)return true;
   if(!response.ok)throw Error("DIAGNOSTICS_DELIVERY");return true;
  }finally{clearTimeout(timeout);}
 }});
observeGlobals(diagnostics);
AppState.addEventListener("change",state=>{if(state==="active")void diagnostics.flush();});
export function attachDiagnosticClient(value:any){client=value;void client.auth.getSession().then(({data}:any)=>diagnostics.identify(data.session?.user.id||null)).catch(()=>{});client.auth.onAuthStateChange((_event:string,session:any)=>{diagnostics.identify(session?.user.id||null);});}
export function diagnosticContext(route?:string,operation?:string){currentRoute=safeToken(route,currentRoute);currentOperation=safeToken(operation,currentOperation);diagnostics.context({route:currentRoute,operation:currentOperation});try{native?.context(currentRoute,currentOperation);}catch{}}
export class DiagnosticBoundary extends React.Component<React.PropsWithChildren,{failed:boolean}> {
 state={failed:false};
 static getDerivedStateFromError(){return {failed:true};}
 componentDidCatch(error:Error){diagnostics.capture(error,{category:"ui_render",severity:"fatal"});}
 render(){return this.state.failed?<View style={{flex:1,padding:24,justifyContent:"center",backgroundColor:"#f4f3ed"}}><Text style={{fontSize:20,textAlign:"center",color:"#153e35"}}>تعذّر عرض هذه الصفحة</Text><Text style={{marginVertical:16,textAlign:"center",color:"#334b43"}}>تُرسَل التفاصيل التقنية تلقائياً عند توفر الاتصال. يمكنك إعادة المحاولة.</Text><Pressable accessibilityRole="button" onPress={()=>this.setState({failed:false})} style={{padding:16,backgroundColor:"#153e35",borderRadius:16}}><Text style={{color:"white",textAlign:"center"}}>إعادة المحاولة</Text></Pressable></View>:this.props.children;}
}

export async function diagnosticFetch(input: RequestInfo|URL,init?:RequestInit):Promise<Response>{
 const url=typeof input==="string"?input:input instanceof URL?input.href:input.url;
 let operation="backend.request";try{const pathname=new URL(url).pathname;if(pathname.includes("/rpc/"))operation=pathname.split("/rpc/")[1];}catch{}
 // A failed, optional timing batch must not replace the current operation or generate a diagnostic.
 if(operation==="record_app_timings")return fetch(input,init);
 diagnosticContext(undefined,operation);
 try{const response=await fetch(input,init);if(response.status>=500||response.status===408)diagnostics.capture({name:"ServerError",code:"HTTP_"+response.status},{category:"api_failure",operation});return response;}
 catch(error){diagnostics.capture(error,{category:"api_failure",operation});throw error;}
}
