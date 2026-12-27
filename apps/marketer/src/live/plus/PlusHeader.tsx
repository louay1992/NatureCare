// The two ledgers have separate destinations. Membership effects never change account data.
import React, { useCallback, useEffect, useMemo, useLayoutEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { ChevronLeft, ChevronRight, Play, Pause, Sprout, Star, LayoutGrid, RotateCcw, Gift, Pointer } from "lucide-react-native";
import { GradientFill, SkeletonBlock } from "@naturecare/ui";
import { MembershipArt } from "./unified/MembershipArt";
import { all as scenes, sceneFor, title as sceneName } from "./unified/scenePicker";
import { useCardAway, useSceneCovered } from "./ambience/screen";
import { Txt } from "../../design/kit";
import { formatQty, pointsCount } from "../../design/format";
import { themedStyles, usePalette, useThemeName, useTextScale } from "../../design/Theme";
import { useReducedMotionSetting } from "../../design/motion";
import { font, radius, space } from "../../design/tokens";
import { RankBadge } from "../rank/RankBadge";
import { useRankStage } from "../rank/context";
import { useAppActive, isWeather } from "./ambience/AmbienceLayer";
import { AmbienceSheet } from "./ambience/AmbienceSheet";
import { sceneTexts, type SceneTexts } from "./ambience/catalog";
import { useAmbience } from "./ambience/useAmbience";
import type { Ambience } from "./ambience/model";
import type { Rank } from "../rank/rank";
import type { Programme } from "../programme";
import { tabular } from "../storefront/ClubParts";
const Tour=React.lazy(()=>import("./unified/MembershipTour").then(m=>({default:m.MembershipTour})));

function Chip({ icon, text, spoken, hint, loading, onPress }: {
  icon: React.ReactNode; text: string | null; spoken: string; hint: string; loading: boolean; onPress: () => void;
}) {
  const s = useStyles();
  const c = usePalette();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={spoken} accessibilityHint={hint} onPress={onPress} style={s.score}>
      {({ pressed }) => (
        <View style={[s.chip, pressed && { backgroundColor: "rgba(255,255,255,0.20)", transform: [{ scale: 0.98 }] }]}>
          <View style={s.unit}>{icon}<Txt tone="onHero" kind="caption" numberOfLines={1} adjustsFontSizeToFit>{hint.includes("مستواي")?"نقطة إنجاز":"للاستبدال"}</Txt></View>
          {loading
            ? <View style={{ opacity: 0.3 }}><SkeletonBlock width={72} height={14} radius={radius.sm} style={{ backgroundColor: c.heroMuted }} /></View>
            : <Txt kind="heading" tone="onHero" numberOfLines={1} adjustsFontSizeToFit style={[tabular, { fontFamily: "ArabicBold",color:"#ffdf95" }]}>{text ?? "—"}</Txt>}
        </View>
      )}
    </Pressable>
  );
}

/** The year drawn in the art (new year, Hijri new year), in words for TalkBack: the art itself is hidden from it. */
function spokenYear(ambience: Ambience) {
  if (!ambience.year) return null;
  return ambience.scene === "hijri_new_year" ? `${ambience.year} للهجرة` : String(ambience.year);
}

/** The occasion's title at the end of the chips row, beside its art: opens the full greeting. When space is tight (larger
 * text, a narrow phone) the title stands alone; the subtitle is still read in its label and shown in the window. */
