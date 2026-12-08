import React from "react";
import { AppState, Platform, Text, View, Pressable } from "react-native";
import Constants from "expo-constants";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { requireOptionalNativeModule } from "expo";
import { createReporter, observeGlobals, safeToken } from "../../../diagnostics-core.js";
import { diagnosticRouteTemplate, expectedDiagnosticFailure, markDiagnosticReported, wasDiagnosticReported } from "./diagnosticPolicy";
import { createDiagnosticDelivery } from "./diagnosticTransport";
import { webDeviceInfo } from "./live/installationReport";
const config = Constants.expoConfig;
const native = Platform.OS === "android" ? requireOptionalNativeModule<{context(route:string,operation:string):void;persist(event:string):void;deviceInfo():{model:string;os:string}}>("NatureCareDiagnostics") : null;
let device={model:"unknown",os:Platform.OS+"-"+String(Platform.Version)};
try{device=native?.deviceInfo()||device;}catch{}
// The web names its phone system and browser (never the full user agent), and whether it runs from the home screen.
if(Platform.OS==="web"&&typeof navigator!=="undefined"){const standalone=typeof matchMedia==="function"&&matchMedia("(display-mode: standalone)").matches||(navigator as {standalone?:boolean}).standalone===true;device=webDeviceInfo(navigator.userAgent,standalone);}
let client: any;
let identityReady = false, clientGeneration = 0;
let unsubscribeAuth: (() => void) | undefined;
let currentRoute="startup",currentOperation="startup";
const info={app:"marketer",platform:Platform.OS,version:config?.version||"0.0.0",build:config?.android?.versionCode||0,environment:process.env.EXPO_PUBLIC_ACCEPTANCE_LOCAL==="1"?"acceptance":config?.extra?.marketerPreview?"preview":"production",commit:process.env.EXPO_PUBLIC_SOURCE_COMMIT||config?.extra?.sourceCommit||null,os:device.os,device:device.model};
const endpoint=(process.env.EXPO_PUBLIC_SUPABASE_URL || "https://kppfaheorfkpifihjcpw.supabase.co") + "/functions/v1/app-diagnostics";
const deliverDiagnostic = createDiagnosticDelivery({
 endpoint,
 apiKey: process.env.EXPO_PUBLIC_SUPABASE_KEY || "sb_publishable_BbaCFpoD3OVVLAdjRlJiNQ_PW23Pr8_",
 getSession: async () => {
  // The reporter restores its queue before Supabase restores Auth. Retry after identification,
  // instead of sending persisted signed-in reports anonymously during that startup race.
  if (!client) throw Error("DIAGNOSTICS_AUTH_PENDING");
  const generation = clientGeneration;
  const waitingForIdentity = !identityReady;
  const result = await client.auth.getSession();
  if (result.error || generation !== clientGeneration) throw Error("DIAGNOSTICS_AUTH_PENDING");
  if (waitingForIdentity) {
   if (!identityReady) {
    diagnostics.identify(result.data.session?.user.id || null);
    identityReady = true;
   }
   // Let createReporter re-select the queued event's actor after identification.
   throw Error("DIAGNOSTICS_AUTH_PENDING");
  }
  return result.data.session;
 },
 fetch: (input, init) => fetch(input, init),
});
const reporter=createReporter({storage:AsyncStorage,info,events:globalThis,persist:event=>{try{event.severity==="fatal"&&native?.persist(JSON.stringify(event));}catch{}},send:deliverDiagnostic});
export const diagnostics = {
 ...reporter,
 capture(error: unknown, details?: Record<string, unknown>) {
  if (expectedDiagnosticFailure(error) || wasDiagnosticReported(error)) return null;
  const id = reporter.capture(error, details);
  if (id) markDiagnosticReported(error);
  return id;
 },
};
observeGlobals(diagnostics);
AppState.addEventListener("change",state=>{if(state==="active")void diagnostics.flush();});
export function attachDiagnosticClient(value:any){
 unsubscribeAuth?.();
 const generation = ++clientGeneration;
 client = value;
 identityReady = false;
 let authEvents = 0;
 const identify = (session: any) => {
  if (generation !== clientGeneration) return;
  diagnostics.identify(session?.user.id || null);
  identityReady = true;
  // Supabase auth callbacks must not await another auth operation while its lock is held.
  void Promise.resolve().then(() => diagnostics.flush());
 };
 const result = client.auth.onAuthStateChange((_event:string,session:any) => { authEvents++; identify(session); });
 unsubscribeAuth = () => result.data.subscription.unsubscribe();
 const observedEvents = authEvents;
 void client.auth.getSession().then(({data,error}:any) => {
  if (!error && authEvents === observedEvents) identify(data.session);
 }).catch(() => {});
}
export function diagnosticContext(route?:string,operation?:string){currentRoute=diagnosticRouteTemplate(route,currentRoute);currentOperation=safeToken(operation,currentOperation);diagnostics.context({route:currentRoute,operation:currentOperation});try{native?.context(currentRoute,currentOperation);}catch{}}
export class DiagnosticBoundary extends React.Component<React.PropsWithChildren,{failed:boolean}> {
 state={failed:false};
 static getDerivedStateFromError(){return {failed:true};}
 componentDidCatch(error:Error){diagnostics.capture(error,{category:"ui_render",severity:"fatal"});}
 render(){return this.state.failed?<View style={{flex:1,padding:24,justifyContent:"center",backgroundColor:"#f4f3ed"}}><Text style={{fontSize:20,textAlign:"center",color:"#153e35"}}>تعذّر عرض هذه الصفحة</Text><Text style={{marginVertical:16,textAlign:"center",color:"#334b43"}}>تُرسَل التفاصيل التقنية تلقائياً عند توفر الاتصال. يمكنك إعادة المحاولة.</Text><Pressable accessibilityRole="button" onPress={()=>this.setState({failed:false})} style={({pressed})=>({padding:16,backgroundColor:"#153e35",borderRadius:16,opacity:pressed?0.8:1})}><Text style={{color:"white",textAlign:"center"}}>إعادة المحاولة</Text></Pressable></View>:this.props.children;}
}

export async function diagnosticFetch(input: RequestInfo|URL,init?:RequestInit):Promise<Response>{
 const url=typeof input==="string"?input:input instanceof URL?input.href:input.url;
 let operation="backend.request";try{const pathname=new URL(url).pathname;if(pathname.includes("/rpc/"))operation=pathname.split("/rpc/")[1];}catch{}
 diagnosticContext(undefined,operation);
 // This is the single owner of HTTP 5xx reports. 408 and cancelled requests are expected outcomes.
 try{const response=await fetch(input,init);if(response.status>=500)reporter.capture({name:"ServerError",code:"HTTP_"+response.status},{category:"api_failure",operation});return response;}
 catch(error){diagnostics.capture(error,{category:"api_failure",operation});throw error;}
}
