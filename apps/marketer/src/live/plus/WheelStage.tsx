import React, { useId, type ReactNode } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import Animated, { FadeOutUp, FadeIn } from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Circle, Defs, Ellipse, G, Path, RadialGradient, Stop } from "react-native-svg";
import { Check, Crown, Flower2, Gift, MoonStar, RotateCw, Snowflake, Sparkles, Ticket } from "lucide-react-native";
import { PumpCounter } from "@naturecare/ui";
import { themedStyles, usePalette, useThemeName } from "../../design/Theme";
import { schemes } from "../../design/palettes";
import { ActionPressable } from "../../design/ActionPressable";
import { Txt } from "../../design/kit";
import { formatMoney, formatQty } from "../../design/format";
import { useReducedMotionSetting } from "../../design/motion";
import { font } from "../../design/tokens";
import { programmeDate } from "../storefront/pointsHistory";
import { maskMoney } from "../storefront/club";
import { Progress } from "./Progress";
import type { Season, WheelState } from "./rewardWheel";
import { WheelPrizeArt } from "./WheelPrizeArt";
import { turnShares, wheelJourney } from "./wheelJourney";

const night = "#092237", emerald = "#063C32";
const seasons = {
  classic: { sky: emerald, halo: "#22CB98", icon: Flower2, tag: "موسم المكافآت" },
  ramadan: { sky: "#241744", halo: "#9B65EC", icon: MoonStar, tag: "ليالي رمضان" },
  eid: { sky: "#511737", halo: "#EE6290", icon: Sparkles, tag: "فرحة العيد" },
  winter: { sky: night, halo: "#4DBDE6", icon: Snowflake, tag: "موسم الشتاء" },
};
export function useWheelTheme(season: Season = "classic") {
  const palette = usePalette();
  const kit = seasons[season] ?? seasons.classic;
  return useThemeName() === "nature" ? kit : { ...kit, sky: palette.heroFrom, halo: palette.heroTo };
}

// The ornaments intentionally leave the crop centre clear for the moving dial and its pointer.
export function WheelStage({ season = "classic", title, children }: {season?: Season; title: string; children: ReactNode}) {
  const { halo, icon: Emblem, tag } = useWheelTheme(season);
  const { s, gold, pearl } = useWheelColors();
  const glow = useId().replace(/[^a-z0-9]/gi, "") + "light";
  return <View style={s.stage}>
    <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 380 438" style={StyleSheet.absoluteFill} pointerEvents="none" aria-hidden>
      <Defs><RadialGradient id={glow}>
        <Stop offset="0" stopColor={halo} stopOpacity={0.7}/><Stop offset=".74" stopColor={halo} stopOpacity={0.34}/>
        <Stop offset="1" stopColor={halo} stopOpacity={0}/>
      </RadialGradient></Defs>
      <Ellipse cx={190} cy={240} rx={248} ry={221} fill={`url(#${glow})`} />
      {Array.from({length:24},(_,i)=><Path key={i} d="M190 240 L174 45 L206 45Z" fill={pearl} opacity={0.036} transform={`rotate(${15*i} 190 240)`} />)}
      {Array.from({length:36},(_,i)=>{
        const x = i%2 ? 378 - (i*27)%69 : (i*23)%68, y=12+i*31%410;
        return i%3 ? <Circle key={i} cx={x} cy={y} r={i%4===1?1.7:1} fill={gold} opacity={0.6} /> :
         <Path key={i} transform={`translate(${x} ${y}) scale(${0.4+i%5/6})`} d="M0 -7 Q1 -1 6 0 Q1 1 0 7 Q-1 1 -6 0 Q-1 -1 0 -7Z" fill={gold} />;
      })}
      {[0,1].map(i=><G key={i} transform={i?"translate(380 0) scale(-1 1)":undefined}>
        {season==="ramadan"? <G stroke={gold} strokeWidth={1.5} fill="none">
          <Path d="M35 0V42M23 54L35 40L47 54ZM25 54H45L42 82H28ZM27 82H43L35 91Z" />
          <Ellipse cx={35} cy={69} rx={4} ry={10} fill={gold}/></G> :
        season==="winter"?<Path d="M35 16V66M13 29L57 53M13 53L57 29M27 21L35 29L43 21M27 61L35 53L43 61" fill="none" stroke={pearl} strokeWidth={2} opacity={0.55}/>:
        season==="eid"?<G stroke={gold} strokeWidth={2} strokeLinecap="round">{Array.from({length:12},(_,n)=><Path key={n} transform={`rotate(${30*n} 36 40)`} d={n%2?"M36 27V17":"M36 32V22"}/>)}</G>:
        null}
      </G>)}
    </Svg>
    <View style={[s.row, {alignSelf:"center"}]}><Emblem color={gold} size={16}/><Txt kind="caption" style={s.gold}>{tag}</Txt><Emblem color={gold} size={16}/></View>
    <Txt kind="title" style={[s.center,s.white,{paddingHorizontal:52}]}>{title}</Txt>
    <View style={{marginTop:4,paddingHorizontal:10}}>{children}</View>
  </View>;
}

