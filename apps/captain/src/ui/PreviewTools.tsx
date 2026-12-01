import React, {useEffect,useState,useSyncExternalStore} from "react";
import {ActivityIndicator,Alert,Platform,View} from "react-native";
import * as Updates from "expo-updates";
import Constants from "expo-constants";
import {config} from "../services/config";
import {PreviewController} from "../domain/preview";
import {Button,Text,useTheme} from "./primitives";

function Tools({locked}:{locked:boolean}){
  const {colors,s}=useTheme();
  const updateState=Updates.useUpdates();
  const [controller]=useState(()=>new PreviewController({
    enabled:()=>Platform.OS==="android"&&Updates.isEnabled,
    check:Updates.checkForUpdateAsync,fetch:Updates.fetchUpdateAsync,
    pending:()=>false,reload:Updates.reloadAsync,
  }));
  useEffect(()=>controller.setPending(updateState.isUpdatePending),[controller,updateState.isUpdatePending]);
  const state=useSyncExternalStore(controller.subscribe,controller.snapshot,controller.snapshot);
  const busy=["checking","downloading","restarting"].includes(state.phase);
  const revision=Updates.updateId?.slice(0,8)||process.env.EXPO_PUBLIC_CAPTAIN_PREVIEW_REVISION?.slice(0,12)||"تأسيسية";
  const apply=()=>{
    if(locked)return;
    Alert.alert("تطبيق المعاينة","سيُعاد فتح التطبيق. احفظ أي مسودة أو تعديل قبل المتابعة.",[
      {text:"لاحقاً",style:"cancel"},
      {text:"حفظت عملي، طبّق المعاينة",onPress:()=>{if(!locked)void controller.restart();}},
    ]);
  };
  return <View testID="captain-preview-tools" style={{backgroundColor:colors.card,borderBottomWidth:1,borderColor:colors.border,paddingHorizontal:12,paddingVertical:8}}>
    <View style={[s.row,{gap:10}]}>
      <View style={{flex:1,minWidth:0}}>
        <Text style={{fontSize:13,fontWeight:"700"}}>معاينة الكابتن · {Constants.expoConfig?.version}</Text>
        <Text testID="captain-preview-revision" style={{fontSize:11,color:colors.muted}}>{revision} · captain-preview</Text>
      </View>
      {busy&&<ActivityIndicator accessibilityLabel="جارٍ جلب المعاينة" color={colors.primary} size="small"/>}
      <Button testID="captain-preview-action" style={{minHeight:44,paddingHorizontal:12}} label={state.phase==="ready"?"تطبيق المعاينة":busy?"جارٍ الجلب…":"جلب آخر تعديل"}
        disabled={busy||(state.phase==="ready"&&locked)} icon={state.phase==="ready"?"check":"refresh"}
        onPress={state.phase==="ready"?apply:()=>{void controller.check();}}/>
    </View>
    <Text accessibilityLiveRegion="polite" testID="captain-preview-status" style={{fontSize:11,color:state.phase==="error"?colors.red:colors.muted,marginTop:2}}>{state.message}{state.phase==="downloading"&&typeof updateState.downloadProgress==="number"?` · ${Math.round(updateState.downloadProgress*100)}٪`:""}</Text>
  </View>;
}
export function PreviewTools({locked=false}:{locked?:boolean}){
  return config.quickPreview?<Tools locked={locked}/>:null;
}
