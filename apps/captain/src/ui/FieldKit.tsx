import React from "react";
import { Animated, Platform, Image, Pressable, View, type ImageSourcePropType, type ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Icon, Text, useMotion, useTheme } from "./primitives";

import { useAnimatedValue } from "./animation";
import { ease, landRun } from "@naturecare/ui";

const art = {
  teeth:require("../../assets/categories/teeth.webp"), sun:require("../../assets/categories/sun.webp"),
  cleanse:require("../../assets/categories/cleanse.webp"), serum:require("../../assets/categories/serum.webp"),
  cream:require("../../assets/categories/cream.webp"), set:require("../../assets/categories/set.webp"),
  hair:require("../../assets/categories/hair.webp"), makeup:require("../../assets/categories/makeup.webp"),
  body:require("../../assets/categories/body.webp"), supplements:require("../../assets/categories/supplements.webp"),
  slim:require("../../assets/categories/slim.webp"), private:require("../../assets/categories/private.webp"),
  health:require("../../assets/categories/health.webp"), leaf:require("../../assets/categories/leaf.webp"),
};
const families:[RegExp,keyof typeof art][]=[
  [/اسنان|بالاسنان|بالفم|الفم/,"teeth"],[/الشمس|واقي/,"sun"],[/تنظيف|تقشير|غسول/,"cleanse"],[/سيروم/,"serum"],
  [/مجموع|روتين|طقم/,"set"],[/الشعر|الراس/,"hair"],[/المكياج|مكياج|شفاه/,"makeup"],[/الجسم/,"body"],[/المكمل|مكملات|فيتامين/,"supplements"],
  [/الوزن|تنحيف|رشاق/,"slim"],[/الخاصه|الحميمه/,"private"],[/الصحه|العافيه/,"health"],[/كريم|الوجه|البشره|العين/,"cream"],
  // Names of products that say no category.
  [/صابون|ميسيلار|رغوي|زهر/,"cleanse"],[/شعر|شامبو/,"hair"],[/لوشن|جسم/,"body"],[/ماسكارا/,"makeup"],[/كبسول|كولاجين/,"supplements"]
];
/** The picture that stands for a kind of goods, by its name. */
export function familyPicture(name:string):ImageSourcePropType{
 const key=name.normalize("NFKD").replace(/[\u064b-\u065f\u0640]/g,"").replace(/ة/g,"ه");
 return art[families.find(([pattern])=>pattern.test(key))?.[1]??"leaf"];
}
export function FamilyArt({name}:{name:string}){
 const {colors}=useTheme();
 return <View style={{width:42,height:42,borderRadius:21,backgroundColor:colors.soft,alignItems:"center",justifyContent:"center"}}>
  <Image accessible={false} source={familyPicture(name)} resizeMode="contain" style={{width:42,height:42}}/>
 </View>;
}
export function Band({children,style,testID}:{children:React.ReactNode;style?:ViewStyle;testID?:string}){
 const {colors}=useTheme();
 return <LinearGradient testID={testID} colors={[colors.action,colors.navy]} start={{x:1,y:0}} end={{x:0,y:1}}
  style={[{borderRadius:17,paddingHorizontal:13,paddingVertical:10,overflow:"hidden"},style]}>{children}</LinearGradient>
}
export function Tool({icon,label,onPress,testID,caption,selected,disabled,plain}:{plain?:boolean;icon:string;label:string;onPress:()=>void;testID?:string;caption?:string;selected?:boolean;disabled?:boolean}){
 const {colors,s}=useTheme();
 const motion=useMotion(), amount=useAnimatedValue(0);
 React.useEffect(()=>{
   if(!motion||disabled) amount.setValue(0);
   return ()=>amount.stopAnimation();
 },[motion,disabled,amount]);
 const press=(down:boolean)=>{
   if(!motion||disabled)return;
   Animated.timing(amount,{toValue:down?1:0,duration:down?100:170,easing:ease.out,
     isInteraction:false,useNativeDriver:Platform.OS!=="web"}).start();
 };
 const turn=icon==="bell"?"-15deg":icon==="refresh"?"48deg":"0deg";
 return <Pressable onPressIn={()=>press(true)} onPressOut={()=>press(false)} testID={testID} accessibilityLabel={label} accessibilityRole="button" disabled={disabled}
   accessibilityState={{selected,disabled}} onPress={onPress}
   style={({pressed})=>[s.row,{minWidth:48,minHeight:48,gap:5,justifyContent:"center",paddingHorizontal:plain?4:caption?10:0,borderRadius:12,
    backgroundColor:pressed||selected?colors.soft:caption&&!plain?colors.card:"transparent",borderWidth:caption&&!plain?1:0,borderColor:colors.border,opacity:disabled?0.48:1}]}>
   <Animated.View style={{transform:[
      {scale:amount.interpolate({inputRange:[0,1],outputRange:[1,icon==="search"?1.14:.9]})},
      {rotate:amount.interpolate({inputRange:[0,1],outputRange:["0deg",turn]})}
   ]}}><Icon name={icon} size={19}/></Animated.View>{!!caption&&<Text style={{fontSize:13,fontWeight:"700",color:colors.primary}}>{caption}</Text>}
 </Pressable>;
}
export function SaleIntro({pieces,start,sales,profits}:{pieces:number;start:()=>void;sales:()=>void;profits?:()=>void}){
 const {s,colors}=useTheme();
 return <View style={{backgroundColor:colors.card,borderColor:colors.border,borderRadius:20,overflow:"hidden",borderWidth:1}}>
   <Band style={{...s.row,borderRadius:0,minHeight:106,paddingHorizontal:16,gap:0}}>
     <View style={{flex:1,minWidth:0,gap:2}}>
      <Text style={{fontWeight:"700",fontSize:20,color:"#fff"}}>{pieces?"تابع البيع":"بيع خاص"}</Text>
      <Text style={{fontSize:13,color:colors.headerText,marginBottom:5}}>{pieces?pieces+" في سلّتك":"اختر من مخزونك المتاح"}</Text>
      <Pressable accessibilityRole="button" testID="hub-sale" onPress={start} style={({pressed})=>[s.row,{alignSelf:"flex-end",minHeight:48,
        paddingHorizontal:16,gap:10,borderRadius:14,opacity:pressed?0.82:1,backgroundColor:colors.accent}]}>
        <Text style={{fontSize:15,fontWeight:"700",color:colors.onAccent}}>{pieces?"متابعة السلة":"ابدأ البيع"}</Text>
        <Icon name={pieces?"chev":"plus"} color={colors.onAccent} size={18}/>
      </Pressable>
     </View>
     <View pointerEvents="none" style={{width:"36%",height:92,alignItems:"center",justifyContent:"center"}}>
       {[0,55,110].map(deg=><View key={deg} style={{position:"absolute",width:98,height:165,borderWidth:1,borderColor:"#ffffff1a",borderRadius:80,top:-51,transform:[{rotate:deg+"deg"}]}}/>)}
       <View style={{backgroundColor:"#ffffff33",width:"91%",height:13,borderRadius:20,position:"absolute",bottom:0}}/>
       <Image accessible={false} source={art.set} style={{width:106,height:98}} resizeMode="contain"/>
     </View>
   </Band>
   <View style={s.row}>
     <Pressable accessibilityRole="button" testID="hub-sales" onPress={sales} style={[s.row,{flex:1,minHeight:53,justifyContent:"center"}]}>
       <Icon name="bag" size={18}/><Text style={{color:colors.primary,fontWeight:"700",fontSize:14}}>مبيعاتي</Text><Icon name="leftArrow" size={14}/>
     </Pressable>
     {!!profits&&<><View style={{height:24,width:1,backgroundColor:colors.hair}}/>
      <Pressable accessibilityRole="button" testID="hub-profit" onPress={profits} style={[s.row,{flex:1,minHeight:53,justifyContent:"center"}]}>
        <Icon name="chart" size={18}/><Text style={{color:colors.primary,fontWeight:"700",fontSize:14}}>أرباحي الخاصة</Text><Icon name="leftArrow" size={14}/>
      </Pressable></>}
   </View>
 </View>
}

