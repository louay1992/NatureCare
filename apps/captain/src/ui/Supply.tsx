import { forecast } from "../domain/replenish";
import { readConsumption } from "../services/replenish";
import { BarcodeScanner, type ScanOutcome } from "./BarcodeScanner";
import { normalizeBarcode } from "../domain/stock";
import { useLiveRevision } from "../services/liveBus";
// «طلب المنتج من مسؤول التوريد»: every low and out product of the captain's warehouse, by state, with the orders and
// pieces waiting for it, urgent rows first and marked. He picks what to ask for and how much; the request is recorded
// for the console (idempotent per request id) and shared as an Arabic PDF or a WhatsApp message.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, Modal, Linking, Platform, Pressable, ScrollView, Share, TextInput, View } from "react-native";
import { randomUUID } from "expo-crypto";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import * as FileSystem from "expo-file-system/legacy";
import * as Haptics from "expo-haptics";
import { MeaningBadge, Segmented, SkeletonBlock, SkeletonList, StateGlyph } from "@naturecare/ui";
import { Button, Icon, Sheet, Text, useMotion, useTheme } from "./primitives";
import { useAnimatedValue } from "./animation";
import { StateButton } from "./StateButton";
import { api } from "../services/api";
import {
  etaLabel, filterRows, initialPicks, requestItems, requestStatus, supplyFileName, supplyHtml, supplyText,
  type SupplyFilter, type SupplyReport, type SupplyRequestRecord, type SupplyRow,
} from "../domain/supply";

const native = Platform.OS !== "web";

function Stat({ label, value, tone, testID }: { label: string; value: number; tone: "danger" | "warning" | "info" | "neutral"; testID?: string }) {
  const { colors } = useTheme();
  const ink = tone === "danger" ? colors.red : tone === "warning" ? colors.warning : tone === "info" ? colors.info : colors.text;
  const fill = tone === "danger" ? colors.dangerFill : tone === "warning" ? colors.warningFill : tone === "info" ? colors.infoFill : colors.soft;
  return (
    <View testID={testID} accessible accessibilityLabel={`${label}: ${value}`} style={{ flex: 1, minWidth: 0, borderRadius: 14, backgroundColor: fill, paddingVertical: 8, paddingHorizontal: 10 }}>
      <Text style={{ fontSize: 20, lineHeight: 30, fontWeight: "700", color: ink, fontVariant: ["tabular-nums"] }}>{value}</Text>
      <Text numberOfLines={1} style={{ fontSize: 12, lineHeight: 20, color: ink }}>{label}</Text>
    </View>
  );
}

/** A square check that fills and draws its mark (scale pop), instantly under reduced motion. */
function Check({ on }: { on: boolean }) {
  const { colors } = useTheme();
  const motion = useMotion();
  const v = useAnimatedValue(on ? 1 : 0);
  useEffect(() => {
    if (motion) Animated.spring(v, { toValue: on ? 1 : 0, speed: 26, bounciness: on ? 12 : 0, useNativeDriver: native }).start();
    else v.setValue(on ? 1 : 0);
  }, [on, motion, v]);
  return (
    <View style={{ width: 24, height: 24, borderRadius: 7, borderWidth: 2, borderColor: on ? colors.action : colors.border, alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
      <Animated.View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.action, opacity: v }} />
      <Animated.View style={{ transform: [{ scale: v }] }}><Icon name="check" size={16} color="#fff" /></Animated.View>
    </View>
  );
}

