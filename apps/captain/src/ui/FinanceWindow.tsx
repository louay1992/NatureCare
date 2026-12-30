import React from "react";
import { Modal, Pressable, View } from "react-native";
import { Icon, Sheet, Text, useTheme } from "./primitives";

/** A scrolling financial task owns its list, footer and nested sheets. Ledger and round need the app's
 *  live order overlay above them, so use the same frame inline there, preserving their navigation state. */
export function FinanceWindow({title,backLabel="رجوع إلى حسابي",onBack,testID,closeID,children,inline,busy,backStep,inner,tools,closeRef:given}: {
  title:string; backLabel?:string; onBack?:()=>void; testID?:string; closeID?:string; children:React.ReactNode;
  inline?:boolean; busy?:boolean; backStep?:()=>void;
  /** An inner page of the window: the arrow before the title leads to the page it was opened from, and X still leaves. */
  inner?:{label:string;onPress:()=>void};
  /** What acts on the page as a whole, beside its title. */
  tools?:React.ReactNode;
  /** Receives the animated close, for a page that ends itself. */
  closeRef?:React.MutableRefObject<(()=>void)|null>;
}) {
  const {s,colors}=useTheme();
  const own=React.useRef<(()=>void)|null>(null),closeRef=given??own;
  const close=()=>{
    if(busy)return;
    if(backStep){backStep();return;}
    if(!inline&&closeRef.current)closeRef.current();
    else onBack?.();
  };
  const frame=<View style={{flex:1,backgroundColor:colors.card,borderTopLeftRadius:24,borderTopRightRadius:24}} testID={testID}>
    <View style={{alignSelf:"center",marginTop:5,width:36,height:4,backgroundColor:colors.muted,opacity:.6,borderRadius:2}}/>
    <View style={[s.row,{marginHorizontal:15,paddingTop:4,paddingBottom:8,marginBottom:6,borderBottomWidth:1,borderColor:colors.border}]}>
      {!!inner&&<Pressable testID="window-step-back" accessibilityLabel={inner.label} accessibilityRole="button" disabled={busy} onPress={inner.onPress}
        style={({pressed})=>[s.iconButton,{width:48,height:48,borderWidth:0,marginRight:-10,backgroundColor:"transparent",opacity:busy?.45:pressed?.6:1}]}>
        <Icon name="back" size={22} color={colors.primary}/>
      </Pressable>}
      <Text accessibilityRole="header" style={{flex:1,fontSize:18,fontWeight:"700"}}>{title}</Text>
      {tools}
      {!!onBack&&<Pressable testID={closeID} accessibilityLabel={backLabel} accessibilityRole="button" disabled={busy} onPress={close}
        style={({pressed})=>[s.iconButton,{width:48,height:48,borderRadius:24,backgroundColor:colors.soft,opacity:busy?.45:pressed?.72:1}]}>
        <Icon name="x" size={20} color={colors.primary}/>
      </Pressable>}
    </View>
    {children}
  </View>;
  return inline?frame:<Modal visible transparent onRequestClose={close}>
    <Sheet edge title={title} ownFrame closeRef={closeRef} onClose={()=>onBack?.()} closeDisabled={busy}
      holdClose={()=>{ if(!backStep)return false; backStep();return true; }}>{frame}</Sheet>
  </Modal>;
}
