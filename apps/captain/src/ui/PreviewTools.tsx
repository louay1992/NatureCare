import React, {useEffect,useLayoutEffect,useState,useSyncExternalStore} from "react";
import {ActivityIndicator,Alert,Platform,View,useWindowDimensions} from "react-native";
import * as Updates from "expo-updates";
import Constants from "expo-constants";
import {config} from "../services/config";
import {previewOperations} from "../services/previewOperations";
import {PreviewController} from "../domain/preview";
import {Button,Text,useMotion,useTheme} from "./primitives";

function Tools({locked}:{locked:boolean}){
  const {colors,s}=useTheme();
  const motion=useMotion();
  const {width,fontScale}=useWindowDimensions();
  const stacked=width<380||fontScale>1.2;
  const operations=useSyncExternalStore(previewOperations.subscribe,previewOperations.snapshot,previewOperations.snapshot);
  const applyLocked=locked||operations>0;
  const updateState=Updates.useUpdates();
  const [controller]=useState(()=>new PreviewController({
    enabled:()=>Platform.OS==="android"&&Updates.isEnabled,
    check:Updates.checkForUpdateAsync,fetch:Updates.fetchUpdateAsync,
    pending:()=>false,reload:Updates.reloadAsync,locked:()=>previewOperations.snapshot()>0,
  }));
  useLayoutEffect(()=>controller.setLocked(locked),[controller,locked]);
  useEffect(()=>controller.setPending(updateState.isUpdatePending),[controller,updateState.isUpdatePending]);
  const state=useSyncExternalStore(controller.subscribe,controller.snapshot,controller.snapshot);
  const busy=["checking","downloading","restarting"].includes(state.phase);
  const revision=Updates.updateId?.slice(0,8)||process.env.EXPO_PUBLIC_CAPTAIN_PREVIEW_REVISION?.slice(0,12)||"تأسيسية";
  const apply=()=>{
    if(applyLocked)return;
    Alert.alert("تطبيق المعاينة","سيُعاد فتح التطبيق. احفظ أي مسودة أو تعديل قبل المتابعة.",[
      {text:"لاحقاً",style:"cancel"},
      {text:"حفظت عملي، طبّق المعاينة",onPress:()=>{void controller.restart();}},
    ]);
  };
  return <View testID="captain-preview-tools" style={{backgroundColor:colors.card,borderBottomWidth:1,borderColor:colors.border,paddingHorizontal:12,paddingVertical:8}}>
    <View style={[s.row,{gap:10},stacked&&{flexDirection:"column",alignItems:"stretch",gap:6}]}>
      <View style={{flex:stacked?undefined:1,minWidth:0}}>
        <Text style={{fontSize:13,fontWeight:"700"}}>معاينة الكابتن · {Constants.expoConfig?.version}</Text>
        <Text testID="captain-preview-revision" style={{fontSize:11,color:colors.muted}}>{revision} · captain-preview</Text>
      </View>
      <View style={[s.row,{gap:6}]}><View style={{width:20,alignItems:"center"}}>{busy&&motion&&<ActivityIndicator accessibilityLabel={state.phase==="restarting"?"جارٍ إعادة فتح المعاينة":"جارٍ جلب المعاينة"} color={colors.primary} size="small"/>}</View>
      <Button testID="captain-preview-action" style={{minHeight:44,paddingHorizontal:12,...(stacked?{flex:1}:{})}} label={state.phase==="ready"?"تطبيق المعاينة":state.phase==="restarting"?"جارٍ إعادة الفتح…":busy?"جارٍ الجلب…":"جلب آخر تعديل"}
        disabled={busy||(state.phase==="ready"&&applyLocked)} icon={state.phase==="ready"?"check":"refresh"}
        onPress={state.phase==="ready"?apply:()=>{void controller.check();}}/></View>
    </View>
    <Text accessibilityLiveRegion="polite" testID="captain-preview-status" style={{fontSize:11,color:state.phase==="error"?colors.red:colors.muted,marginTop:2}}>{state.phase==="ready"&&applyLocked?"انتظر اكتمال العملية الحالية قبل تطبيق المعاينة":state.message}{state.phase==="downloading"&&typeof updateState.downloadProgress==="number"?` · ${Math.round(updateState.downloadProgress*100)}٪`:""}</Text>
  </View>;
}
export function PreviewTools({locked=false}:{locked?:boolean}){
  return config.quickPreview?<Tools locked={locked}/>:null;
}