export function WheelAction({ title, loading, disabled, count, animating, onPress, choosing, gift }: {
  title: string; loading: boolean; disabled: boolean; count:number; animating:boolean; onPress:()=>void; choosing?: boolean; gift?:boolean;
}) {
  const { s, gold, pearl, natural, onGold } = useWheelColors();
  const reduced = useReducedMotionSetting();
  const Icon = animating ? Sparkles : choosing || gift ? Gift : RotateCw;
  return <ActionPressable testID="reward-wheel-spin" accessibilityRole="button" accessibilityLabel={title}
    accessibilityState={{busy:loading,disabled}} disabled={disabled} onPress={onPress}
    style={({pressed})=>({ borderRadius:30, backgroundColor:disabled?"#FFFFFF18":natural?"#AD691F":gold+"88",
      paddingBottom:pressed?1:4,marginTop:pressed?3:0,transform:[{scale:pressed&&!reduced?0.985:1}] })}>
    <LinearGradient colors={disabled?["#FFFFFF19","#FFFFFF0F"]:natural?["#FFF3AD","#FFD16D","#F8AD3C"]:[pearl,gold]} style={s.action}>
      {loading ? <ActivityIndicator color={pearl} /> : <Icon color={disabled?pearl:onGold} size={22} strokeWidth={2.6} />}
      <Txt kind="heading" style={{color:disabled?pearl:onGold,textAlign:"center",flexShrink:1}}>{title}</Txt>
      {!choosing && <View style={s.count}>
        <PumpCounter value={count} currency={false} still={reduced} color={pearl} size={19} accessibilityLabel={`الدورات المتاحة ${formatQty(count)}`}/>
        {animating && !reduced && <Animated.View entering={FadeIn.duration(120)} exiting={FadeOutUp.duration(180)}>
          <Txt style={s.gold} aria-hidden>−١</Txt>
        </Animated.View>}
      </View>}
    </LinearGradient>
  </ActionPressable>;
}

const units = { orders:"طلبات مسلّمة", sales:"مبيعات مسلّمة", product:"قطع مبيعة", goal:"تحقيق الهدف" };
export function WheelRules({wheel:w}:{wheel:WheelState}){
  const { s } = useWheelColors();
  return <View testID="wheel-eligibility" style={s.panel}>
    <Txt kind="heading" style={s.gold}>أي طلب يُحتسب؟</Txt>
    {!!w.eligible_from&&<Txt style={[s.gold,s.bold]}>فقط الطلبات المُنشأة من {programmeDate(w.eligible_from)} بتوقيت دمشق</Txt>}
    <Txt style={s.white}>لا تُحتسب الطلبات الأقدم حتى لو سُلّمت بعد التفعيل. يلزم التسليم خلال الحملة وتسوية الطلب.</Txt>
    {w.condition==="orders"&&!!w.threshold&&<Txt style={s.white}>عدد الطلبات المؤهلة لكل دورة · {formatQty(w.threshold)}</Txt>}
  </View>;
}