function OccasionTitle({ texts, year, accent, tight, onPress }: { texts: SceneTexts; year: string | null; accent: string; tight: boolean; onPress: () => void }) {
  const s = useStyles();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={[texts.title, texts.subtitle, year].filter(Boolean).join("، ")}
      accessibilityHint="يفتح التهنئة" onPress={onPress} hitSlop={{ top: 9, bottom: 9, left: 6, right: 6 }} style={s.titleSlot} testID="ambience-title">
      {({ pressed }) => (
        <View style={[s.title, pressed && { opacity: 0.72 }]}>
          <View style={s.titleText}>
            <Txt kind="small" tone="onHero" numberOfLines={1} style={{ color: accent, fontFamily: font.bold }}>{texts.title}</Txt>
            {!!texts.subtitle && !tight && <Txt kind="small" tone="onHero" numberOfLines={1} style={{ opacity: 0.82 }}>{texts.subtitle}</Txt>}
          </View>
          <View style={s.gift}>
            <GradientFill colors={["#edc473","#ffecb6","#edc473"]} start={{x:0,y:0}} end={{x:1,y:0.6}}/>
            <View style={s.giftContent}><Gift size={16} color="#493008"/><Txt kind="small" style={{color:"#493008",fontFamily:font.bold}}>التهنئة</Txt><ChevronLeft size={14} color="#493008"/></View>
          </View>
        </View>
      )}
    </Pressable>
  );
}

type HeaderProps = {
  /** Her account: the seasonal scene and what she has already seen are kept per account. */
  owner: string; hidden?: boolean; supervisor?: boolean;
  /** The club lane: the scene is asked again when a sync moves it (no timer of its own). */
  revised?: number;
  name: string;
  rank: Rank | null;
  /** The programme: undefined before the first answer, null when the club is not enabled for her. */
  data: Programme | null | undefined;
  loading: boolean;
  failed: boolean;
  onPoints: () => void;
  onLevel: () => void;
  /** A celebration is about to scroll the level card into view: this badge shows settled and leaves the session's scene
   * (or the upgrade) to the level card, so nothing plays while it scrolls away. */
  bench?: boolean;
  /** The card is scrolled away or a window covers it: the seasonal scene holds still. */
  still?: boolean;
};

/** The membership card. The screen passes its callbacks inline: they are held stable here, so the memoised card below
 * only renders again when a value it shows changes (always calling the screen's latest callbacks). */
export function PlusHeader(props: HeaderProps) {
  const latest = useRef({ onPoints: props.onPoints, onLevel: props.onLevel });
  useLayoutEffect(() => { latest.current = { onPoints: props.onPoints, onLevel: props.onLevel }; });
  const onPoints = useCallback(() => latest.current.onPoints(), []);
  const onLevel = useCallback(() => latest.current.onLevel(), []);
  return <Card {...props} onPoints={onPoints} onLevel={onLevel} />;
}