export function LineTab({label,active,select,count,accessibleName,fit=false}:{
  label:string;active:boolean;select:()=>void;count?:number;accessibleName?:string;fit?:boolean;
}){
 const {s,colors}=useTheme();
 const motion=useMotion(), line=useAnimatedValue(active?1:0);
 React.useEffect(()=>{
    if(!motion||!active){line.setValue(active?1:0);return;}
    line.setValue(0);
    return landRun(Animated.timing(line,{toValue:1,duration:200,easing:ease.out,isInteraction:false,
      useNativeDriver:Platform.OS!=="web"}),()=>line.setValue(1),200);
 },[line,motion,active]);
 return <Pressable accessibilityRole="button" accessibilityLabel={accessibleName||label} accessibilityState={{selected:active}} accessibilityValue={count===undefined?undefined:{text:String(count)}} onPress={select}
   style={[s.row,{minHeight:48,gap:5,justifyContent:"center",borderBottomColor:"transparent",borderBottomWidth:3},fit?{flex:label==="قيد التوصيل"?1.38:label==="جديد"?.84:1.08}:{paddingHorizontal:7}]}>
   {active&&<Animated.View pointerEvents="none" style={{position:"absolute",bottom:-3,height:3,left:0,right:0,borderRadius:2,
      backgroundColor:colors.primary,opacity:line.interpolate({inputRange:[0,1],outputRange:[.65,1]}),
      transform:[{scaleX:line.interpolate({inputRange:[0,1],outputRange:[.48,1]})}]}}/>}
   <Text style={{fontWeight:"700",fontSize:13.5,color:active?colors.primary:colors.muted,flexShrink:1}}>{label}</Text>
   {count!=null&&<Text style={{fontSize:12,fontWeight:"700",backgroundColor:active?colors.action:colors.soft,color:active?"#fff":colors.primary,borderRadius:8,paddingHorizontal:5}}>{count}</Text>}
 </Pressable>
}
