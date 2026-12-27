import { rewardVoucherLabels, type RewardVoucherKind } from "./rewardVoucherModel";
import React, { useEffect, useRef, useState } from "react";
import { View, useWindowDimensions } from "react-native";
import { CheckCircle2, Circle, Gift, PieChart, ChevronLeft, Volume2, VolumeX } from "lucide-react-native";
import { Celebration, StatePanel, NatureCareFlower, NatureCareUIProvider, useUITheme } from "@naturecare/ui";
import { usePalette } from "../../design/Theme";
import { useReducedMotionSetting } from "../../design/motion";
import { Banner, Button, Card, Txt } from "../../design/kit";
import { formatMoney, formatQty, pointsCount } from "../../design/format";
import { ActionPressable } from "../../design/ActionPressable";
import { useNotify } from "../../design/Feedback";
import { useAppActive } from "../../design/icons/runtime";
import { useSound, useSoundEnabled } from "../../sound/SoundProvider";
import { ServerError } from "../api";
import { vault } from "../vault";
import { IconButton, Sheet } from "../storefront/controls";
import { maskMoney } from "../storefront/club";
import { Progress } from "./Progress";
import { Visibility, WheelLeaders } from "./WheelLeaders";
import { setWheelVisibility } from "./wheelLeaders";
import { WheelGift } from "./WheelGift";
import { WheelChance, WheelCutoff, WheelSchedule, WheelTabs, WheelTurn, type WheelPage } from "./WheelNavigation";
import { guaranteedGift, wheelPercent } from "./wheelSectors";
import { WheelPrizeArt } from "./WheelPrizeArt";
import { wheelOdds } from "./wheelJourney";
import { WheelAction, WheelRules, WheelProgress, WheelStage, useWheelColors, useWheelTheme } from "./WheelStage";
import { programmeDate } from "../storefront/pointsHistory";
import { rewardTermsText } from "./rewardVoucherModel";
import { RewardWheelDial } from "./RewardWheelDial";
import { WheelWinArt } from "./WheelWinArt";
import { wheelAwardDestination, type WheelAwardDestination } from "./wheelAward";
import { chooseWheelGift, closeWheelAttempt, spinWheel, takeWheelAttempt, wheelAttemptKey, wheelState, type WheelAttempt, type WheelDraw, type WheelState } from "./rewardWheel";