function QtyStepper({ name, value, onChange }: { name: string; value: number; onChange: (n: number) => void }) {
  const { colors, s } = useTheme();
  return (
    <View style={[s.row, { gap: 6 }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={"إنقاص كمية " + name} onPress={() => onChange(Math.max(1, value - 1))}
        style={({ pressed }) => [s.iconButton, { width: 48, height: 48, backgroundColor: pressed ? colors.border : colors.soft }]}>
        <Icon name="minus" size={16} />
      </Pressable>
      <TextInput accessibilityLabel={"الكمية المطلوبة من " + name} keyboardType="number-pad" selectTextOnFocus value={String(value)}
        onChangeText={(t) => { const n = Number(t.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/\D/g, "").slice(0, 6)); onChange(Math.min(100000,n > 0 ? n : 1)); }}
        style={[s.input, { width: 64, textAlign: "center", paddingHorizontal: 6, minHeight: 40 }]} />
      <Pressable accessibilityRole="button" accessibilityLabel={"زيادة كمية " + name} onPress={() => onChange(Math.min(100000, value + 1))}
        style={({ pressed }) => [s.iconButton, { width: 48, height: 48, backgroundColor: pressed ? colors.border : colors.soft }]}>
        <Icon name="plus" size={16} />
      </Pressable>
    </View>
  );
}

function SupplyRowCard({ row, qty, index, onToggle, onQty, onTransfer }: {
  row: SupplyRow; qty?: number; index: number; onToggle: () => void; onQty: (n: number) => void; onTransfer?: () => void;
}) {
  const { colors, s } = useTheme();
  const motion = useMotion();
  const a = useAnimatedValue(motion ? 0 : 1);
  useEffect(() => {
    if (!motion) return;
    Animated.timing(a, { toValue: 1, duration: 240, delay: Math.min(index, 8) * 40, easing: Easing.out(Easing.cubic), useNativeDriver: native }).start();
  }, [a, index, motion]);
  const picked = qty !== undefined;
  const waiting = row.pending_orders > 0
    ? `${row.pending_orders} طلب ينتظر · ${row.pending_qty} قطعة`
    : "لا طلبات تنتظره";
  return (
    <Animated.View testID={"supply-row-" + row.product_id} style={{ opacity: a, transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }],
      borderRadius: 16, borderWidth: 1, borderColor: row.urgent ? colors.red + "55" : colors.border,
      backgroundColor: colors.card, overflow: "hidden" }}>
      {row.urgent && <View style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: 4, backgroundColor: colors.red }} />}
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: picked }} aria-checked={picked}
        accessibilityLabel={`${row.name}، ${row.state === "out" ? "نفد" : "منخفض"}${row.urgent ? "، عاجل" : ""}، متاح ${row.available}، ${waiting}`}
        onPress={onToggle} style={({ pressed }) => [s.row, { gap: 10, padding: 12, paddingRight: row.urgent ? 16 : 12, opacity: pressed ? 0.8 : 1, alignItems: "flex-start" }]}>
        <View style={{ paddingTop: 4 }}><Check on={picked} /></View>
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <View style={[s.row, { gap: 6, flexWrap: "wrap" }]}>
            <Text style={{ fontWeight: "700", fontSize: 15, flexShrink: 1 }}>{row.name}</Text>
            {row.urgent && <MeaningBadge label="عاجل" meaning="problem" />}
            <MeaningBadge label={row.state === "out" ? "نفد" : "منخفض"} meaning={row.state === "out" ? "problem" : "attention"} />
          </View>
          <Text style={{ fontSize: 13, color: colors.muted }}>
            متاح <Text style={{ fontWeight: "700", color: colors.text }}>{row.available}</Text>
            {row.reserved ? ` · محجوز ${row.reserved}` : ""} · {waiting}
          </Text>
          {row.short > 0 && (
            <Text style={{ fontSize: 13, fontWeight: "700", color: colors.red }}>ينقص {row.short} لتغطية الطلبات{row.eta ? " · " + etaLabel(row.eta) : ""}</Text>
          )}
        </View>
      </Pressable>
      {(row.transfer || picked) && (
        <View style={[s.row, { gap: 8, paddingHorizontal: 12, paddingBottom: 12, paddingRight: row.urgent ? 16 : 12, flexWrap: "wrap", justifyContent: "space-between" }]}>
          {row.transfer ? (
            <Pressable accessibilityRole="button" disabled={!onTransfer} onPress={onTransfer}
              accessibilityLabel={`مناقلة في الطريق رقم ${row.transfer.transfer_no}، ${row.incoming} قطعة`}
              style={({ pressed }) => [s.row, { gap: 6, minHeight: 36, paddingHorizontal: 10, borderRadius: 12, backgroundColor: colors.infoFill, opacity: pressed ? 0.75 : 1 }]}>
              <Icon name="truck" size={14} color={colors.info} />
              <Text style={{ fontSize: 12.5, fontWeight: "700", color: colors.info }}>في الطريق {row.incoming} · #{row.transfer.transfer_no}</Text>
            </Pressable>
          ) : <View />}
          {picked && <QtyStepper name={row.name} value={qty!} onChange={onQty} />}
        </View>
      )}
    </Animated.View>
  );
}