export function WheelProgress({ wheel:w, hidden }: {wheel:WheelState;hidden:boolean}) {
  const { s, pearl, gold, glass, onGold, soft, natural } = useWheelColors();
  const j=wheelJourney(w);
  const reduced=useReducedMotionSetting();
  const format=(n:number)=> w.condition==="sales" ? hidden ? "•••" : formatMoney(n) : formatQty(n);
  const finished=j.earned===j.max;
  const special=w.bloom?.special_role==="choice"?"اختاري هديتكِ":"الجائزة الكبرى";
  const label=w.condition==="orders" ? (j.total===1?"طلب مسلّم":j.total===2?"طلبان مسلّمان":"طلبات مسلّمة") : w.condition ? units[w.condition] : "إنجاز شرط التدوير";
  const date=w.expires_at || w.ends_at;
  const secured=!!j.guarantee&&j.used<j.guarantee&&w.guarantee_reserved;
  const next=secured ? (w.bloom?.special_role==="choice"?"هدية":"الجائزة الكبرى")+" مضمونة بالدورة "+j.guarantee : w.bloom ? `أنجزتِ ${formatQty(j.earned)} من ${formatQty(j.max)}` : "إنجاز شرط التدوير";
  return <View style={s.panel} testID="wheel-journey">
    <View style={[s.row,{flexWrap:"wrap"}]}>
      <Ticket color={gold} size={22}/>
      <Txt kind={secured?"small":"body"} style={[s.white,s.flex,s.bold]}>{next}</Txt>
      <Txt kind="small" style={s.gold}>{w.condition==="orders" && (j.total===1||j.total===2)?"":format(j.total)} {label}</Txt>
    </View>
    {!!w.target_label && <Txt kind="small" style={s.soft}>{maskMoney(w.target_label,hidden)}</Txt>}
    {!!w.bloom && j.max>1 && <View style={s.track} accessibilityLabel={`تكرار الإنجاز ${j.earned} من ${j.max}`}>
      {Array.from({length:j.max},(_,i)=>{
        const used=i<j.used;
        const rates=w.bloom?.turn_odds?.[i];
        const specialTurn=(rates?turnShares(rates).guaranteed:i+1===j.guarantee)&&(!w.sold_out||w.guarantee_reserved);
        const current=i===j.used&&w.spins>0;
        const color=used?(natural?"#A2F3D6":soft):current||specialTurn?gold:glass;
        return <React.Fragment key={i}>
          {i>0&&j.max<=5&&<View style={{flex:1,height:3,backgroundColor:i<=j.used?gold:"#FFFFFF30"}}/>}
          <View style={[s.bud,{backgroundColor:color,borderColor:current?pearl:"#FFFFFF50",borderWidth:current?2:1}]}>
            {used?<Check size={18} color={onGold}/>:specialTurn?<WheelPrizeArt prize={{kind:"gift_min",role:"choice"}} size={25}/>:
              <Txt kind="small" style={{color:current?onGold:pearl,fontFamily:font.bold}}>{i+1}</Txt>}
          </View>
        </React.Fragment>;
      })}
    </View>}
    <Progress value={j.fraction} label="إنجاز شرط التدوير" fill={gold} track="#FFFFFF2B" height={7}/>
    <View style={s.row}>
      <Txt kind="small" style={[s.soft,s.flex]}>{w.sold_out && !w.spins?"اكتمل حجز الفرص":j.held?"دورة معلّقة بعد تغيّر الإنجاز":finished?"اكتمل شرط التدوير":`باقي ${format(j.missing)} من ${format(j.step)}${w.bloom ? " لفتح الدورة "+j.target : ""}`}</Txt>
      <View style={[s.row,{gap:2}]}><PumpCounter value={Math.round(j.fraction*100)} currency={false} size={17} color={gold} still={reduced} accessibilityLabel={`إنجاز ${Math.round(j.fraction*100)} بالمئة`}/><Txt style={s.gold}>٪</Txt></View>
    </View>
    {!!j.guarantee && (!w.sold_out || w.guarantee_reserved || j.used>=j.guarantee) && <View style={s.row}><Crown color={gold} size={21}/>
      <Txt style={[s.gold,s.flex]} kind="small">{j.used>=j.guarantee ? `حصلتِ على ضمان الدورة ${j.guarantee}` :
        `${special} · مضمونة في الدورة ${j.guarantee}${w.guarantee_reserved?"":" بعد الحجز"}${w.bloom?.early_percent && j.used<j.guarantee-1 ? `، وفرصتها المبكرة حتى ${w.bloom.early_percent}٪ من الدورة ${w.bloom.early_from} حسب المتاح` : ""}`}</Txt></View>}
    {w.bloom && <View style={[s.row,{justifyContent:"space-around",borderTopWidth:1,borderColor:"#FFFFFF21",paddingTop:6}]}>
      {[["المكتسبة",w.granted],["المستخدمة",w.used],["المتاحة",w.spins]].map(([k,n])=>
        <View key={k} style={{alignItems:"center"}}><PumpCounter value={Number(n??0)} color={pearl} currency={false} size={18} still={reduced} accessibilityLabel={`${k} ${n??0}`}/><Txt kind="caption" style={s.soft}>{k}</Txt></View>)}
    </View>}
    {!!date && <Txt kind="caption" style={[s.soft,s.center]}>{`التدوير حتى ${programmeDate(date)} بتوقيت دمشق`}</Txt>}
    {w.bloom && w.ends_at && <Txt kind="caption" style={[s.soft,s.center]}>{`الإنجاز حتى ${programmeDate(w.ends_at)} · الحجز بأسبقية فتح القرص`}</Txt>}
  </View>;
}

