import React, { useEffect, useState } from "react";
import { SkeletonBlock, SkeletonRegion } from "@naturecare/ui";
import { StyleSheet, View } from "react-native";
import { Crown, Gift, LockKeyhole, RefreshCw, Trophy } from "lucide-react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Txt } from "../../design/kit";
import { ActionPressable } from "../../design/ActionPressable";
import { formatQty } from "../../design/format";
import { maskMoney } from "../storefront/club";
import { useWheelColors } from "./WheelStage";
import { WheelPodium } from "./WheelPodium";
import { leaderboard, raceHint, type WheelBoard, type Winner } from "./wheelLeaders";
import { Progress } from "./Progress";

export function Visibility({visible,saving,change,failed,disabled}:{
  visible:boolean; saving:boolean; change:()=>void; failed:boolean; disabled:boolean;
}) {
  const { s, gold, pearl, onGold } = useWheelColors();
  const label="إرفاق اسمي الأول في سجل الفائزات";
  return <View style={{gap:4}}>
    <ActionPressable accessibilityRole="switch" aria-checked={visible} accessibilityLabel={label} testID="wheel-visibility"
      disabled={disabled||saving} accessibilityState={{checked:visible,disabled:disabled||saving,busy:saving}}
      onPress={change} style={({pressed})=>[s.row,styles.pref,{backgroundColor:pressed?"#FFFFFF21":"#00000024"}]}>
      <LockKeyhole size={18} color={gold}/>
      <View style={s.flex}>
        <Txt kind="small" style={[s.white,s.bold]}>{label}</Txt>
        <Txt kind="caption" style={s.soft} accessibilityLiveRegion="polite">{saving?"جارٍ الحفظ…":visible?"يظهر الاسم الأول فقط في كل الحملات":"الخصوصية مفعّلة · يظهر ترتيبكِ دون اسم"}</Txt>
      </View>
      <View style={[styles.track,{backgroundColor:visible?gold:pearl+"88",alignItems:visible?"flex-end":"flex-start"}]}>
        <View style={[styles.knob,{backgroundColor:onGold}]}/>
      </View>
    </ActionPressable>
    {failed && <Txt accessibilityRole="alert" style={s.gold}>تعذّر تأكيد الخصوصية. أعيدي المحاولة قبل التدوير.</Txt>}
  </View>;
}

function Entry({person:p,hidden}:{person:Winner;hidden:boolean}){
  const { s, gold, pearl, onGold } = useWheelColors();
  const ink=p.mine?gold:pearl;
  return <View testID={p.mine?"wheel-my-standing":undefined} style={[styles.entry,p.mine&&{borderColor:gold,backgroundColor:gold+"13"}]}>
    <View style={s.row}>
      <View style={[styles.place,{backgroundColor:p.rank===1?gold:"#FFFFFF17"}]}>
        <Txt kind="small" style={[s.bold,{color:p.rank===1?onGold:pearl}]}>{formatQty(p.rank)}</Txt>
      </View>
      {!p.name&&<LockKeyhole size={14} color={ink}/>}
      <Txt style={[s.flex,s.bold,{color:ink}]}>{p.name??"الخصوصية مفعّلة"}{p.mine?" · أنتِ":""}</Txt>
      <Txt kind="small" style={[s.bold,s.gold]}>{formatQty(p.grade)} درجة</Txt>
    </View>
    <View style={[s.row,{justifyContent:"space-around"}]}>
      {([["الفرص",p.opportunities],["التدويرات",p.spins],["الجوائز المصروفة",p.paid]] as const).map(([title,n])=>
        <View key={title} style={{alignItems:"center",flexShrink:1}}>
          <Txt style={[s.white,s.bold]}>{formatQty(n)}</Txt><Txt kind="caption" style={[s.soft,s.center]}>{title}</Txt>
        </View>)}
    </View>
    {p.paid>0&&<View style={s.row}>
      <Gift color={gold} size={16}/><Txt kind="small" style={[s.white,s.flex]}>{p.awards.map(a=>maskMoney(a.label,hidden)+(a.count>1?" × "+formatQty(a.count):"")).join("  ·  ")}</Txt>
    </View>}
  </View>;
}

