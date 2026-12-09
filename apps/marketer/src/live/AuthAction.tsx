import React, { useEffect } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { ArrowLeft, UserPlus } from "lucide-react-native";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { FadeIn, ReduceMotion, cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withSequence } from "react-native-reanimated";
import { Txt } from "../design/kit";
import { usePalette } from "../design/Theme";
import { timing, useReducedMotionSetting } from "../design/motion";
import { font, space } from "../design/tokens";

/** The card's main action. `label`/`busyLabel` name another step (the code step's «متابعة»); the default is sign-in or sign-up. */
export function AuthAction({ loading, onPress, register=false, label, busyLabel, testID }: {loading:boolean;onPress:()=>void;register?:boolean;label?:string;busyLabel?:string;testID?:string}) {
  const color=usePalette(), reduced=useReducedMotionSetting();
  const press=useSharedValue(0), shine=useSharedValue(-1);
  useEffect(()=>{
    if(loading && !reduced) shine.set(withRepeat(withSequence(ReduceMotion.System,timing(1,1000),timing(-1,0)),-1));
    else {cancelAnimation(shine);shine.set(-1);}
    return ()=>cancelAnimation(shine);
  },[loading,reduced,shine]);
  const scale=useAnimatedStyle(()=>({transform:[{scale:1-press.get()*0.02}]}));
  const sheen=useAnimatedStyle(()=>({transform:[{translateX:shine.get()*300}],opacity:loading?0.12:0}));
  const Icon=register?UserPlus:ArrowLeft;
  const idle=label??(register?"إنشاء الحساب":"تسجيل الدخول"), busy=busyLabel??(register?"جارٍ إنشاء حسابك…":"جارٍ التحقق من حسابك…");
  return <Animated.View style={scale}>
    <Pressable accessibilityRole="button" accessibilityLabel={idle} testID={testID} accessibilityState={{busy:loading,disabled:loading}} disabled={loading}
      onPressIn={()=>press.set(timing(1,90))} onPressOut={()=>press.set(timing(0,150))} onPress={onPress} style={{minHeight:58,borderRadius:20,overflow:"hidden"}}>
      <LinearGradient colors={[color.brandDeep,color.brand]} start={{x:1,y:0}} end={{x:0,y:1}} style={StyleSheet.absoluteFill}/>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill,{backgroundColor:color.onBrand,width:85},sheen]}/>
      <Animated.View key={loading?"busy":"ready"} entering={FadeIn.duration(160).reduceMotion(ReduceMotion.System)} style={{minHeight:58,paddingVertical:space.sm,paddingHorizontal:space.lg,flexDirection:"row-reverse",alignItems:"center",gap:space.md}}>
        <Txt kind="body" style={{flex:1,textAlign:"center",color:color.onBrand,fontFamily:font.bold}}>{loading?busy:idle}</Txt>
        <View style={{width:30,height:30,borderRadius:12,backgroundColor:"rgba(255,255,255,0.12)",alignItems:"center",justifyContent:"center"}}>
          {loading?<ActivityIndicator color={color.onBrand} size="small"/>:<Icon color={color.onBrand} size={19}/>}
        </View>
      </Animated.View>
    </Pressable>
  </Animated.View>;
}