export function RewardWheelSheet({ owner, hidden, snapshot, onState, onAward, onNavigate, onClose }: {
  owner: string;
  hidden: boolean;
  snapshot?: WheelState;
  onState: (wheel: WheelState) => void;
  onAward: () => void;
  onNavigate: (destination: WheelAwardDestination) => void;
  onClose: () => void;
}) {

  const c = usePalette();
  const { s, gold, pearl, onGold } = useWheelColors();
  const reduced = useReducedMotionSetting();
  const active = useAppActive();
  const sound = useSound();
  const notify = useNotify();
  const key = wheelAttemptKey(owner);
  const running = useRef(false);
  const mounted = useRef(false);
  const confirmed = useRef(false);
  const [wheel, setWheel] = useState(snapshot);
  const [pending, setPending] = useState<WheelAttempt | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [confirmedDraw, setConfirmedDraw] = useState<WheelDraw | null>(null);
  const [revealed, setRevealed] = useState(true);
  const [skip, setSkip] = useState(false);
  const [error, setError] = useState("");
  const [loadTry, setLoadTry] = useState(0);
  const [panel,setPanel]=useState<WheelPage>("wheel");
  const {height,width,fontScale}=useWindowDimensions();
  const compact=height<550||fontScale>1.4;
  const chanceAbove=height<780||fontScale>1.15;
  const receiptTheme=useUITheme();
  const [page,setPage]=useState(0);
  const [revision,refresh]=useState(0);
  const [visibility,setVisibility]=useState<boolean>();
  const [privacyError,privacyFail]=useState(false);
  const [saving,save]=useState(false);
  const [muted,setMuted]=useState(false);
  const enabled=useSoundEnabled();
  const audio=enabled&&!muted;
  const theme=useWheelTheme(wheel?.bloom?.season);
  const [selection,setSelection]=useState<string>();
  const [spinStart,setSpinStart]=useState<WheelState>();
  const [face,setFace]=useState<WheelState["prizes"]>();
  const [choosing,setChoosing]=useState(false);
  const [celebrating, setCelebrating] = useState(false);
  const nextDestination = useRef<WheelAwardDestination | null>(null);
  const announced = useRef<string | null>(null);

  useEffect(() => {
    mounted.current = true;
    let current = true;
    void Promise.allSettled([vault.get<WheelAttempt>(key), wheelState()]).then(([saved, state]) => {
      if (!current) return;
      setLoading(false);
      if (saved.status === "fulfilled") setPending(saved.value ?? null);
      else setError("تعذّر قراءة محاولة التدوير السابقة من هذا الجهاز. أعيدي المحاولة.");
      if (state.status === "fulfilled") {
        setWheel(state.value);
        onState(state.value);
      } else {
        setWheel(undefined);
        setError("تعذّر تحميل حالة قرص الجوائز. تحقّقي من الاتصال وأعيدي المحاولة.");
      }
    });
    return () => { current = false; mounted.current = false; };
  }, [key, loadTry, onState]);

  const animating = !!confirmedDraw && !revealed;
  const result = confirmedDraw ?? wheel?.last_draw;
  const canSpin = !!wheel?.campaign && !!wheel.next_request && wheel.spins > 0 && !error;
  const count = wheel?.spins ?? 0;
  const choice=wheel?.pending_choice;
  const showChoice=!!choice && !animating && !pending;
  const drawable=!!confirmedDraw && !!face && (animating || celebrating) && !choosing;
  const disabled=loading || saving || privacyError || animating || busy || (!pending&&!canSpin);
  const selected=choice?.options.find(p=>p.id===selection);
  function reveal(){
    setRevealed(true);
    if (!choice) setCelebrating(true);
    else {
      if (audio) sound("goal");
      notify(true);
    }
  }

  async function choose() {
    if (!choice || !selected || busy || running.current || loading) return;
    running.current=true;
    setBusy(true);
    setError("");
    try {
      const next=await chooseWheelGift(choice.draw_id,selected.id);
      if (!mounted.current) return;
      if (!next.draw || next.draw.choice_pending) throw Error();
      setWheel(next); onState(next);
      setSelection(undefined);
      setChoosing(true);
      setFace(undefined);
      setConfirmedDraw(next.draw);
      confirmed.current=true;
      setRevealed(true);
      setCelebrating(true);
    } catch (reason) {
      if (mounted.current) setError(reason instanceof ServerError && reason.definitive ? reason.message : "لم نتأكد من الحفظ. حدّثي الحالة قبل اختيار هدية أخرى.");
    } finally {
      running.current=false;
      if(mounted.current) setBusy(false);
    }
  }

  async function spin() {
    if (running.current || saving || privacyError || loading || busy || animating || (!pending && (!canSpin || !wheel?.campaign))) return;
    let attempt: WheelAttempt | null = null;
    running.current = true;
    setBusy(true);
    setError("");
    try {
      // Another tab may already have saved the server-issued turn. Recover it ahead of any new turn.
      attempt = pending ?? await takeWheelAttempt(key, wheel?.campaign && wheel.next_request
        ? { campaign: wheel.campaign, request: wheel.next_request } : undefined);
      if (!mounted.current) return;
      if (!attempt) { setLoading(true); setLoadTry((n) => n + 1); return; }
      setPending(attempt);
      const answer = await spinWheel(attempt);
      await closeWheelAttempt(key, attempt).catch(() => {});
      if (!mounted.current) return;
      setPending(null);
      setWheel(answer);
      onState(answer);
      if (!answer.draw) {
        setError(answer.message ?? "ما في دورة متاحة حالياً.");
        return;
      }
      setChoosing(false);
      setSelection(undefined);
      setPanel("wheel");
      const snapshot=answer.draw_prizes ?? wheel?.prizes ?? answer.prizes;
      setSpinStart(wheel);
      setFace(snapshot);
      if (!answer.draw.choice_pending) confirmed.current = true;
      setConfirmedDraw(answer.draw);
      setSkip(false);
      const immediate = reduced || !answer.campaign || !snapshot.some((prize) => prize.id === answer.draw?.prize_id);
      setRevealed(immediate);
      setCelebrating(immediate && !answer.pending_choice);
    } catch (reason) {
      if (mounted.current) {
        // A definite rejection did not commit this request. A network failure leaves its id available for replay.
        if (attempt && reason instanceof ServerError && reason.definitive) {
          await closeWheelAttempt(key, attempt).catch(() => {});
          if (mounted.current) setPending(null);
        }
        if (mounted.current) setError("تعذّر تأكيد التدوير. إذا بقيت محاولة محفوظة بتقدري تتحققي من نتيجتها بنفس الطلب.");
      }
    } finally {
      running.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  function close() {
    if (confirmed.current) onAward();
    onClose();
  }

  const visible=visibility??wheel?.share_first_name;
  async function changeVisibility(){
    if(running.current||saving||loading||visible===undefined)return;
    save(true);
    running.current=true;
    try {
      const changed=await setWheelVisibility(!visible);
      if (!mounted.current) return;
      if (changed!==!visible) throw Error();
      setVisibility(changed);privacyFail(false);refresh(n=>n+1);
      if (wheel) onState({...wheel,share_first_name:changed});
      if (audio) sound("toggle_on");
    } catch {
      if(mounted.current) privacyFail(true);
    } finally {
      running.current=false;
      if(mounted.current) save(false);
    }
  }
  const privacy=visible===undefined||loading?null:<Visibility visible={visible} change={()=>void changeVisibility()}
    saving={saving} disabled={busy||animating||!!pending} failed={privacyError}/>;
  const pane=wheel?.campaign&&!showChoice&&!pending&&!(panel==="leaders"&&!wheel.eligible_from)?panel:"wheel";
  const showBoard=pane==="leaders"&&wheel?.campaign;
  const locked=busy||loading||saving||animating||!!pending||celebrating;
  function visit(next:WheelPage){
    if(locked)return;
    setPage(0);
    setPanel(next);
    if(audio&&pane!==next)sound(next==="leaders"?"rank":"toggle_on");
  }
  const tabs=wheel?.campaign&&!showChoice?<WheelTabs page={pane} disabled={locked}
    leaders={!!wheel.eligible_from} change={visit}/>:undefined;
  const cutoff=wheel?.eligible_from&&pane==="wheel"&&!showChoice&&(!pending||busy)?
    <WheelCutoff at={wheel.eligible_from} onPress={()=>visit("rules")} disabled={locked}/>:null;
  const prizes=drawable?face:wheel?.prizes??[];
  // Keep the box mounted during the server round trip, including on a slow connection.
  const currentTurn=!pending || (busy && pending.campaign===wheel?.campaign && pending.request===wheel?.next_request);
  const gift=drawable||(currentTurn&&count>0&&wheel?.next_request) ? guaranteedGift(prizes) : undefined;
  const action = pending ? "التحقق من التدوير السابق" : gift ? "افتحي هديتكِ" : count > 0 ? "دوّري القرص" : "لا توجد دورات متاحة";
  return (
    <>
    <Sheet title={showBoard?"ترتيب الفائزات":showChoice?"اختاري هديتكِ":pane==="history"?"سجلّ دوراتي":pane==="rules"?"شروط التدوير":pane==="odds"?"فرص الفوز":"قرص الجوائز"}
      expanded onClose={close} busy={busy||saving}
      focusKey={showBoard?"board"+page:showChoice?"choose":pending?"recover":animating?"draw":pane!=="wheel"?pane:gift?"gift":"ready"}
      hero={{background:theme.sky,foreground:pearl,navigation:compact?undefined:tabs,
        mark:width>=375&&!compact?<NatureCareFlower size={32} shade={.4}/>:undefined,
        action:enabled ? <IconButton dark icon={audio?Volume2:VolumeX}
        label={audio?"كتم صوت القرص":"تشغيل صوت القرص"} onPress={()=>setMuted(m=>!m)}/> : undefined}}
      holdClose={via=>{
        if(animating||celebrating)return true;
        if(via==="back"&&pane!=="wheel"){visit("wheel");return true;}
        return false;
      }}
      footer={pane!=="wheel"?<ActionPressable accessibilityRole="button" disabled={locked} onPress={()=>visit("wheel")}
        style={({pressed})=>[s.action,{backgroundColor:gold,opacity:pressed?.74:1}]}><Txt style={[s.bold,{color:onGold}]}>الرجوع إلى القرص</Txt><ChevronLeft color={onGold} size={18}/></ActionPressable>:showChoice ? <WheelAction choosing title={selected?"تأكيد هديتي":"اختاري هدية واحدة"} loading={busy} disabled={!selected||busy||!!error||loading}
        count={0} animating={false} onPress={()=>void choose()} /> :
        pending || wheel?.campaign ? <>
          {!compact&&cutoff}
          <WheelAction gift={!!gift} title={animating?"عرض النتيجة الآن":action} count={count} animating={animating}
            loading={busy} disabled={!animating && disabled} onPress={()=>animating?setSkip(true):void spin()} />
        </> : undefined}>
      {compact&&tabs}
      {compact&&cutoff}
      {showBoard?<WheelLeaders key={revision+"-"+page} campaign={showBoard}
        ceiling={wheel.bloom?.max_spins??wheel.granted??1}
        hidden={hidden} privacy={privacy} offset={page} onPage={setPage} onRead={setVisibility}/>:<>
      {error ? <Banner tone="warning" message={error} action={!pending ? { title: "تحديث الحالة", onPress: () => {
        setError("");
        setSelection(undefined);setConfirmedDraw(null);
        setLoading(true);
        setLoadTry((n) => n + 1);
      } } : undefined} /> : null}
      {loading ? <Txt kind="small" style={s.soft}>عم نتحقق من الحملة والدورات المتاحة…</Txt> : null}
      {!loading && wheel && !wheel.campaign && !pending && <Card><StatePanel icon={<Gift size={26} color={c.brand} />}
        title="لا توجد حملة نشطة حالياً." body="تظهر هون شروط التدوير والجوائز عند إطلاق حملة." /></Card>}
      {!wheel?.campaign && privacy}
      {showChoice && choice && <>
        <View style={s.panel}><Txt kind="heading" style={s.gold}>مبروك، صارت الهدية بإيدكِ!</Txt>
          <Txt style={s.white}>اختاري هدية واحدة. بعد التأكيد بيصير اختياركِ نهائي.</Txt></View>
        {choice.options.map(p=><ActionPressable accessibilityRole="radio" key={p.id}
          accessibilityLabel={maskMoney(p.label,hidden)+" · "+awardValue(p.kind,p.value,hidden)} accessibilityState={{checked:p.id===selection}}
          disabled={busy||!!error} testID={"wheel-option-"+p.id}
          onPress={()=>{setSelection(p.id);if(audio)sound("toggle_on");}}
          style={({pressed})=>[s.panel,{opacity:pressed?0.78:1},p.id===selection&&{borderColor:gold,backgroundColor:gold+"14"}]}>
          <View style={s.row}><WheelPrizeArt prize={p} size={48}/><View style={s.flex}>
            <Txt style={[s.white,s.bold]}>{maskMoney(p.label,hidden)}</Txt>
            <Txt kind="small" style={s.gold}>{awardValue(p.kind,p.value,hidden)}</Txt>
          </View>{selection===p.id?<CheckCircle2 color={gold}/>:<Circle color="#FFFFFF70"/>}</View>
          {p.kind==="points" && !!p.points_days && <Txt kind="caption" style={s.soft}>صالحة {p.points_days} يوم</Txt>}
          {p.terms && p.kind!=="cash" && p.kind!=="points" && <>
            <Txt kind="small" style={s.white}>{rewardTermsText({id:p.id,title:p.label,value:p.value,kind:p.kind,terms:p.terms,issued_at:"",expires_at:"",state:"active"},hidden?()=>"•••":formatMoney)}</Txt>
            {p.terms.wheel_stock && <Txt kind="small" style={s.gold}>تقدري تستلميها أو تهديها أو تبيعيها بربح إضافي {hidden?"•••":formatMoney(p.terms.sale_profit??0)} للقطعة.</Txt>}
            <Txt kind="caption" style={s.soft}>{`صالحة ${p.terms.valid_days} يوم · ${p.terms.channels?.length===2?"للزبونة أو لكِ":p.terms.channels?.[0]==="customer"?"طلب زبونة":"لكِ"} · لا تجتمع مع عروض المنتجات`}</Txt>
          </>}
        </ActionPressable>)}
      </>}
      {!!wheel?.campaign && !showChoice && <>
        {pane==="wheel"&&<>
        <WheelStage title={maskMoney(wheel.title??"",hidden)} season={wheel.bloom?.season}>
          {chanceAbove&&!gift&&<WheelChance wheel={animating&&spinStart?spinStart:wheel}/>}
          {gift?<WheelGift key={wheel.campaign} choice={gift.role==="choice"} draw={drawable?confirmedDraw.id:undefined}
            skip={skip} sound={audio} disabled={disabled} onOpen={()=>void spin()} onSettled={reveal}/>:
          <RewardWheelDial key={wheel.campaign} prizes={prizes} draw={drawable?confirmedDraw:null} skip={skip}
            hidden={hidden} season={wheel.bloom?.season} onPress={()=>void spin()} disabled={disabled} sound={audio} onSettled={reveal}/>}
          {!chanceAbove&&!gift&&!animating&&<WheelChance wheel={wheel}/>}
          {!gift&&!animating&&<WheelTurn wheel={wheel}/>}
        </WheelStage>
        {wheel.condition && !!wheel.threshold && <WheelProgress wheel={wheel} hidden={hidden}/>}
        <ActionPressable accessibilityRole="button" accessibilityLabel="الجوائز وفرص الفوز" disabled={locked}
          onPress={()=>visit("odds")} style={({pressed})=>[s.row,{minHeight:48,paddingHorizontal:12,borderRadius:24,backgroundColor:pressed?"#FFFFFF28":"#FFFFFF0B"}]}>
          <PieChart color={gold} size={18}/><Txt kind="small" style={[s.gold,s.bold,s.center,s.flex]}>الجوائز وفرص الفوز</Txt><ChevronLeft color={gold} size={18}/>
        </ActionPressable>
        {privacy}
        </>}
        {pane==="rules"&&<>
          <WheelRules wheel={wheel}/>
          {!!wheel.threshold&&<WheelProgress wheel={wheel} hidden={hidden}/>}
        </>}
        {pane==="odds"&&<>
          <WheelSchedule wheel={wheel}/>
          {(!wheel.bloom?.turn_odds || !!wheel.spins) && <PrizeOdds prizes={wheel.prizes} hidden={hidden}/>}
        </>}
        {pane==="history"&&<>
          <View testID="wheel-history" style={s.panel}>
            <Txt kind="heading" style={s.gold}>{maskMoney(wheel.title??"جوائزي",hidden)}</Txt>
            {!wheel.history?.length&&<Txt style={s.white}>ستظهر هنا جوائزكِ بعد أول تدوير.</Txt>}
            {wheel.history?.map(p=><View key={p.id} style={[s.row,{borderTopWidth:1,borderTopColor:"#FFFFFF22",paddingVertical:9}]}>
              <WheelPrizeArt prize={p} size={44}/>
              <View style={s.flex}>
                <Txt style={[s.white,s.bold]}>{maskMoney(p.label,hidden)}</Txt>
                <Txt kind="caption" style={s.soft}>{[p.ordinal?"الدورة "+formatQty(p.ordinal):"",p.created_at?programmeDate(p.created_at):""].filter(Boolean).join(" · ")}</Txt>
                <Txt kind="small" style={s.gold}>{p.choice_pending?"بانتظار الاختيار":awardValue(p.kind,p.value,hidden)}</Txt>
                {!p.choice_pending&&<Txt kind="caption" style={s.soft}>{receiptState(p)}</Txt>}
              </View>
            </View>)}
          </View>
          {privacy}
          {!!wheel.threshold&&<WheelProgress wheel={wheel} hidden={hidden}/>}
        </>}
      </>}
      {pane==="wheel" && result && !result.choice_pending && !choice && revealed && <View testID="reward-wheel-result"><Card style={{gap:8}}>
        <WheelPrizeArt prize={result} size={52}/>
        <Txt kind="small" tone="brand">{confirmedDraw ? "جائزتكِ" : "آخر جائزة"}</Txt>
        <Txt kind="heading">{maskMoney(result.label, hidden)}</Txt>
        <Txt kind="body" tone="brand" accessibilityLiveRegion="polite">{awardValue(result.kind, result.value, hidden)}</Txt>
        <Button title={wheelAwardDestination(result.kind).title} small variant="secondary" onPress={() => {
          close(); onNavigate(wheelAwardDestination(result.kind).destination);
        }} />
      </Card></View>}
      </>}
    </Sheet>
    {confirmedDraw && !confirmedDraw.choice_pending && <NatureCareUIProvider reduceMotion={reduced} theme={{
      ...receiptTheme,surface:theme.sky,surfaceAlt:"#FFFFFF1F",ink:pearl,inkSoft:pearl,brand:gold,brandFill:gold,
      onBrand:onGold,gold,goldSoft:"#FFFFFF13",goldInk:gold,brandSoft:theme.halo,
    }}><Celebration visible={celebrating && active} testID="reward-wheel-celebration"
      eyebrow="جائزة مؤكدة" title="مبروك، وصلت جائزتكِ!"
      body={`${maskMoney(confirmedDraw.label, hidden)}\n${awardValue(confirmedDraw.kind, confirmedDraw.value, hidden)}`}
      note={wheelAwardDestination(confirmedDraw.kind).receipt}
      label={maskMoney(`مبروك، ${confirmedDraw.label}. ${wheelAwardDestination(confirmedDraw.kind).receipt}`, hidden)}
      art={(state) => <WheelWinArt state={state} prize={confirmedDraw} />} pulse={celebrating ? 1 : 0}
      primary={{ label: wheelAwardDestination(confirmedDraw.kind).title, testID: "reward-wheel-open-prize", onPress: () => {
        nextDestination.current = wheelAwardDestination(confirmedDraw.kind).destination;
        setCelebrating(false);
      } }}
      secondary={{ label: "الرجوع إلى القرص", testID: "reward-wheel-back", onPress: () => setCelebrating(false) }}
      onClose={() => setCelebrating(false)}
      onShown={() => {
        if (announced.current === confirmedDraw.id) return;
        announced.current = confirmedDraw.id;
        if (audio) sound("goal");
        notify(true);
      }}
      onHidden={() => {
        const destination = nextDestination.current;
        nextDestination.current = null;
        if (destination) { close(); onNavigate(destination); }
      }} /></NatureCareUIProvider>}
    </>
  );
}

function receiptState(p:WheelDraw) {
  if(p.kind==="cash"||p.kind==="points")return wheelAwardDestination(p.kind).receipt;
  if(p.voucher?.state==="used")return "استُخدمت القسيمة";
  if(p.voucher?.state==="expired")return "انتهت صلاحية القسيمة";
  if(p.voucher?.state==="active")return "صالحة حتى "+programmeDate(p.voucher.expires_at);
  return "سُجّلت الجائزة";
}

function PrizeOdds({ prizes, hidden }: Pick<WheelState, "prizes"> & { hidden: boolean }) {
  const { s, gold } = useWheelColors();
  const chances=wheelOdds(prizes);
  return <View style={[s.panel,{gap:12}]}>
    <Txt style={s.gold} kind="heading">فرص الجوائز الحالية</Txt>
    <Txt kind="caption" style={s.soft}>مساحة كل قطاع بتبيّن فرصته. بتتغيّر النسب حسب المتبقي عند تأكيد الدورة.</Txt>
    {prizes.map((p,i)=><View style={s.row} key={p.id}>
      <WheelPrizeArt prize={p} size={36}/><View style={[s.flex,{gap:4}]}>
        <Txt kind="small" style={[s.white,s.bold]}>{maskMoney(p.label,hidden)}</Txt>
        <Progress value={chances[i]/100} label={maskMoney(p.label,hidden)} height={5} fill={gold} track="#FFFFFF26"/>
      </View><Txt kind="small" style={s.gold}>{chances[i]>0 ? wheelPercent(chances[i]) : p.remaining?"غير متاحة":"نفدت"}</Txt>
    </View>)}
  </View>;
}

function awardValue(kind: string, value: number, hidden: boolean) {
 if (kind === "points") return pointsCount(value);
 if (hidden) return "•••";
 if (kind === "cash") return formatMoney(value);
 if (kind === "invoice_percent") return `خصم ${formatQty(value)}٪`;
 return rewardVoucherLabels[kind as RewardVoucherKind] ?? "قسيمة جائزة";
}
