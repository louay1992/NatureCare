import React, { useEffect, useId } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Circle, Defs, G, LinearGradient, Path, RadialGradient, Stop } from "react-native-svg";
import Animated, { cancelAnimation, Easing, interpolate, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";
import { FLOWER_BACKING, FLOWER_PIECE_CENTRES, FLOWER_PIECES } from "@naturecare/ui";

// Keep the original 24 contours. Each enamel highlight crosses its own petal.
const greens = [
  ["#07514F","#158968","#5BC47F","#B7F0A9","#66C479","#198854","#00604B"],
  ["#004E47","#009364","#33BD7A","#8DEAAB","#33BA81","#008C65","#005042"],
  ["#00382D","#007555","#21AD77","#65DE94","#00A271","#007453","#00382D"],
];
const leaves = FLOWER_PIECES.map((path,i)=>{
  const [x,y]=FLOWER_PIECE_CENTRES[i];
  const r=Math.hypot(x-500,y-500);
  const ring=r>310?0:r>165?1:2;
  const inset=[.985,.969,.963][ring];
  const dx=(y-500)*.47/r, dy=(500-x)*.47/r;
  const sign=dx+dy*.5>0?-1:1;
  return {path, ring, u:50+100*dx*sign,v:50+100*dy*sign,
    transform:`translate(${x} ${y}) scale(${inset}) translate(${-x} ${-y})`};
});
const stops=(colors:string[])=>colors.map((color,i)=><Stop key={i} offset={i/(colors.length-1)} stopColor={color}/>);
const Seal=React.memo(function Seal(){
  const id="seal"+useId().replace(/[^a-z0-9]/gi,"");
  const fill=(name:string)=>"url(#"+id+name+")";
  return <Svg width="100%" height="100%" viewBox="0 0 1000 1000" accessible={false}>
    <Defs>
      <LinearGradient id={id+"edge"} x2="90%" y2="50%">{stops(["#481708","#D88F28","#FFF6BB","#D08926","#713A0F","#FFC44B","#FFF6C4","#D99532","#742606"])}</LinearGradient>
      <LinearGradient id={id+"bevel"} x1="15%" y1="0%" x2="85%" y2="100%">{stops(["#FFF4BA","#F7CC60","#FFFFF0","#FFCE60","#C17B1C","#81410C","#FFD26A","#FFF3AE","#E79626"])}</LinearGradient>
      <LinearGradient id={id+"wall"} x2="0%" y2="100%">{stops(["#E49724","#753C0D","#F9E394","#B96A23","#FFE892"])}</LinearGradient>
      <RadialGradient id={id+"well"} cx="42%" cy="34%" r="72%">{stops(["#FFFFFF","#FFFDF0","#FFEABD","#F1BD68"])}</RadialGradient>
      {leaves.map(({u,v,ring},i)=><LinearGradient key={i} id={id+"leaf"+i}
        x1={u+"%"} y1={v+"%"} x2={100-u+"%"} y2={100-v+"%"}>{stops(greens[ring])}</LinearGradient>)}
    </Defs>
    <Circle cx={500} cy={514} r={483} fill={fill("edge")} stroke="#46200E" strokeWidth={6}/>
    <Circle cx={500} cy={492} r={484} fill={fill("bevel")} stroke="#FFF5BA" strokeWidth={6}/>
    <Circle cx={500} cy={492} r={451} fill={fill("edge")} stroke="#784510" strokeWidth={3}/>
    <Circle cx={500} cy={492} r={432} fill={fill("wall")} stroke="#FFF9C2" strokeWidth={4}/>
    <Circle cx={500} cy={492} r={412} fill={fill("well")} stroke={fill("bevel")} strokeWidth={10}/>
    <Path d="M97 255A464 464 0 0 1 550 30 M837 817A465 465 0 0 1 690 915" stroke="#FFFEE8" fill="none" strokeWidth={9}/>
    <G transform="translate(125 117) scale(.75)">
      <Path d={FLOWER_BACKING} fill="#FFFDF3"/>
      {leaves.map(({path,transform},i)=><Path key={i} d={path} transform={transform}
        fill={fill("leaf"+i)} stroke="#00523B" strokeOpacity={.56} strokeWidth={3}/>)}
    </G>
    <Path d="M245 60Q248 138 322 145Q248 148 245 224Q242 148 165 145Q242 138 245 60" fill="#FFFFEF"/>
  </Svg>;
});

export function WheelMedallion({draw,size,gleam}:{draw?:string;size:number;gleam:SharedValue<number>}) {
  const start=useSharedValue(0);
  useEffect(()=>{
    start.set(0);
    if(draw)start.set(withTiming(1,{duration:810,easing:Easing.linear,reduceMotion:ReduceMotion.System}));
    return ()=>cancelAnimation(start);
  },[draw,start]);
  const press=useAnimatedStyle(()=>({transform:[{scale:interpolate(start.get(),[0,.12,.36,.5,1],[1,.935,1.01,1,1])+gleam.get()*.042}]}));
  const glint=useAnimatedStyle(()=>({
    opacity:interpolate(start.get(),[0,.12,.48,.9,1],[0,0,.48,0,0]),
    transform:[{translateX:(start.get()*1.6-.8)*size},{rotate:"22deg"}],
  }));
  return <Animated.View testID="wheel-medallion" style={[StyleSheet.absoluteFill,press]}>
    <Seal/>
    <View style={{...StyleSheet.absoluteFill,overflow:"hidden",borderRadius:size/2,alignItems:"center",justifyContent:"center"}}>
      <Animated.View style={[{width:size*.14,height:size*1.5,backgroundColor:"#FFFFEF",borderRadius:size*.08},glint]}/>
    </View>
  </Animated.View>;
}
