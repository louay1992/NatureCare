import { useLiveRevision } from "../services/liveBus";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pull } from "./motion";
import { BackHandler, Image, Pressable, ScrollView, TextInput, useWindowDimensions, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { api } from "../services/api";
import { vault } from "../services/vault";
import {
  digits, inventoryDate, invoicePayload, invoiceStatusLabels, selfInvoiceSource,
  type InvoiceDraft, type InvoiceProduct, type StockInvoice, type StockInvoiceDetails,
} from "../domain/inventory";
import { Button, Card, Empty, Icon, RtlStrip, Sheet, Text, useTheme } from "./primitives";
import type { CatalogProduct } from "../domain/types";
import { ListLoading } from "./Loading";
import { BarcodeScanner, type ScanOutcome } from "./BarcodeScanner";
import { normalizeBarcode } from "../domain/stock";

const SIZE = 50;
const message = (e: unknown) => e instanceof Error ? e.message : "تعذر إكمال العملية. حاول مجدداً.";
const originLabel = (invoice: StockInvoice) =>
  invoice.submitted_by_admin ? "من الإدارة" : "أرسلتها أنت";
// A self invoice has no supplier to show; older ones the captain typed keep their source.
const sourceLabel = (invoice: StockInvoice) =>
  invoice.source === selfInvoiceSource ? invoice.received_on : invoice.source + " · " + invoice.received_on;
const invoiceTitle = (invoice: StockInvoice) =>
  invoice.invoice_no ? "فاتورة #" + invoice.invoice_no : "فاتورة " + invoice.reference;

export function StockInvoices({ owner, warehouse, readonly, header, stamp }: {
  owner: string; warehouse: string; readonly: boolean; header?: React.ReactNode; stamp?: number;
}) {
  const { colors, s } = useTheme();
  const [result, setResult] = useState<{ rows: StockInvoice[]; total: number; offset: number }>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState<InvoiceDraft>();
  const [detail, setDetail] = useState<StockInvoiceDetails>();
  const [opening, setOpening] = useState(false);
  const [notice, setNotice] = useState("");
  const version = useRef(0);
  const submitting = useRef(false);
  const cancelRead = useCallback(()=>{version.current++;},[]);
  const draftKey = "private:" + owner + ":stock-invoice:" + warehouse;
  const loaded = useCallback(async (offset=0) => {
    const revision = ++version.current;
    setLoading(true);
    setError("");
    try {
      const next = await api.stockInvoices(offset);
      if (revision===version.current) setResult({...next,offset});
    } catch (e) {
      if (revision===version.current) setError(message(e));
    } finally {
      if (revision===version.current) setLoading(false);
    }
  },[]);
  useEffect(() => {
    let active = true;
    if (!readonly) queueMicrotask(() => { if (active) void loaded(); });
    return () => { active=false; cancelRead(); };
  },[loaded,readonly,cancelRead]);
  // The header's refresh reloads this list too, at the page the captain is on.
  const liveTick=useLiveRevision("invoices",!readonly);
  const freshness=String(stamp)+":"+liveTick;
  const offset=useRef(0), stamped=useRef(freshness);
  useEffect(()=>{offset.current=result?.offset??0;},[result]);
  useEffect(()=>{
    if(stamped.current===freshness)return;
    stamped.current=freshness;
    if(!readonly)queueMicrotask(()=>void loaded(offset.current));
  },[freshness,readonly,loaded]);
  useEffect(()=>{
    if(!draft&&!detail)return;
    const backHandler=BackHandler.addEventListener("hardwareBackPress",()=>{
      if(!submitting.current){setDraft(undefined);setDetail(undefined);}
      return true;
    });
    return ()=>backHandler.remove();
  },[draft,detail]);

  async function start() {
    if (opening || readonly) return;
    setOpening(true);
    try {
      setDraft(await vault.get<InvoiceDraft>(draftKey) || {
        id:randomUUID(), reference:"", source:"", receivedOn:inventoryDate(), note:"", items:[],
      });
    } catch(e) { setError(message(e)); }
    finally { setOpening(false); }
  }
  async function show(id: string) {
    if (opening || readonly) return;
    setOpening(true);
    try { setDetail(await api.stockInvoice(id)); }
    catch(e) { setError(message(e)); }
    finally { setOpening(false); }
  }
  return <View style={{flex:1}} testID="stock-invoice-screen">
    <Pull refresh={readonly?undefined:{refreshing:loading&&!!result,onRefresh:()=>void loaded(result?.offset)}}>
    <ScrollView contentContainerStyle={s.content}>
    {header}
    <Card style={{gap:10}}>
      <Text style={s.heading}>فواتير المنتجات</Text>
      <Text style={s.muted}>أضف بضاعة وصلت إلى مستودعك. يظهر أثرها في الجرد بعد اعتماد الإدارة.</Text>
      <Button label="إضافة فاتورة منتجات" disabled={readonly||opening} onPress={()=>void start()} />
    </Card>
    {notice?<Text accessibilityLiveRegion="polite" style={{color:colors.green}}>{notice}</Text>:null}
    {readonly ? <Text style={s.muted}>اتصل بالإنترنت لعرض الفواتير أو إرسالها.</Text> :
      <>
        {!!error&&<Text accessibilityRole="alert" style={{color:colors.red}}>{error}</Text>}
        <Text style={s.heading}>فواتيري</Text>
        {loading&&!result?<ListLoading label="جارٍ تحميل الفواتير" />:null}
        {!loading&&!error&&!result?.rows.length?<Empty title="لا توجد فواتير بعد" detail="تظهر هنا فواتيرك وفواتير الإدارة لمستودعك." />:null}
        {result?.rows.map(row=><Card key={row.id} style={{gap:6}}>
          <View style={s.row}><Text style={[s.heading,{flex:1}]}>{invoiceTitle(row)}</Text>
            <Text style={{color:row.status==="approved"?colors.green:row.status==="rejected"?colors.red:colors.warning}}>{invoiceStatusLabels[row.status]}</Text></View>
          <Text style={s.muted}>{originLabel(row)} · {row.warehouse_name} · {row.lines} صنف</Text>
          {!!row.invoice_no&&<Text style={s.muted}>مرجع الفاتورة {row.reference}</Text>}
          <Text style={s.muted}>{sourceLabel(row)}</Text>
          {!!row.decision_note&&<Text>سبب الرفض: {row.decision_note}</Text>}
          <Button label="تفاصيل الفاتورة" outline disabled={opening} onPress={()=>void show(row.id)} />
        </Card>)}
        {!!result&&result.total>SIZE&&<View style={s.row}>
          <Button label="السابق" outline disabled={loading||result.offset===0}
            onPress={()=>void loaded(Math.max(0,result.offset-SIZE))} />
          <Text style={s.muted}>{Math.min(result.total,result.offset+SIZE)} / {result.total}</Text>
          <Button label="التالي" outline disabled={loading||result.offset+SIZE>=result.total}
            onPress={()=>void loaded(result.offset+SIZE)} />
        </View>}
      </>}
    </ScrollView>
    </Pull>
    {draft&&<InvoiceForm initial={draft} warehouse={warehouse} draftKey={draftKey} readonly={readonly}
      setBusyState={value=>{submitting.current=value;}}
      close={()=>setDraft(undefined)} saved={(reference,sent)=>{
        setDraft(undefined);
        setNotice(sent?"أُرسلت الفاتورة "+reference+" للمراجعة.":"حُفظت مسودة الفاتورة.");
        if(sent)void loaded();
      }} />}
    {detail&&<Sheet title={invoiceTitle(detail)} onClose={()=>setDetail(undefined)}>
      <Text style={s.heading}>{invoiceStatusLabels[detail.status]}</Text>
      <Text style={s.muted}>{originLabel(detail)}</Text>
      {!!detail.invoice_no&&<Text style={s.muted}>مرجع الفاتورة {detail.reference}</Text>}
      <Text style={s.muted}>{detail.warehouse_name} · {sourceLabel(detail)}</Text>
      {detail.items.map(item=><View key={item.product_id} style={s.row}>
        <Text style={{flex:1}}>{item.name}</Text><Text>{item.qty} قطعة</Text>
      </View>)}
      {!!detail.note&&<Text>{detail.note}</Text>}
      {!!detail.decision_note&&<Text style={{color:colors.red}}>سبب الرفض: {detail.decision_note}</Text>}
    </Sheet>}
  </View>;
}

function InvoiceForm({ initial, warehouse, draftKey, readonly, close, saved, setBusyState }: {
  initial: InvoiceDraft; warehouse: string; draftKey: string; readonly: boolean;
  close: () => void; saved: (reference: string, sent: boolean) => void;
  setBusyState: (value: boolean) => void;
}) {
  const { colors, s } = useTheme();
  const { width } = useWindowDimensions();
  const [form, setForm] = useState(initial);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [catalog, setCatalog] = useState<CatalogProduct[] | null>(null);
  const [catalogError, setCatalogError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const inFlight = useRef(false);
  const formRef = useRef(form);
  useEffect(() => { formRef.current = form; }, [form]);
  // The captain picks what arrived from the product gallery, by picture as much as by name (owner, 3.3.0).
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const rows = await api.catalog();
        if (active) { setCatalog(rows); setCatalogError(""); }
      } catch (e) {
        if (active) setCatalogError(message(e));
      }
    })();
    return () => { active = false; };
  }, [attempt]);
  const categories = useMemo(() => [...new Set((catalog || []).map(p => p.category).filter(Boolean) as string[])], [catalog]);
  const q = digits(query.trim()).toLowerCase();
  const typedCode = normalizeBarcode(q);
  const matches = (catalog || []).filter(p => (!category || p.category === category)
    && (!q || p.name.toLowerCase().includes(q) || (p.code || "").toLowerCase().includes(q)
      || (!!typedCode && (p.barcode || "").toLowerCase().includes(typedCode))));
  const shown = matches.slice(0, 60);
  const columns = width >= 600 ? 4 : 3;
  const tile = Math.floor((Math.min(width - 24, 760) - 32 - 10 * (columns - 1)) / columns);
  const count = (id: string) => Number(form.items.find(line => line.id === id)?.quantity || 0);
  const pieces = form.items.reduce((n, line) => n + (Number(line.quantity) || 0), 0);
  function setQuantity(product: InvoiceProduct, quantity: string) {
    setForm(old => {
      const has = old.items.some(line => line.id === product.id);
      if (!has) return old.items.length >= 200 ? old : { ...old, items: [...old.items, { ...product, quantity }] };
      return { ...old, items: old.items.map(line => line.id === product.id ? { ...line, quantity } : line) };
    });
  }
  function add(p: CatalogProduct) {
    setQuantity({ id: p.id, name: p.name, code: p.code || "", image: p.image ?? null, category: p.category ?? null },
      String(Math.min(2147483647, count(p.id) + 1)));
  }
  function step(id: string, delta: number) {
    setForm(old => ({ ...old, items: old.items.flatMap(line => {
      if (line.id !== id) return [line];
      const next = (Number(line.quantity) || 0) + delta;
      return next < 1 ? [] : [{ ...line, quantity: String(next) }];
    }) }));
  }
  // Scanning adds one piece of the product per read and keeps the camera open for the next pack.
  async function scanned(code: string): Promise<ScanOutcome> {
    if (!catalog) return { kind: "missing", title: "المعرض لم يُحمَّل بعد", detail: catalogError || "انتظر لحظة ثم امسح مرة أخرى." };
    const p = catalog.find(x => x.barcode === code);
    if (!p) return { kind: "missing", title: "لا منتج بهذا الباركود", detail: "تأكد من الرقم أو اختر المنتج من المعرض." };
    const current = Number(formRef.current.items.find(line => line.id === p.id)?.quantity || 0);
    if (!current && formRef.current.items.length >= 200) return { kind: "missing", title: "الفاتورة ممتلئة", detail: "الحد 200 صنف في الفاتورة الواحدة." };
    add(p);
    return { kind: "added", title: "أُضيف " + p.name, detail: "المختار الآن " + (current + 1) + " · امسح المنتج التالي" };
  }
  async function save(send: boolean) {
    if(inFlight.current||(send&&readonly))return;
    inFlight.current=true;
    setBusyState(true);
    setBusy(true);
    setError("");
    try {
      const payload = send ? invoicePayload(form,warehouse) : null;
      await vault.set(draftKey,form);
      if(payload){
        await api.submitStockInvoice(payload);
        await vault.remove(draftKey).catch(()=>{});
      }
      saved(payload?.p_reference ?? "",send);
    } catch(e) { setError(message(e)); }
    finally { inFlight.current=false; setBusyState(false); setBusy(false); }
  }
  const thumb = (image: string | null | undefined, name: string, size: number) => (
    <View style={{ width: size, height: size, borderRadius: 12, overflow: "hidden", backgroundColor: colors.soft }}>
      {image ? <Image source={{ uri: image }} style={{ width: size, height: size }} resizeMode="cover" accessibilityIgnoresInvertColors />
        : <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ fontWeight: "700", color: colors.primary, fontSize: size / 3 }}>{name.slice(0, 1)}</Text>
        </View>}
    </View>
  );
  const footer = <>
    {!!error&&<Text accessibilityRole="alert" style={{color:colors.red}}>{error}</Text>}
    <Text testID="invoice-summary" style={s.muted}>
      {form.items.length ? form.items.length + " صنف · " + pieces + " قطعة" : "لم تختر منتجات بعد"}
    </Text>
    <View style={[s.row,{gap:10}]}>
      <View style={{flex:1}}><Button label="إرسال للإدارة للمراجعة" disabled={busy||readonly||!form.items.length} onPress={()=>void save(true)} /></View>
      <Button label="مسودة" outline disabled={busy} onPress={()=>void save(false)} />
    </View>
  </>;
  return <>
  <Sheet title="إضافة فاتورة منتجات" onClose={close} closeDisabled={busy} footer={footer}>
    <Text style={s.muted}>اختر من المعرض ما وصلك من بضاعة وحدّد عدده. تُرسل الفاتورة باسمك وتعتمدها الإدارة.</Text>
    {form.items.length>0&&<View style={{gap:8}} testID="invoice-lines">
      <Text style={s.heading}>المختارة · {form.items.length}</Text>
      {form.items.map(item=><View key={item.id} style={[s.row,{gap:10}]}>
        {thumb(item.image,item.name,44)}
        <Text style={{flex:1,minWidth:0}} numberOfLines={2}>{item.name}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={"إنقاص "+item.name} disabled={busy}
          onPress={()=>step(item.id,-1)} style={[s.iconButton,{width:44,height:44}]}>
          <Icon name={Number(item.quantity)>1?"minus":"x"} size={18} />
        </Pressable>
        <TextInput style={[s.input,{width:64,textAlign:"center",paddingHorizontal:6}]} accessibilityLabel={"كمية "+item.name}
          keyboardType="number-pad" value={item.quantity} editable={!busy} selectTextOnFocus
          onChangeText={text=>setQuantity(item,digits(text).replace(/\D/g,"").slice(0,9))}/>
        <Pressable accessibilityRole="button" accessibilityLabel={"زيادة "+item.name} disabled={busy}
          onPress={()=>step(item.id,1)} style={[s.iconButton,{width:44,height:44}]}>
          <Icon name="plus" size={18} />
        </Pressable>
      </View>)}
    </View>}
    <View style={[s.row,{gap:10}]}>
      <TextInput accessibilityLabel="بحث عن منتج" placeholder="ابحث بالاسم أو الرمز أو الباركود"
        placeholderTextColor={colors.muted} style={[s.input,{flex:1,minWidth:0}]} value={query} maxLength={120}
        editable={!busy&&!readonly} onChangeText={setQuery}/>
      <Pressable accessibilityRole="button" accessibilityLabel="مسح باركود" testID="invoice-scan" disabled={busy||readonly}
        onPress={()=>setScanning(true)}
        style={({pressed})=>[s.iconButton,{width:52,height:52,borderRadius:16,backgroundColor:pressed?colors.border:colors.soft,
          transform:[{scale:pressed?0.94:1}],opacity:busy||readonly?0.45:1}]}>
        <Icon name="scan" size={24} color={colors.action} />
      </Pressable>
    </View>
    {categories.length>1&&<RtlStrip fade={colors.card} contentContainerStyle={[s.row,{paddingBottom:2}]}>
      {[null,...categories].map(c=><Pressable key={c||"all"} accessibilityRole="radio" accessibilityState={{checked:category===c}}
        onPress={()=>setCategory(c)}
        style={[s.chip,{backgroundColor:category===c?colors.action:colors.card}]}>
        <Text style={{color:category===c?"#fff":colors.text,fontSize:14}}>{c||"الكل"}</Text>
      </Pressable>)}
    </RtlStrip>}
    {!catalog&&!catalogError&&<ListLoading label="جارٍ تحميل المعرض" count={3} lines={1} amount={false} />}
    {!!catalogError&&<View style={{gap:8}}>
      <Text accessibilityRole="alert" style={{color:colors.red}}>{catalogError}</Text>
      <Button label="إعادة المحاولة" outline onPress={()=>{setCatalogError("");setAttempt(n=>n+1);}} />
    </View>}
    {!!catalog&&!matches.length&&<Text style={s.muted}>لا يوجد منتج مطابق.</Text>}
    <View testID="invoice-gallery" style={{flexDirection:"row-reverse",flexWrap:"wrap",gap:10}}>
      {shown.map(p=>{
        const n=count(p.id);
        return <Pressable key={p.id} accessibilityRole="button"
          accessibilityLabel={n?p.name+"، المختار "+n+"، أضف قطعة":"إضافة "+p.name}
          disabled={busy||readonly||(!n&&form.items.length>=200)} onPress={()=>add(p)}
          style={({pressed})=>({width:tile,gap:6,padding:6,borderRadius:16,borderWidth:n?2:1,
            borderColor:n?colors.action:colors.border,backgroundColor:pressed?colors.soft:colors.card,
            transform:[{scale:pressed?0.97:1}]})}>
          {thumb(p.image,p.name,tile-14)}
          <Text numberOfLines={2} style={{fontSize:13,lineHeight:20,textAlign:"center"}}>{p.name}</Text>
          {n>0&&<View style={{position:"absolute",top:4,left:4,minWidth:26,height:26,borderRadius:13,paddingHorizontal:6,
            backgroundColor:colors.action,alignItems:"center",justifyContent:"center"}}>
            <Text style={{color:"#fff",fontWeight:"700",fontSize:13,lineHeight:20}}>{n}</Text>
          </View>}
        </Pressable>;
      })}
    </View>
    {matches.length>shown.length&&<Text style={s.muted}>يظهر {shown.length} من {matches.length}. اكتب في البحث أو اختر تصنيفاً لتصل للباقي.</Text>}
  </Sheet>
  {/* Over the form, not inside its scroll: the scanner is its own window and the form waits underneath. */}
  {scanning&&<BarcodeScanner title="إضافة بالباركود" hint="كل مسح يضيف قطعة من المنتج إلى الفاتورة." onCode={scanned} onClose={()=>setScanning(false)} />}
  </>;
}
