import { OrderCue, SavingCue } from "./OrderFeedback";
import { useTapGuard } from "./useTapGuard";
import React, { useContext, useState } from "react";
import { Modal, Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import type { AnimatedRef } from "react-native-reanimated";
import type { OrderReply } from "@naturecare/ui/src/orderConfirmation";
import { replyStamp, whatsappBlock, type ReplyMode, type ReplySummary } from "../domain/customerReply";
import { resolutionReasons } from "@naturecare/ui/src/orderConfirmation";
import { api } from "../services/api";
import { liveBus } from "../services/liveBus";
import { money } from "../domain/model";
import { Button, Icon, Sheet, Text, UiContext, useTheme, useMotion, toneColors } from "./primitives";
import { Stagger } from "./motion";
import { ReplyStamp } from "./ReplyStamp";
import { ReplyPanel } from "./ReplyPanel";

const tools = {
  log: { icon: "replyHistory", label: "السجل", title: "سجل المتابعة" },
  whats: { icon: "wa", label: "واتساب", title: "تأكيد عبر واتساب" },
  page: { icon: "replyPage", label: "الصفحة", title: "صفحة الزبون" },
};
const modes: ReplyMode[] = ["log", "whats", "page"];

type Props = {
  order: string;
  reply: OrderReply;
  info: ReplySummary;
  disabled?: boolean;
  detail?: boolean;
  foldable?: boolean;
  /** In the dense list only, share one action row with the eye, call and menu. */
  adjacent?: React.ReactNode;
  protect?: AnimatedRef<View>;
  due?: string;
  amountChanged?: boolean;
};

// No requests, timers or hidden sheets per card. A change of recipient or
// revision destroys all input (including consent) and any in-flight watch.
export function CustomerReply(props: Props) {
  const { order, reply, info } = props;
  return (
    <Controls
      key={JSON.stringify([
        order,
        reply.revision,
        reply.approval,
        info.order?.customer_phone,
        info.total,
        info.paid,
        !!props.disabled,
      ])}
      {...props}
    />
  );
}
function Controls({ order, reply, info, disabled, detail, foldable, adjacent, protect, due, amountChanged }: Props) {
  const { colors, s } = useTheme();
  const { prefs } = useContext(UiContext);
  const { width,fontScale } = useWindowDimensions();
  const motion=useMotion();
  const [mode, setMode] = useState<ReplyMode | null>(null);
  const { events, isTap } = useTapGuard();
  const [expanded, setExpanded] = useState(false);
  const stamp = replyStamp(reply);
  const { ink, fill } = toneColors(colors, stamp.tone);
  // A quiet reply never competes with the next stop. Blocks and their resolution stay visible.
  const fold = foldable && !reply.review && stamp.tone !== "danger";
  const dense = !!adjacent;
  const narrow = width/(fontScale*(prefs.font==="large"?1.15:1)) < 350;
  const splitTools = dense && width < 360;
  const frozen = !!disabled || !!whatsappBlock(reply, info.order);
  const primary = prefs.quickAction === "whatsapp" ? "whats" : prefs.quickAction || "log";
  const shortcuts: ReplyMode[] = [primary, ...modes.filter(item => item !== primary)];
  const left = prefs.hand === "left";
  const strip = (
    <View
      ref={fold?undefined:protect}
      collapsable={false}
      {...events}
      style={[s.row, { gap: 0 },fold&&{gap:7}, dense && { flex: splitTools?undefined:1, justifyContent: "space-around" }]}
    >
      {(left ? shortcuts.reverse() : shortcuts).map((k) => {
        const tool = tools[k];
        const inactive = k === "whats" && frozen;
        const color = inactive ? colors.muted : k === "whats" ? colors.green : colors.primary;
        const bg = inactive ? colors.bg : k === "whats" ? colors.successFill : colors.soft;
        return (
          <Pressable
            key={k}
            testID={"reply-" + k + "-" + order}
            accessibilityRole="button"
            accessibilityLabel={tool.title + " للطلب " + info.number + (inactive ? "، عرض السبب" : "")}
            accessibilityHint="يفتح نافذة مستقلة"
            onPress={(e) => {
              if (!isTap(e)) return;
              setMode(k);
            }}
            style={({ pressed }) => [
              css.center,
              fold&&{flex:1},
              {
                width: 48,
                minHeight: 48,
                opacity: pressed ? 0.72 : 1,
                transform: [{ scale: pressed&&motion ? 0.94 : 1 }],
              },
            ]}
          >
            <View
              style={[
                css.center,
                { width: dense ? 38 : 44, minHeight: dense ? 34 : 42, borderRadius: 11, backgroundColor: bg },
                fold&&{width:"100%",minHeight:48,flexDirection:narrow?"column":"row-reverse",gap:narrow?0:5},
              ]}
            >
              <Icon name={tool.icon} size={fold?17:21} color={color} />
              {!dense && (
                <Text
                  maxFontSizeMultiplier={1.08}
                  adjustsFontSizeToFit
                  minimumFontScale={0.85}
                  numberOfLines={1}
                  style={{
                    color,
                    fontSize: fold ? 13 : prefs.font === "large" ? 9.5 : 10.6,
                    fontWeight: "700",
                    textAlign: "center",
                  }}
                >
                  {tool.label}
                </Text>
              )}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
  return (
    <View
      testID={"customer-reply-" + order}
      style={
        detail && {
          borderWidth: 1,
          borderRadius: 15,
          borderColor: colors.border,
          backgroundColor: colors.card,
          paddingVertical: 3,
          paddingRight: 8,
          paddingLeft: 4,
        }
      }
    >
      {fold ? (
        <View ref={protect} collapsable={false} {...events}>
          <Pressable testID={"reply-toggle-"+order} accessibilityRole="button"
            aria-expanded={expanded} accessibilityState={{expanded}} accessibilityLabel={stamp.title+"، "+stamp.sub+"، متابعة الزبون للطلب "+info.number}
            accessibilityHint="السجل وواتساب وصفحة الزبون" onPress={e=>{if(isTap(e)) setExpanded(!expanded)}}
            style={({pressed})=>[s.row,{minHeight:48,gap:6,opacity:pressed?.7:1}]}>
            <Icon name={stamp.icon} size={16} color={stamp.tone==="info"?colors.muted:ink}/>
            <Text style={{flex:1,fontSize:13,color:stamp.tone==="info"?colors.muted:ink,fontWeight:stamp.tone==="success"?"700":"400"}}>
              {stamp.title}{amountChanged?" · تغيّر المبلغ":stamp.sub?" · "+stamp.sub:""}
            </Text>
            <View style={[s.row,{gap:5,paddingHorizontal:8,minHeight:31,borderRadius:10,backgroundColor:expanded?fill:colors.bg}]}>
              <Text style={{fontWeight:"700",color:colors.primary,fontSize:13}}>{expanded?"إخفاء":"متابعة"}</Text>
              <OrderCue active={expanded} chevron><Icon name="chev" size={14}/></OrderCue>
            </View>
          </Pressable>
          {expanded&&<Stagger index={0} group="reply-tools"><View style={{paddingBottom:8}}>
            {strip}
          </View></Stagger>}
        </View>
      ) : dense ? (
        <>
          <View style={[s.row, { minHeight: 26 }]}>
            <ReplyStamp reply={reply} dense due={due} amountChanged={amountChanged} />
          </View>
          <View style={[s.row, { gap: 0 }, left && {flexDirection:"row"}, splitTools && {flexDirection:"column",alignItems:"stretch"}]}>
            {adjacent}
            {!splitTools&&<View style={{ width: 1, height: 26, backgroundColor: colors.border }} />}
            {strip}
          </View>
        </>
      ) : (
        <View style={[s.row, { minHeight: 48, gap: 4 }, left && {flexDirection:"row"}, narrow&&{flexWrap:"wrap"}]}>
          <ReplyStamp reply={reply} detail={detail} amountChanged={amountChanged} />
          {strip}
        </View>
      )}
      {reply.approval === "dispute" && reply.can_settle && !disabled && (
        <ResolveDispute order={order} reply={reply} info={info} />
      )}
      {mode && (
        <Modal transparent animationType="none" visible onRequestClose={() => setMode(null)}>
          <Sheet
            edge
            steady
            testID={"reply-dialog-" + mode}
            title={tools[mode].title}
            onClose={() => setMode(null)}
          >
            <ReplyPanel
              mode={mode}
              select={setMode}
              order={order}
              reply={reply}
              disabled={disabled}
              info={info}
              icon={tools[mode].icon}
              close={() => setMode(null)}
            />
          </Sheet>
        </Modal>
      )}
    </View>
  );
}
function ResolveDispute({ order, info, reply }: Pick<Props, "order" | "info" | "reply">) {
  const { colors, s } = useTheme();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const locked = React.useRef(false);
  async function save() {
    if (!reason || locked.current) return;
    locked.current = true;
    setError("");
    setBusy(true);
    try {
      await api.deliveryAction(order, reply.revision, "settle", { reason, contacted: true, total: info.total });
      setOpen(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      liveBus.emit("express", order);
      locked.current = false;
      setBusy(false);
    }
  }
  function close() {
    if (!locked.current) { setOpen(false); setReason(""); setError(""); }
  }
  return (
    <>
      <Button outline label="حل الاعتراض" onPress={() => setOpen(true)} />
      {open && (
        <Modal transparent visible animationType="none" onRequestClose={close}>
          <Sheet edge steady title={"حل الاعتراض · #" + info.number} closeDisabled={busy} onClose={close}
            footer={<View style={[s.row,{gap:8,flexWrap:"wrap"}]}>
              <Pressable testID="resolve-commit" accessibilityRole="button" accessibilityLabel="تم حل الاعتراض"
                accessibilityState={{busy,disabled:busy||!reason}} disabled={busy||!reason} onPress={()=>void save()}
                style={({pressed})=>[s.row,{minHeight:52,flexGrow:1,flexBasis:152,gap:6,paddingHorizontal:9,borderRadius:14,justifyContent:"center",
                  opacity:pressed ? .78 : 1,backgroundColor:reason?colors.action:colors.border}]}>
                {busy?<SavingCue color="#fff"/>:<Icon name="checkc" size={18} color={reason?"#fff":colors.muted}/>}
                <Text accessibilityLiveRegion="polite" style={{fontWeight:"700",fontSize:15,flexShrink:1,color:reason?"#fff":colors.muted}}>{busy?"جارٍ تسجيل الحل…":reason?"تم حل الاعتراض":"اختر السبب"}</Text>
              </Pressable>
              <Button field outline label="إلغاء" disabled={busy} onPress={close} />
            </View>}>
            <View style={{ gap: 10 }}>
              <View style={{gap:3,borderRadius:15,padding:12,backgroundColor:colors.warningFill}}>
                <View style={[s.row,{gap:6,flexWrap:"wrap",justifyContent:"space-between"}]}>
                  <Text style={{fontWeight:"700",fontSize:15,color:colors.warning}}>{replyStamp(reply).title}</Text>
                  <Text style={{fontWeight:"700"}}>{money(info.total, info.currency)}</Text>
                </View>
                <Text style={{fontSize:14}}>اتفق مع الزبون واحفظ التعديلات أولاً. تسجيل الحل لا يغيّر الفاتورة.</Text>
              </View>
              <Text style={{fontWeight:"700"}}>كيف حُلّ الاعتراض؟</Text>
              <View accessibilityRole="radiogroup" style={{borderRadius:15,borderWidth:1,borderColor:colors.border,overflow:"hidden"}}>
                {Object.entries(resolutionReasons).map(([key,label],i)=>{
                  const checked=key===reason;
                  return <Pressable key={key} accessibilityRole="radio" aria-checked={checked} accessibilityState={{checked,disabled:busy}}
                    testID={"resolve-reason-"+key} disabled={busy} onPress={()=>{setReason(key);setError("");}}
                    style={({pressed})=>[s.row,{minHeight:50,gap:10,paddingHorizontal:12,paddingVertical:6,borderTopWidth:i?1:0,borderColor:colors.border,
                      backgroundColor:pressed||checked?colors.soft:colors.card}]}>
                    <OrderCue active={checked}>
                      <View style={{borderRadius:11,width:21,height:21,alignItems:"center",justifyContent:"center",borderWidth:1,borderColor:checked?colors.action:colors.field,backgroundColor:checked?colors.action:colors.card}}>
                        {checked&&<Icon name="check" size={14} color="#fff"/>}
                      </View>
                    </OrderCue>
                    <Text style={{flex:1,fontSize:15,fontWeight:checked?"700":"400",color:checked?colors.primary:colors.text}}>{label}</Text>
                  </Pressable>;
                })}
              </View>
              {!!error && <Text accessibilityRole="alert" style={{color:colors.red}}>{error}</Text>}
              <Text style={[s.muted,{fontSize:14}]}>بتسجيل الحل أؤكد أنني تواصلت مع الزبون واتفقنا على تفاصيل الطلب.</Text>
            </View>
          </Sheet>
        </Modal>
      )}
    </>
  );
}
const css = StyleSheet.create({ center: { alignItems: "center", justifyContent: "center" } });