type Phase = "edit" | "sent";

export function SupplyScreen({ captain,warehouse,readonly, onBack, onTransfer }: { captain:string; warehouse?:string; readonly: boolean; onBack: () => void; onTransfer: (id?: string) => void }) {
  const { colors, s } = useTheme();
  const [report, setReport] = useState<SupplyReport | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<SupplyFilter>("all");
  const [picks, setPicks] = useState<Record<string, number>>({});
  const [note, setNote] = useState("");
  const [phase, setPhase] = useState<Phase>("edit");
  const [scanning,scan]=useState(false);
  const [picker,openPicker]=useState(false),[sending,setSending]=useState(false);
  const [limit,extend]=useState(30);
  const [review,showReview]=useState(false),[search,setSearch]=useState("");
  const [days,setDays]=useState<"3"|"7">("3");
  const [suggestions,showSuggestions]=useState<Awaited<ReturnType<typeof readConsumption>>>();
  const [why,explain]=useState("");
  const revision=useLiveRevision("stock",!readonly&&phase==="edit");
  const [stamp,setStamp]=useState(0);
  const stale=revision!==stamp;
  const [record, setRecord] = useState<SupplyRequestRecord | null>(null);
  const [shareError, setShareError] = useState("");
  const [sendError, setSendError] = useState("");
  // One id per content: a resend after a lost answer returns the first record; a changed request gets a new id.
  const requestId = useRef(randomUUID());
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const r = await api.supplyReport();
      setReport(r);
      setPicks((p) => (Object.keys(p).length ? p : initialPicks(r.rows)));
    } catch (e) { setError((e as Error).message || "تعذّر تحميل تقرير التوريد"); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active) void load(); });
    return () => { active = false; };
  }, [load]);
  const rows = useMemo(() => {
    if(!report)return [];
    const key=search.trim().toLowerCase();
    return filterRows(report.rows,filter).filter(r=>!key||r.name.toLowerCase().includes(key)||r.barcode?.includes(normalizeBarcode(key)));
  }, [report, filter,search]);
  const projection=useMemo(()=>{
    if(!report||!suggestions||stale)return;
    try{return forecast(report,suggestions.moves,suggestions.requests,days==="3"?3:7)}
    catch{return null}
  },[days,report,suggestions,stale]);
  const [batchIndex,setBatch]=useState(0);
  const uncovered=projection?.filter(p=>p.qty>0)||[];
  const batch=uncovered.slice(batchIndex,batchIndex+5);
  const suggest=async()=>{
    explain("");showSuggestions(undefined);setBatch(0);
    try{
      const latest=await api.supplyReport();
      const values=await readConsumption(captain,warehouse,latest.generated_at);
      const valid=new Set(latest.rows.map(r=>r.product_id));
      if(Object.keys(picks).some(id=>!valid.has(id)))throw Error("تغيّرت قائمة النواقص. أعد فتح التوريد لمراجعتها.");
      setReport(latest);setStamp(revision);showSuggestions(values);
    }catch(e){explain((e as Error).message);throw e}
  };
  const items = requestItems(picks);
  const pieces = items.reduce((a, i) => a + i.qty, 0);
  const change = (next: Record<string, number>) => { setPicks(next); requestId.current = randomUUID(); };

  async function scanProduct(code:string):Promise<ScanOutcome>{
    const found=report?.rows.filter(r=>r.barcode&&normalizeBarcode(r.barcode)===code);
    if(found?.length!==1)return {kind:"missing",title:"لا يوجد تطابق فريد في تقرير النواقص"};
    const row=found[0],id=row.product_id;
    if((picks[id]||0)>=100000||(!picks[id]&&items.length>=150))return {kind:"missing",title:"بلغت الحدّ الأقصى للطلب"};
    change({...picks,[id]:(picks[id]||0)+1});
    return {kind:"added",title:row.name,detail:"المطلوب "+((picks[id]||0)+1)};
  }

  async function sharePdf(r: SupplyRequestRecord) {
    setShareError("");
    const html = supplyHtml(r, { low: report?.low ?? 3 });
    try {
      if (!native) { await Print.printAsync({ html }); return; }
      const { uri } = await Print.printToFileAsync({ html, base64: false });
      const target = FileSystem.cacheDirectory + supplyFileName(r);
      await FileSystem.moveAsync({ from: uri, to: target }).catch(() => {});
      const file = (await FileSystem.getInfoAsync(target).catch(() => ({ exists: false }))).exists ? target : uri;
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(file, { mimeType: "application/pdf", dialogTitle: `طلب توريد #${r.request_no}`, UTI: "com.adobe.pdf" });
      else throw Error("المشاركة غير متاحة على هذا الجهاز");
    } catch (e) { setShareError((e as Error).message || "تعذّر إنشاء الملف"); }
  }
  async function shareWhatsApp(r: SupplyRequestRecord) {
    setShareError("");
    const text = supplyText(r);
    const url = "whatsapp://send?text=" + encodeURIComponent(text);
    try {
      if (native && (await Linking.canOpenURL(url))) await Linking.openURL(url);
      else await Share.share({ message: text });
    } catch { setShareError("تعذّرت المشاركة. حاول مجدداً."); }
  }
  async function send() {
    if(sending||readonly)return;
    setSendError("");setSending(true);
    let r: SupplyRequestRecord;
    try { r = await api.supplyRequest(requestId.current, items, note); }
    catch (e) { setSending(false);setSendError((e as Error).message || "تعذّر تسجيل الطلب. حاول مجدداً."); throw e; }
    setRecord(r);
    setPhase("sent");
    if (native) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    requestId.current = randomUUID();
    // The PDF follows at once on the phone: the share sheet opens with the file ready.
    if (native) void sharePdf(r);
  }

  const header = (
    <View style={[s.row, { gap: 8 }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="رجوع" onPress={onBack} style={s.iconButton}><Icon name="back" size={20} /></Pressable>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text accessibilityRole="header" style={s.pageTitle}>طلب من مسؤول التوريد</Text>
        {report && <Text numberOfLines={1} style={{ fontSize: 12, color: colors.muted }}>{report.warehouse} · المنخفض {report.low} قطع أو أقل</Text>}
      </View>
    </View>
  );

  if (phase === "sent" && record) {
    return (
      <ScrollView contentContainerStyle={s.content} testID="supply-sent">
        {header}
        <View style={{ alignItems: "center", gap: 10, paddingVertical: 8 }} accessibilityLiveRegion="polite">
          <StateGlyph meaning="done" size={64} />
          <Text accessibilityRole="header" style={[s.pageTitle, { textAlign: "center" }]}>سُجّل طلب التوريد #{record.request_no}</Text>
          <Text style={{ color: colors.muted, textAlign: "center" }}>وصل للإدارة في لوحة التحكم. شارك الملف مع مسؤول التوريد ليجهّز المناقلة.</Text>
        </View>
        <View style={{ borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, padding: 12, gap: 6 }}>
          <View style={[s.row, { justifyContent: "space-between" }]}>
            <Text style={{ fontWeight: "700" }}>{record.items.length} منتج · {record.items.reduce((a, i) => a + i.qty, 0)} قطعة</Text>
            <MeaningBadge label={requestStatus[record.status]} meaning="info" />
          </View>
          {record.urgent > 0 && <Text style={{ color: colors.red, fontWeight: "700", fontSize: 13 }}>منها {record.urgent} عاجلة لطلبات تنتظر</Text>}
          {record.items.slice(0, 6).map((i) => (
            <View key={i.product_id} style={[s.row, { gap: 6 }]}>
              <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: i.urgent ? colors.red : colors.muted }} />
              <Text style={{ flex: 1, fontSize: 13 }} numberOfLines={1}>{i.name}</Text>
              <Text style={{ fontSize: 13, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{i.qty}</Text>
            </View>
          ))}
          {record.items.length > 6 && <Text style={{ fontSize: 12, color: colors.muted }}>و{record.items.length - 6} غيرها في الملف</Text>}
        </View>
        {!!shareError && <Text accessibilityRole="alert" style={{ color: colors.red }}>{shareError}</Text>}
        <StateButton testID="supply-share-pdf" label="مشاركة ملف PDF" icon="share" doneLabel="جاهز" savingLabel="جارٍ إنشاء الملف…" onPress={() => sharePdf(record)} />
        <Button testID="supply-share-wa" label="إرسال عبر واتساب" icon="wa" outline onPress={() => void shareWhatsApp(record)} />
        <Button testID="supply-done" label="العودة" icon="back" outline onPress={onBack} />
      </ScrollView>
    );
  }

  const back=()=>{
    if(sending)return;
    if(scanning)scan(false);
    else if(review)showReview(false);
    else if(picker)openPicker(false);
    else onBack();
  };
  const title=review?"مراجعة التوريد":picker?"اختيار أصناف":"طلب من مسؤول التوريد";
  const footer=report&&!!report.rows.length&&!readonly&&<View style={{gap:5}}>
    {!!sendError&&review&&<Text accessibilityRole="alert" style={{color:colors.red}}>{sendError}</Text>}
    <Text testID="supply-selection" style={{fontSize:13,color:colors.muted,textAlign:"center"}}>
      {items.length?`المحدد ${items.length} منتج · ${pieces} قطعة`:"اختر المنتجات التي تطلبها"}
    </Text>
    {items.length>150&&<Text accessibilityRole="alert" style={{color:colors.red}}>الحدّ 150 صنفاً في الطلب الواحد</Text>}
    {review?<StateButton testID="supply-send" label="تسجيل الطلب وإنشاء PDF" icon="share" savingLabel="جارٍ التسجيل…" doneLabel="سُجّل"
        disabled={!items.length||items.length>150} onPress={send}/>
      :<Button testID="supply-review" icon="check" label={"مراجعة · "+items.length} disabled={!items.length||items.length>150}
        onPress={()=>{setSendError("");showReview(true)}}/>}
  </View>;
  return (
    <Modal visible transparent onRequestClose={back}>
      <Sheet edge key={title} title={title} onClose={back} closeDisabled={sending} testID="supply-screen" footer={footer}>
        {loading && !report ? (
          <View style={{ gap: 12 }} testID="supply-loading">
            <View style={[s.row, { gap: 8 }]}>{[0, 1, 2].map((i) => <View key={i} style={{ flex: 1 }}><SkeletonBlock height={58} radius={14} /></View>)}</View>
            <SkeletonList count={4} lines={2} amount={false} />
          </View>
        ) : error && !report ? (
          <View style={{ alignItems: "center", gap: 10, paddingVertical: 16 }}>
            <StateGlyph meaning="problem" size={48} />
            <Text style={{ textAlign: "center" }}>{error}</Text>
            <Button label="إعادة المحاولة" icon="refresh" outline onPress={() => void load()} />
          </View>
        ) : report && !report.rows.length ? (
          <View testID="supply-empty" style={{ alignItems: "center", gap: 10, paddingVertical: 20 }}>
            <StateGlyph meaning="done" size={56} />
            <Text style={{ fontWeight: "700" }}>مستودعك مكتمل</Text>
            <Text style={{ color: colors.muted, textAlign: "center" }}>لا منتجات منخفضة أو نافدة، ولا طلبات تنتظر مخزوناً.</Text>
          </View>
        ) : report && (
          <>
            {review?<View style={{gap:9}} pointerEvents={sending?"none":"auto"}>
              <Text style={{fontWeight:"700"}}>{report.warehouse} · {items.length} صنف</Text>
              {stale&&<Text style={{color:colors.warning}}>تغيّر المخزون منذ فتح التقرير. راجع الكميات قبل التسجيل.</Text>}
              {report.rows.filter(r=>picks[r.product_id]).map(r=>
                <View key={r.product_id} style={[s.row,{minHeight:50,borderBottomWidth:1,borderColor:colors.border}]}>
                  <View style={{flex:1,minWidth:0}}>
                    <Text style={{fontWeight:"700"}}>{r.name}</Text>
                    <Text style={s.muted}>متاح {r.available} · وارد {r.incoming}</Text>
                  </View>
                  <Text style={{fontWeight:"700",color:colors.primary}}>× {picks[r.product_id]}</Text>
                </View>)}
              {!!note&&<Text>{note}</Text>}
              <Button outline icon="edit" label="تعديل الاختيار" onPress={()=>{showReview(false);openPicker(true)}}/>
            </View>:picker||readonly?<View style={{gap:10}}>
              <Text style={s.muted}>{report.warehouse} · المنخفض {report.low} قطع أو أقل</Text>
              <View style={[s.row,{gap:6}]}>
                <TextInput value={search} onChangeText={text=>{setSearch(text);extend(30)}} accessibilityLabel="بحث في النواقص" placeholder="الصنف أو الباركود" placeholderTextColor={colors.muted} style={[s.input,{flex:1,minWidth:0}]}/>
                {!readonly&&<Button label="باركود" icon="scan" outline onPress={()=>scan(true)}/>}
              </View>
            <View style={[s.row, { gap: 5 }]}>
              <Stat testID="supply-stat-urgent" label="عاجل" value={report.counts.urgent} tone="danger" />
              <Stat label="نفد" value={report.counts.out} tone="warning" />
              <Stat label="منخفض" value={report.counts.low} tone="info" />
              <Stat label="طلبات تنتظر" value={report.counts.held_orders} tone="neutral" />
            </View>
            {report.counts.urgent > 0 && (
              <View style={[s.row, { gap: 8, backgroundColor: colors.dangerFill, borderRadius: 14, padding: 10 }]}>
                <Icon name="info" size={18} color={colors.red} />
                <Text style={{ flex: 1, fontSize: 13, color: colors.red, fontWeight: "700" }}>الصفوف المعلّمة «عاجل» عليها طلبات زبائن تنتظر. اخترناها لك مع كمية مقترحة.</Text>
              </View>
            )}
            <Segmented label="عرض المنتجات حسب الحالة" value={filter} onChange={v=>{setFilter(v);extend(30)}} maxInTrack={4} testID="supply-filter"
              options={[
                { key: "all", label: `الكل ${report.rows.length}` },
                { key: "urgent", label: `عاجل ${report.counts.urgent}` },
                { key: "out", label: `نفد ${report.counts.out}` },
                { key: "low", label: `منخفض ${report.counts.low}` },
              ]} />
            <View style={{ gap: 8 }}>
              {rows.slice(0,limit).map((r, i) => (
                <SupplyRowCard key={r.product_id} row={r} index={i} qty={picks[r.product_id]}
                  onToggle={() => { const next = { ...picks }; if (next[r.product_id] !== undefined) delete next[r.product_id]; else next[r.product_id] = Math.max(1, r.suggested); change(next); }}
                  onQty={(n) => change({ ...picks, [r.product_id]: n })}
                  onTransfer={r.transfer ? () => onTransfer(r.transfer!.id) : undefined} />
              ))}
              {!rows.length && <Text style={{ color: colors.muted, textAlign: "center", paddingVertical: 12 }}>لا منتجات في هذا التصنيف.</Text>}
            </View>
              {rows.length>limit&&<Button outline label={"عرض المزيد · "+(rows.length-limit)} onPress={()=>extend(limit+30)}/>}
            {!!report.requests.length && (
              <View style={{ gap: 6 }} testID="supply-history">
                <Text style={{ fontWeight: "700", color: colors.muted, fontSize: 13 }}>طلباتك الأخيرة</Text>
                {report.requests.map((q) => (
                  <View key={q.id} style={[s.row, { gap: 8, minHeight: 36 }]}>
                    <Text style={{ flex: 1, fontSize: 13 }}>#{q.request_no} · {q.items} منتج{q.urgent ? ` · ${q.urgent} عاجل` : ""}</Text>
                    <MeaningBadge label={requestStatus[q.status]} meaning={q.status === "fulfilled" ? "done" : q.status === "cancelled" ? "problem" : "info"} />
                  </View>
                ))}
              </View>
            )}
            </View>:<View style={{gap:10}}>
              <View style={[s.row,{gap:8,padding:10,borderRadius:12,backgroundColor:colors.soft}]}>
                <Icon name="info" size={16} color={colors.muted}/>
                <Text style={[s.muted,{flex:1}]}>راجع الكمية في الطريق والطلبات المفتوحة لتجنّب تكرار التوريد.</Text>
              </View>
              {stale&&<Text accessibilityRole="alert" style={{color:colors.warning}}>تغيّر المخزون. أعد الاقتراح لمراجعة الكميات.</Text>}
              <StateButton label="اقتراح نواقص لا يغطّيها الوارد" icon="sparkle" outline savingLabel="مراجعة الاستهلاك والوارد…" doneLabel="تمت المراجعة" onPress={suggest}/>
              {(!!why||projection===null)&&<Text accessibilityRole="alert" style={{color:colors.red}}>{why||"بيانات غير مكتملة. لم تُعدّل الكميات."}</Text>}
              {projection&&<View style={[s.card,{gap:7,padding:10}]}>
                <Segmented label="أيام التغطية" value={days} onChange={value=>{setDays(value);setBatch(0)}} options={[{key:"3",label:"3 أيام"},{key:"7",label:"7 أيام"}]}/>
                <Text style={s.muted}>صافي المبيعات في 14 يوماً كاملة. الهدف يغطي المدة أو يتجاوز حدّ الانخفاض بقطعة، أيّهما أكبر. نضيف طلبات الانتظار ونطرح المتاح والوارد والطلبات المفتوحة.</Text>
                {batch.map(p=><View key={p.row.product_id}>
                  <Text style={{fontWeight:"700"}}>{p.row.name} · اطلب {p.qty}</Text>
                  <Text style={s.muted}>صافي البيع {p.sold} · الهدف {p.target} · انتظار {p.row.pending_qty} · متاح {p.row.available} · وارد {p.row.incoming} · مفتوح {p.requested}</Text>
                </View>)}
                {uncovered.length>5&&<View style={[s.row,{gap:6}]}>
                  <Button outline label="السابق" disabled={!batchIndex} onPress={()=>setBatch(batchIndex-5)}/>
                  <Text style={{flex:1,textAlign:"center"}}>{batchIndex+1}–{batchIndex+batch.length} من {uncovered.length}</Text>
                  <Button outline label="التالي" disabled={batchIndex+5>=uncovered.length} onPress={()=>setBatch(batchIndex+5)}/>
                </View>}
                {batch.length?<Button label={"استبدال التحديد بهذه المقترحات · "+batch.length} icon="check"
                  disabled={batch.some(p=>p.qty>100000)}
                  onPress={()=>{change(Object.fromEntries(batch.map(p=>[p.row.product_id,p.qty])));showSuggestions(undefined);showReview(true)}}/>
                  :<Text>لا نقص إضافي متوقع في أصناف التقرير. لم نغيّر اختيارك.</Text>}
                <Button outline label="إبقاء اختياري" onPress={()=>showSuggestions(undefined)}/>
              </View>}
              <View style={[s.row,{gap:8}]}>
                <Button style={{flex:1}} outline testID="supply-open-picker" label="اختيار أصناف" icon="plus" onPress={()=>openPicker(true)}/>
                <Button style={{flex:1}} outline label="باركود" icon="scan" onPress={()=>scan(true)}/>
              </View>
            </View>}
            {!review&&!readonly&&<>
              <Text style={s.muted}>ملاحظة اختيارية</Text>
            <TextInput accessibilityLabel="ملاحظة لمسؤول التوريد"  placeholderTextColor={colors.muted}
              value={note} onChangeText={(t) => { setNote(t.slice(0, 500)); requestId.current = randomUUID(); }} multiline maxLength={500}
              style={[s.input, { minHeight: 50, textAlignVertical: "top", paddingTop: 10 }]} />
            </>}
          </>
        )}
      </Sheet>
      {scanning&&!readonly&&<BarcodeScanner title="أضف صنفاً للتوريد" hint="كل قراءة تضيف قطعة واحدة إلى طلب التوريد." onCode={scanProduct} onClose={()=>scan(false)}/>}
    </Modal>
  );
}
