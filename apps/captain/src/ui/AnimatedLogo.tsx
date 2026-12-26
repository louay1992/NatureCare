// The captain logo, animated from the shared NatureCare emblem, then handed over to the delivery-bike logo (or the
// console's). It assembles once by default; `mode="wait"` keeps a calm loop (the bike breathes) while the app checks the
// session or loads; `intro={false}` starts with the bike in place, for the screen right after the native splash; `once`
// plays the assembly once per session for a place. `variant` (save | fetch | done) picks one of the short shipping
// states drawn from the same emblem (no image hand-over). Static with reduced motion (the kit follows both the app and
// the system setting).
import React, { useEffect, useState } from "react";
import { Animated, AppState, Easing, Platform, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAnimatedValue } from "./animation";
import { Text, useMotion, useTheme } from "./primitives";
import { AnimatedLogo as KitLogo, landRun, SkeletonBlock, SkeletonRegion } from "@naturecare/ui";
import { useBrandSource } from "../services/branding";

export function AnimatedLogo({ size = 112, testID, active = true, mode = "intro", variant, label, onDone, intro, once }: {
  size?: number; testID?: string; active?: boolean; mode?: "intro" | "wait";
  variant?: "save" | "fetch" | "done"; label?: string; onDone?: () => void; intro?: boolean; once?: string;
}) {
  const image = useBrandSource();
  const motion = useMotion();
  const [awake,setAwake] = useState(AppState.currentState!=="background");
  useEffect(()=>{
    const sub = AppState.addEventListener("change",state=>setAwake(state==="active"));
    return ()=>sub.remove();
  },[]);
  const running = active && (variant==="done" || awake) && motion;
  const logo = <KitLogo size={size} mode={mode} active={running} testID={testID} label={label ?? "شعار كابتن التوصيل"} image={variant ? undefined : image}
    variant={variant} onDone={onDone} intro={intro} once={once} />;
  if (mode!=="wait" || variant || !motion || !running || size<44) return logo;
  return <View style={{width:size,height:size}}>
    {logo}
    <DeliveryTrail size={size}/>
  </View>;
}

// A short gold route travels from right to left beneath the bike. Keep the native splash mark
// exactly in place, never delay the next screen and never flash a loader for a fast session check.
function DeliveryTrail({ size }: { size: number }) {
  const x = useAnimatedValue(0);
  useEffect(()=>{
    const trace = Animated.loop(Animated.timing(x,{toValue:1,duration:1700,easing:Easing.inOut(Easing.cubic),
      useNativeDriver:Platform.OS!=="web",isInteraction:false}));
    const start = setTimeout(()=>trace.start(),400);
    return ()=>{ clearTimeout(start); trace.stop(); };
  },[x]);
  const {colors}=useTheme();
  return <View pointerEvents="none" style={{position:"absolute",bottom:-7,left:0,width:size,height:5}}>
    <View style={{position:"absolute",top:1,height:1,left:"10%",right:"10%",backgroundColor:colors.accent,opacity:.32}}/>
    {[.08,.88].map(pos=><View key={pos} style={{position:"absolute",top:-1,left:size*pos,width:5,height:5,borderRadius:3,borderWidth:1,borderColor:colors.accent}}/>)}

    {[0,1,2].map(i=><Animated.View key={i} style={{position:"absolute",height:3,width:i?4:9,borderRadius:2,backgroundColor:colors.accent,
      opacity:x.interpolate({inputRange:[0,.16,.78,1],outputRange:[0,1-i*.23,1-i*.23,0]}),
      transform:[{translateX:x.interpolate({inputRange:[0,1],outputRange:[size*.73+i*6,size*.08+i*6]})}]}}/>)}
  </View>;
}

// This is mounted only while preparing the round, never as a fixed-duration gate.
// The shared 24-piece emblem hands off to the captain's current company artwork.
export function CaptainBoot({label="نحضّر جولتك…",identity="prepare-round"}:{label?:string;identity?:string}) {
  const {colors,s}=useTheme();
  const {height,width}=useWindowDimensions();
  const insets=useSafeAreaInsets();
  const native=Platform.OS!=="web";
  const motion=useMotion();
  const safeHeight=height-insets.top-insets.bottom;
  const compact=safeHeight<490;
  const position=useAnimatedValue(native && motion ? 0 : 1);
  // Start at the native splash's window centre. Make room for the label and
  // delayed skeletons without making an authenticated session wait for motion.
  useEffect(()=>{
    if (!native || !motion) {position.setValue(1);return;}
    return landRun(Animated.timing(position,{toValue:1,duration:360,easing:Easing.out(Easing.cubic),
      useNativeDriver:true,isInteraction:false}),()=>position.setValue(1),360);
  },[native,motion,position]);
  const [delayed,setDelayed]=useState(false);
  useEffect(()=>{
    const timer=setTimeout(()=>setDelayed(true),400);
    return ()=>clearTimeout(timer);
  },[]);
  const count=safeHeight>680?2:1;
  const shift = compact ? -38 : count===2 ? -160 : -105;
  const dx = (insets.right - insets.left) / 2;
  const dy = (insets.bottom - insets.top) / 2;
  return <View testID="captain-boot" style={{flex:1,alignItems:"center",justifyContent:"center",backgroundColor:colors.navy}}>
    <Animated.View style={[{alignItems:"center",gap:12},native&&{
      position:"absolute",top:"50%",marginTop:compact?-46:-71,
      transform:[{translateX:dx},{translateY:position.interpolate({inputRange:[0,1],outputRange:[dy,shift]})}]
    }]}>
    <View style={{alignItems:"center",justifyContent:"center",height:compact?(native?92:78):142}}>
      {native ? <AnimatedLogo size={92} mode="wait" intro={false} testID="animated-logo" />
        : <AnimatedLogo size={compact?60:108} mode="wait" once={identity} label="كابتن NatureCare" />}
    </View>
    <Text style={{fontWeight:"700",fontSize:compact?18:23,color:"#fff",textAlign:"center"}}>كابتن التوصيل</Text>
    <Text testID="session-checking" accessibilityLiveRegion="polite" style={{color:colors.headerText,textAlign:"center"}}>{label}</Text>
    {!compact&&<View style={{width:Math.max(180,Math.min(width-42,392)),height:count*108,marginTop:8}}>
      {delayed&&<SkeletonRegion testID="captain-boot-cards" label="تحميل محطّات الجولة" announce={false} style={{gap:10}}>
        {Array.from({length:count},(_,i)=><View key={i} style={{padding:14,backgroundColor:"#ffffff0d",borderWidth:1,borderColor:"#ffffff26",borderRadius:18,gap:11}}>
          <View style={[s.row,{justifyContent:"space-between"}]}>
            <SkeletonBlock height={14} width={i?"52%":"45%"} style={{backgroundColor:"#ffffff25"}}/>
            <SkeletonBlock height={14} width="25%" style={{backgroundColor:"#ffffff25"}}/>
          </View>
          <View style={{alignItems:"flex-end"}}>
            <SkeletonBlock height={9} width={i?"66%":"58%"} style={{backgroundColor:"#ffffff1a"}}/>
          </View>
          <View style={s.row}>
            <SkeletonBlock height={23} radius={8} width="55%" style={{backgroundColor:"#ffffff25"}}/>
            <View style={{flex:1}}/>
            {[1,2,3].map(n=><SkeletonBlock key={n} height={20} width={20} radius={10} style={{backgroundColor:"#ffffff20"}}/>)}
          </View>
        </View>)}
      </SkeletonRegion>}
    </View>}
    </Animated.View>
  </View>;
}
