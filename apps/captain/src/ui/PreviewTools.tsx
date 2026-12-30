import React, {useEffect,useLayoutEffect,useState,useSyncExternalStore} from "react";
import {Alert,Platform,View,useWindowDimensions} from "react-native";
import * as Updates from "expo-updates";
import Constants from "expo-constants";
import {config} from "../services/config";
import {previewOperations} from "../services/previewOperations";
import {PreviewController} from "../domain/preview";
import {L,LeafButton,useLeaf} from "@naturecare/ui";

function Tools({locked}:{locked:boolean}){
  const c=useLeaf();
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
  return <View testID="captain-preview-tools" style={{backgroundColor:c.wash,paddingHorizontal:14,paddingVertical:8}}>
    <View style={[{flexDirection:"row-reverse",alignItems:"center",gap:10},stacked&&{flexDirection:"column",alignItems:"stretch",gap:6}]}>
      <View style={{flex:stacked?undefined:1,minWidth:0}}>
        <L size={13} weight={700}>معاينة الكابتن {Constants.expoConfig?.version}</L>
        <L size={12} color={c.muted} testID="captain-preview-revision">{revision} · captain-preview</L>
      </View>
      <LeafButton testID="captain-preview-action" size="small" kind={state.phase==="ready"?"main":"second"} busy={busy} disabled={state.phase==="ready"&&applyLocked} icon={state.phase==="ready"?"check":"refresh"}
        label={state.phase==="ready"?"تطبيق المعاينة":state.phase==="restarting"?"جارٍ إعادة الفتح…":busy?"جارٍ الجلب…":"جلب آخر تعديل"} onPress={state.phase==="ready"?apply:()=>{void controller.check();}}/>
    </View>
    <L size={12} color={state.phase==="error"?c.red:c.muted} accessibilityLiveRegion="polite" testID="captain-preview-status" style={{marginTop:2}}>{state.phase==="ready"&&applyLocked?"انتظر اكتمال العملية الحالية قبل تطبيق المعاينة":state.message}{state.phase==="downloading"&&typeof updateState.downloadProgress==="number"?` \u2066${Math.round(updateState.downloadProgress*100)}%\u2069`:""}</L>
  </View>;
}
export function PreviewTools({locked=false}:{locked?:boolean}){
  return config.quickPreview?<Tools locked={locked}/>:null;
}