// Preserve the seasonal skies in the original appearance. Custom palettes keep
// the season's artwork and use their own hero band, controls and readable ink.
export const useWheelColors = themedStyles((c) => {
  const natural = c === schemes.nature.palette;
  const pearl = natural ? "#FFF9EA" : c.onHero;
  const gold = natural ? "#FFDC87" : c.heroAccent;
  const onGold = natural ? night : c.heroFrom;
  const soft = natural ? "#FFFFFFCC" : c.heroMuted;
  const glass = natural ? "#FFFFFF11" : c.onHero + "0D";
  const s=StyleSheet.create({
    white:{color:pearl},gold:{color:gold},soft:{color:soft},bold:{fontFamily:font.bold},flex:{flex:1},center:{textAlign:"center"},
    panel:{padding:14,backgroundColor:glass,borderRadius:22,borderWidth:1,borderColor:"#FFFFFF28",gap:8},
    stage:{ marginHorizontal:-16, paddingBottom:4, paddingTop:2 },
    row:{flexDirection:"row-reverse",alignItems:"center",gap:8},
    track:{flexDirection:"row-reverse",gap:4,flexWrap:"wrap",justifyContent:"center",alignItems:"center"},
    bud:{flexDirection:"row-reverse",minWidth:36,minHeight:36,paddingHorizontal:3,borderWidth:1,borderRadius:22,alignItems:"center",justifyContent:"center"},
    action:{minHeight:55,paddingVertical:8,paddingHorizontal:16,flexDirection:"row-reverse",alignItems:"center",justifyContent:"center",gap:10,borderRadius:30,borderWidth:1,borderColor:"#FFFFFF66"},
    count:{flexDirection:"row-reverse",alignItems:"center",justifyContent:"center",gap:5,borderRadius:24,backgroundColor:natural?emerald:c.heroFrom,minWidth:34,minHeight:34,paddingHorizontal:7},
  });
  return { s, gold, pearl, onGold, soft, glass, natural };
});