const Card = React.memo(function Card({ owner, revised, name, rank, hidden, supervisor, data, loading, failed, onPoints, onLevel, bench = false, still = false }: HeaderProps) {
  const s = useStyles();
  const c = usePalette();
  const [tour,showTour]=useState(false);
  const stage = useRankStage();
  const watching = stage ? stage.active : true;
  const { ambience:liveScene, seen, ready, markSeen } = useAmbience(owner, watching, revised);
  const [open, setOpen] = useState(false);
  const [replay, setReplay] = useState(0);
  const reduced = useReducedMotionSetting();
  const textScale = useTextScale();
  const { width } = useWindowDimensions();
  const tight = textScale > 1 || width < 360;
  const standard=useThemeName()==="nature";
  const [picked,pick]=useState<{index:number;density:1|2|3}|null>(null);
  const [remaining,run]=useState(0);
  const index=picked?.index??scenes.indexOf(liveScene?.scene??(reduced?"off":"stars"));
  const key=scenes[index];
  const density=picked?.density??liveScene?.intensity??2;
  const ambience=useMemo(()=>!picked?liveScene:key==="stars"||key==="off"?null:sceneFor(key,name,density,liveScene),[picked,liveScene,name,key,density]);
  const active=useAppActive(), away=useCardAway(), covered=useSceneCovered();
  const next=(n:number,d:1|2|3=density)=>{
    run(0);pick({index:(n+scenes.length)%scenes.length,density:d});
  };
  const drag=useRef({x:0,y:0});
  useEffect(()=>{
    if(!remaining||still||tour||!watching||reduced||open||!active||away||covered)return;
    const timer=setTimeout(()=>{
      if(remaining>1)pick({index:(index+1)%scenes.length,density});
      else pick(null);
      run(n=>Math.max(0,n-1));
    },4500);
    return ()=>clearTimeout(timer);
  },[remaining,still,tour,watching,reduced,open,active,away,covered,index,density]);
  const occasion = ambience && !isWeather(ambience.scene) ? ambience : null;
  const texts = occasion ? sceneTexts(occasion.scene, occasion, { firstName: occasion.firstName, years: occasion.years }) : null;
  // The replay on tap: only an occasion has an entrance, and reduced motion shows its settled frame (nothing to replay).
  const replayable = !reduced;
  const replayOnce = useCallback(() => setReplay((n) => n + 1), []);
  // The accent on the dark band: the light gold, or a light grey where the theme's accent is not gold (palettes.ts).
  const accent = c.heroAccent;
  const club = data?.club_schema === 1 ? data : null;
  const waiting = data === undefined && loading;
  const points = data ? data.available : null;
  const level = club ? club.level_points ?? null : null;
  const nextTitle=rank?.next?.title.replace(/\s+NatureCare$/i,"")||rank?.next?.title;
  const days = club?.level_days;
  return (
    <>
    {/* A tap on the card outside its buttons replays the occasion's entrance. One stable root whatever the scene (switching
        the element would remount the badge and the weather): with nothing to replay only onPress goes, never `disabled`,
        which the web passes down to the badge and the chips as aria-disabled. Not a focus stop (focusable, tabIndex) and
        not an accessibility element (iOS): TalkBack, VoiceOver and the keyboard have the replay in the window. */}
    <Pressable accessible={false} focusable={false} tabIndex={-1} style={[s.cardFrame,!replayable && s.inert]} onPress={replayable ? replayOnce : undefined} testID="plus-card">
    <View style={s.card}
      onTouchStart={e=>{drag.current={x:e.nativeEvent.pageX,y:e.nativeEvent.pageY}}}
      onTouchEnd={e=>{
        const point=e.nativeEvent.changedTouches[0]??e.nativeEvent;
        const x=point.pageX-drag.current.x, y=point.pageY-drag.current.y;
        if(Math.abs(x)>48&&Math.abs(x)>Math.abs(y)*1.5)next(index+Math.sign(x));
      }}
    >
      {/* Keep the background in one cached layer while the badge and scene move. */}
      <GradientFill colors={standard?["#064831","#003a32"]:[c.heroFrom, c.heroTo]} start={{x:0,y:0}} end={{x:1,y:0.7}}/>
      <View style={s.upper}>
        {(ready||!!picked) && <MembershipArt key={ambience?.cycle??key} ambience={ambience} seen={picked?null:seen} markSeen={markSeen} preview={!!picked}

           still={still || open || tour || !watching || away || covered} replay={replay} quiet={key==="off"}/>}
        {!reduced&&key!=="off"&&<View aria-hidden pointerEvents="none" style={s.hint}><Pointer size={14} color="#ffe7ad" /></View>}
        <View style={[s.info,tight&&{width:"59%"}]} pointerEvents="box-none">
          <View style={s.identity}>
            {(rank || loading || failed) && <View style={s.rankSlot}>
              <RankBadge rank={rank} loading={!rank && loading} failed={!rank && failed} tone="hero" slot="hero" priority={1} bench={bench} testID="rank-badge-hero" />
            </View>}
            <Txt kind="caption" tone="onHero" style={{color:"#ffdf95",fontFamily:font.bold}}>{supervisor?"مشرفة فريق":"مسوّقة"}</Txt>
          </View>
          <Txt kind="heading" tone="onHero" numberOfLines={2} style={!tight&&{fontSize:23}}>{name.trim() || (supervisor?"مشرفة NatureCare":"مسوّقة NatureCare")}</Txt>
          {data !== null && <View style={[s.chips,textScale>1.3&&{flexDirection:"column",alignItems:"stretch"}]}>
            <Chip loading={waiting} onPress={onLevel} hint="يفتح مستواي" icon={<Sprout size={13} color={accent} aria-hidden/>}
              text={level==null?null:hidden?"••••":formatQty(level)} spoken={hidden?"نقاط الإنجاز مخفية":level==null?"نقاط الإنجاز غير متاحة الآن":`نقاط الإنجاز ${pointsCount(level)}${days ? ` خلال آخر ${days} يوماً` : ""}`} />
            {textScale<=1.3&&<View aria-hidden style={s.divider}/>}
            <Chip loading={waiting} onPress={onPoints} hint="يفتح مكافآتي" icon={<Star size={13} color={accent} aria-hidden/>}
              text={points==null?null:hidden?"••••":formatQty(points)} spoken={hidden?"رصيدكِ مخفي":points==null?"رصيد النقاط غير متاح الآن":`رصيدكِ ${pointsCount(points)} متاحة`} />
          </View>}
          {rank&&<Pressable onPress={onLevel} accessibilityRole="button" style={({pressed})=>[s.advance,pressed&&{opacity:.63}]}>
            {!hidden&&<View style={s.track}><View style={{width:`${rank.progress*100}%`,height:5,backgroundColor:accent,borderRadius:6}}/></View>}
            <Txt tone="onHero" kind="caption">{rank.next?(hidden?`المستوى القادم · ${rank.next.title}`:`${formatQty(rank.remaining)} نقطة لتصبحي ${nextTitle}`):"وصلتِ إلى أعلى مستوى تقدير"}</Txt>
          </Pressable>}
        </View>
      </View>
      {texts&&occasion?<OccasionTitle texts={texts} year={spokenYear(occasion)} accent={accent} tight={false} onPress={()=>setOpen(true)} />:
        <View style={s.band}><Txt kind="small" tone="onHero" style={{color:accent}}>{sceneName(key)}</Txt>
          {!reduced&&<Txt kind="caption" tone="onHero">المسي الرسم ليتحرّك</Txt>}</View>}
    </View>
    </Pressable>
    <View style={s.dock}>
      <Pressable onPress={()=>showTour(true)} accessibilityRole="button" accessibilityLabel="أجواء العضوية" style={({pressed})=>[s.pick,pressed&&{opacity:.63}]}><LayoutGrid size={17} color={c.brand}/>{width>=355&&textScale<1.2&&<Txt kind="small" tone="brand">أجواء العضوية</Txt>}</Pressable>
      {!reduced&&<Pressable accessibilityRole="button" accessibilityLabel="إعادة حركة البطاقة" style={({pressed})=>[s.restart,pressed&&{opacity:.63}]} onPress={replayOnce}><RotateCcw size={19} color={c.brand}/></Pressable>}
      {!reduced&&<Pressable accessibilityRole="button" accessibilityLabel={remaining?"إيقاف الجولة":"جولة تلقائية"} style={({pressed})=>[s.restart,pressed&&{opacity:.63}]} onPress={()=>{if(remaining)run(0);else{setReplay(n=>n+1);run(scenes.length)}}}>
        {remaining?<Pause size={18} color={c.brand}/>:<Play size={18} color={c.brand}/>}
      </Pressable>}
      <View style={s.stepper}>
        <Pressable accessibilityRole="button" accessibilityLabel="الجو السابق" style={({pressed})=>[s.arrow,pressed&&{opacity:.63}]} onPress={()=>next(index-1)}><ChevronRight size={19} color={c.brand}/></Pressable>
        <Txt kind="caption" tone="soft" style={{writingDirection:"ltr"}}>{index+1} / {scenes.length}</Txt>
        <Pressable accessibilityRole="button" accessibilityLabel="الجو التالي" style={({pressed})=>[s.arrow,pressed&&{opacity:.63}]} onPress={()=>next(index+1)}><ChevronLeft size={19} color={c.brand}/></Pressable>
      </View>
    </View>
    {tour&&<React.Suspense fallback={null}><Tour current={liveScene} selected={index} choose={next} name={name} close={()=>showTour(false)}/></React.Suspense>}
    {open && occasion && texts && <AmbienceSheet ambience={occasion} texts={texts} me={name.trim()} onClose={() => setOpen(false)} />}
    </>
  );
});