export function WheelLeaders({campaign,ceiling,hidden,privacy,offset,onPage,onRead}:{
  campaign:string;ceiling:number;hidden:boolean;privacy:React.ReactNode;offset:number;
  onPage:(next:number)=>void;onRead:(visible:boolean)=>void;
}){
  const { s, gold, pearl, onGold, natural } = useWheelColors();
  const [data,set]=useState<WheelBoard>();
  const [failure,fail]=useState(false);
  const [attempt,retry]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    leaderboard(campaign,offset,controller.signal).then(board=>{
      if (!controller.signal.aborted){set(board);onRead(board.share_first_name);}
    },()=>{if(!controller.signal.aborted)fail(true);});
    return ()=>controller.abort();
  },[campaign,offset,attempt,onRead]);
  const lead=data?.podium[0];
  const me=data?.me??null;
  const target=lead?.opportunities??1;
  return <>
    <View style={[s.row,{justifyContent:"space-between"}]}>
      <Trophy size={23} color={gold}/><Txt kind="heading" style={[s.gold,s.flex]}>سباق الصدارة</Txt>
      <ActionPressable onPress={()=>{set(undefined);fail(false);retry(n=>n+1);}} accessibilityRole="button" accessibilityLabel="تحديث الترتيب" style={({pressed})=>[styles.link,pressed&&{opacity:.68}]}>
        <RefreshCw color={pearl} size={16}/><Txt kind="small" style={s.white}>تحديث</Txt>
      </ActionPressable>
    </View>
    {failure?<Txt style={s.white} accessibilityRole="alert">تعذّر تحميل السجل. جرّبي تحديث الترتيب.</Txt>
    :!data?<SkeletonRegion label="تحميل الترتيب" style={{ gap: 10 }}>
      {offset === 0 && <SkeletonBlock height={132} radius={20} />}
      {[0, 1, 2].map(n => <SkeletonBlock key={n} height={64} radius={21} />)}
    </SkeletonRegion>
    :<>
      {offset===0&&<>
        {lead?<WheelPodium rows={data.podium}/>:<View style={{alignItems:"center",gap:12,paddingVertical:12}}>
          <Crown size={56} color={gold}/><Txt kind="heading" style={s.white}>مين رح تتوّج أولاً؟</Txt>
        </View>}
        <LinearGradient colors={natural?["#FFF1B7","#F9C86A"]:[pearl,gold]} style={styles.pace} testID="wheel-pace">
          <View style={s.row}>
            <Crown color={onGold} size={24}/>
            <Txt style={[s.bold,s.flex,{color:onGold}]}>{me?"مركزكِ "+formatQty(me.rank)+" من "+formatQty(data.total):"مكانكِ بين الفائزات"}</Txt>
            <Txt style={[{color:onGold},s.bold]}>{formatQty(me?.grade??0)} درجة</Txt>
          </View>
          {me&&<Progress label="تقدّمكِ نحو الصدارة" value={me.opportunities/target} height={6} fill={onGold} track={onGold+"30"}/>}
          <Txt kind="small" style={[{color:onGold},s.bold]}>{raceHint(me,lead,ceiling,data.ended)}</Txt>
        </LinearGradient>
      </>}
      {privacy}
      <View style={{gap:4}}>
        <Txt style={[s.white,s.bold]}>سجل الفائزات · {formatQty(data.total)}</Txt>
        <Txt kind="small" style={s.soft}>كل فرصة مكتسبة تمنحكِ 100 درجة. المتعادلات بنفس المركز، وقيمة الجائزة ما بتغيّر ترتيبكِ.</Txt>
        <Txt kind="caption" style={s.soft}>يُحتسب الرصيد والنقاط عند الإضافة، والقسائم والمنتجات بعد التسليم.</Txt>
      </View>
      {data.rows.map((p,i)=><Entry person={p} hidden={hidden} key={i}/>)}
      {data.total>data.limit&&<View style={[s.row,{justifyContent:"space-around"}]}>
        {offset>0&&<ActionPressable accessibilityRole="button" onPress={()=>onPage(Math.max(0,offset-data.limit))} style={({pressed})=>[styles.link,pressed&&{opacity:.68}]}><Txt style={s.gold}>السابق</Txt></ActionPressable>}
        <Txt kind="small" style={s.white}>صفحة {Math.floor(offset/data.limit)+1} من {Math.ceil(data.total/data.limit)}</Txt>
        {offset+data.limit<data.total&&<ActionPressable accessibilityRole="button" onPress={()=>onPage(offset+data.limit)} style={({pressed})=>[styles.link,pressed&&{opacity:.68}]}><Txt style={s.gold}>التالي</Txt></ActionPressable>}
      </View>}
    </>}
    {failure&&privacy}
  </>;
}
const styles=StyleSheet.create({
  place:{borderRadius:17,minWidth:33,minHeight:33,alignItems:"center",justifyContent:"center",paddingHorizontal:5},
  entry:{borderRadius:21,padding:14,borderWidth:1,borderColor:"#FFFFFF25",backgroundColor:"#FFFFFF0D",gap:10},
  link:{minHeight:48,flexDirection:"row-reverse",alignItems:"center",gap:6,paddingHorizontal:12,backgroundColor:"#FFFFFF13",borderRadius:25},
  pace:{borderRadius:20,padding:16,gap:9},
  pref:{paddingVertical:9,paddingHorizontal:12,borderRadius:18,minHeight:56},
  track:{width:43,height:26,borderRadius:14,padding:3,direction:"ltr"},
  knob:{width:20,height:20,borderRadius:10},
});
