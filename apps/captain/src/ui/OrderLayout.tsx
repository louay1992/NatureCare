import { OrderCue } from "./OrderFeedback";
import React from "react";
import { Pressable, View } from "react-native";
import { type Lens, type OrderLayout, orderLayout, withLayout } from "../domain/lens";
import { Icon, Text, useMotion, useTheme } from "./primitives";

const choices = [
  ["area", "بطاقات حسب المنطقة", "لكل طلب بطاقته تحت اسم المنطقة."],
  ["single", "بطاقات فقط", "قائمة واحدة حسب ترتيب الطلبات."],
  ["joined", "عرض مجمّع", "تجميع بطاقات التوصيل المتوافقة في إطار واحد."],
] as const;

function Sample({ mode }: { mode: OrderLayout }) {
  const { colors } = useTheme();
  return <View accessible={false} pointerEvents="none" style={{width:48,gap:4}}>
    {mode !== "single" && <View style={{height:4,borderRadius:2,backgroundColor:colors.primary}}/>}
    <View style={{gap:mode === "joined" ? 0 : 4,borderRadius:5,overflow:"hidden"}}>
      {[1,2].map(n=><View key={n} style={{borderRadius:mode==="joined"?0:4,backgroundColor:colors.card,borderColor:colors.border,borderWidth:1,padding:3,alignItems:"center",flexDirection:"row-reverse",gap:3}}>
        <View style={{width:6,height:6,borderRadius:3,backgroundColor:n===1?colors.accent:colors.action}}/>
        <View style={{width:n===1?24:16,height:3,borderRadius:2,backgroundColor:colors.muted}}/>
      </View>)}
    </View>
  </View>;
}

export function LayoutOptions({lens, onSelect}: {lens:Lens; onSelect:(next:Lens)=>void}) {
  const {s,colors}=useTheme();
  const motion=useMotion();
  return <View accessibilityRole="radiogroup" accessibilityLabel="شكل قائمة الطلبات" style={{gap:6}}>
    {choices.map(([mode,title,detail])=>{
      const checked=orderLayout(lens)===mode;
      return <Pressable key={mode} testID={"layout-"+mode} accessibilityRole="radio" accessibilityLabel={title}
        accessibilityHint={detail} aria-checked={checked} accessibilityState={{checked}} onPress={()=>onSelect(withLayout(lens,mode))}
        style={({pressed})=>[s.row,{minHeight:66,padding:10,gap:12,borderRadius:15,borderWidth:1,
          borderColor:checked?colors.primary:colors.border,backgroundColor:checked||pressed?colors.soft:colors.card,
          transform:[{scale:pressed && motion ? 0.985 : 1}]}]}>
        <Sample mode={mode}/>
        <View style={{flex:1,minWidth:0,gap:2}}>
          <Text style={{fontWeight:"700",color:checked?colors.primary:colors.text,fontSize:15}}>{title}</Text>
          <Text style={[s.muted,{fontSize:13}]}>{detail}</Text>
        </View>
        <View style={{width:21,height:21,borderRadius:11,borderWidth:1,borderColor:checked?colors.action:colors.field,
          backgroundColor:checked?colors.action:colors.card,alignItems:"center",justifyContent:"center"}}>
          <OrderCue active={checked}>{checked&&<Icon name="check" color="#fff" size={14}/>}</OrderCue>
        </View>
      </Pressable>;
    })}
  </View>;
}
