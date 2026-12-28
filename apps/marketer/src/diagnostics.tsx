import React from "react";
import { AppState, Platform, Text, View, Pressable } from "react-native";
import Constants from "expo-constants";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { requireOptionalNativeModule } from "expo";
import { createReporter, observeGlobals, safeToken } from "../../../diagnostics-core.js";
import { diagnosticRouteTemplate, expectedDiagnosticFailure, markDiagnosticReported, wasDiagnosticReported } from "./diagnosticPolicy";
import { createDiagnosticDelivery } from "./diagnosticTransport";
import { webDeviceInfo } from "./live/installationReport";
import { color, font, radius, scale, space, touch } from "./design/tokens";
import { pressFeedback } from "./design/press";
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
const info={app:"marketer",platform:Platform.OS,version:config?.version||"0.0.0",build:config?.android?.versionCode||0,environment:process.env.EXPO_PUBLIC_ACCEPTANCE_LOCAL==="1"?"acceptance":(config?.extra?.marketerPreview || config?.extra?.supervisorUpdateEnvironment==="preview")?"preview":"production",commit:process.env.EXPO_PUBLIC_SOURCE_COMMIT||config?.extra?.sourceCommit||null,os:device.os,device:device.model};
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
/** The screen after a render crash. It draws outside ThemeProvider and must not crash again, so it reads the static
 *  NatureCare tokens (plain objects: ivory page, ink text, the brand button, the Arabic face) rather than the theme
 *  hooks, and keeps the report id diagnostics.capture returned: a selectable Latin line she can quote to support. */
export class DiagnosticBoundary extends React.Component<React.PropsWithChildren,{failed:boolean;report:string|null}> {
 state={failed:false,report:null as string|null};
 static getDerivedStateFromError(){return {failed:true};}
 componentDidCatch(error:Error){this.setState({report:diagnostics.capture(error,{category:"ui_render",severity:"fatal"})});}
 render(){
  if(!this.state.failed)return this.props.children;
  const {report}=this.state;
  return <View style={{flex:1,padding:space.xl,justifyContent:"center",gap:space.lg,backgroundColor:color.ivory}}>
   <Text accessibilityRole="header" style={{fontFamily:font.bold,fontSize:scale.heading.size,lineHeight:scale.heading.line,textAlign:"center",color:color.ink}}>تعذّر عرض هذه الصفحة</Text>
   <Text style={{fontFamily:font.regular,fontSize:scale.body.size,lineHeight:scale.body.line,textAlign:"center",color:color.inkSoft}}>تُرسَل التفاصيل التقنية تلقائياً عند توفر الاتصال. يمكنك إعادة المحاولة.</Text>
   {!!report&&<View style={{alignItems:"center",gap:space.xs}}>
    <Text style={{fontFamily:font.regular,fontSize:scale.small.size,lineHeight:scale.small.line,textAlign:"center",color:color.inkSoft}}>رمز البلاغ إن احتجتِ التواصل مع الدعم:</Text>
    <Text selectable style={{fontSize:scale.small.size,lineHeight:scale.small.line,textAlign:"center",writingDirection:"ltr",color:color.ink}}>{report}</Text>
   </View>}
   <Pressable accessibilityRole="button" onPress={()=>this.setState({failed:false,report:null})}
    style={({pressed})=>[{minHeight:touch,padding:space.lg,justifyContent:"center",backgroundColor:color.brand,borderRadius:radius.lg,borderCurve:"continuous"},pressFeedback(pressed)]}>
    <Text style={{fontFamily:font.bold,fontSize:scale.body.size,lineHeight:scale.body.line,color:color.onBrand,textAlign:"center"}}>إعادة المحاولة</Text>
   </Pressable>
  </View>;
 }
}

export async function diagnosticFetch(input: RequestInfo|URL,init?:RequestInit):Promise<Response>{
 const url=typeof input==="string"?input:input instanceof URL?input.href:input.url;
 let operation="backend.request";try{const pathname=new URL(url).pathname;if(pathname.includes("/rpc/"))operation=pathname.split("/rpc/")[1];}catch{}
 // A failed, optional timing batch must not replace the current operation or generate a diagnostic.
 if(operation==="record_app_timings")return fetch(input,init);
 diagnosticContext(undefined,operation);
 // This is the single owner of HTTP 5xx reports. 408 and cancelled requests are expected outcomes.
 try{const response=await fetch(input,init);if(response.status>=500)reporter.capture({name:"ServerError",code:"HTTP_"+response.status},{category:"api_failure",operation});return response;}
 catch(error){
  // Android may reject an explicitly cancelled request with a generic TypeError.
  const signal=init?.signal ?? (typeof input==="object" && "signal" in input ? input.signal : undefined);
  if(!signal?.aborted) diagnostics.capture(error,{category:"api_failure",operation});
  throw error;
 }
}