const useStyles = themedStyles((c) => StyleSheet.create({
 inert:{cursor:"auto"},
 cardFrame:{borderRadius:25,boxShadow:"0 6px 15px rgba(21,63,52,0.15)"},
 hint:{position:"absolute",bottom:6,left:8,width:25,height:25,alignItems:"center",justifyContent:"center",borderRadius:13,borderWidth:1,borderColor:"#ebcc7f66",backgroundColor:"#00281eb3"},
 divider:{width:1,marginVertical:6,backgroundColor:"#efcb7d44"},
 card:{borderRadius:25,borderWidth:1,borderColor:"#be9f5e",overflow:"hidden"},
 upper:{minHeight:180,justifyContent:"center",paddingVertical:8,paddingHorizontal:14},
 info:{alignSelf:"flex-end",width:"53%",gap:3},
 identity:{flexDirection:"row-reverse",alignItems:"center",justifyContent:"center",gap:4,flexWrap:"wrap",borderColor:"#efcb7d66",borderWidth:1,borderRadius:20,paddingHorizontal:5},
 rankSlot:{flexShrink:1},
 chips:{flexDirection:"row-reverse",gap:4},
 score:{flexGrow:1,flexBasis:0,minHeight:48,minWidth:0},
 chip:{flexDirection:"column-reverse",justifyContent:"center",alignItems:"center",borderRadius:radius.md, minHeight:48},
 unit:{flexDirection:"row-reverse",alignItems:"center",gap:2},
 advance:{minHeight:39,justifyContent:"center",gap:5},
 track:{height:5,borderRadius:6,backgroundColor:"#ffffff40",alignItems:"flex-end"},
 titleSlot:{paddingVertical:7,paddingHorizontal:14,minHeight:58,borderTopWidth:1,borderColor:"#efcb7d55",backgroundColor:"#021f1c55"},
 title:{flexDirection:"row-reverse",alignItems:"center",gap:space.sm,justifyContent:"space-between"},
 titleText:{flex:1,minWidth:0},gift:{borderRadius:18,overflow:"hidden"},giftContent:{flexDirection:"row-reverse",alignItems:"center",paddingHorizontal:10,minHeight:38,gap:5},
 band:{paddingHorizontal:15,paddingVertical:9,flexDirection:"row-reverse",flexWrap:"wrap",gap:4,alignItems:"center",justifyContent:"space-between",minHeight:48,backgroundColor:"#021f1c55"},
 dock:{flexDirection:"row-reverse",alignItems:"center",gap:3,marginTop:8,justifyContent:"space-between",flexWrap:"wrap"},
 pick:{flexDirection:"row-reverse",alignItems:"center",gap:7,paddingHorizontal:9,minHeight:44,borderRadius:15,backgroundColor:c.brandSoft},
 restart:{width:44,height:44,alignItems:"center",justifyContent:"center",borderRadius:16,borderWidth:1,borderColor:c.line,backgroundColor:c.surface},
 stepper:{flexDirection:"row-reverse",alignItems:"center",justifyContent:"space-between",borderRadius:17,borderColor:c.line,borderWidth:1,backgroundColor:c.surface},
 arrow:{alignItems:"center",justifyContent:"center",width:44,height:44}
}));
