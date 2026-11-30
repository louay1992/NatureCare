import React, { useCallback, useEffect, useRef, useState } from "react";
import { Pull } from "./motion";
import { BackHandler, ScrollView, TextInput, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { api } from "../services/api";
import { vault } from "../services/vault";
import {
  digits, inventoryDate, invoicePayload, invoiceStatusLabels,
  type InvoiceDraft, type InvoiceProduct, type StockInvoice, type StockInvoiceDetails,
} from "../domain/inventory";
import { Button, Card, Empty, Sheet, Text, useTheme } from "./primitives";

const SIZE = 50;
const message = (e: unknown) => e instanceof Error ? e.message : "تعذر إكمال العملية. حاول مجدداً.";
const originLabel = (invoice: StockInvoice) =>
  invoice.submitted_by_admin ? "من الإدارة" : "أرسلتها أنت";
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
  const offset=useRef(0), stamped=useRef(stamp);
  useEffect(()=>{offset.current=result?.offset??0;},[result]);
  useEffect(()=>{
    if(stamped.current===stamp)return;
    stamped.current=stamp;
    if(!readonly)queueMicrotask(()=>void loaded(offset.current));
  },[stamp,readonly,loaded]);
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
        {loading&&!result?<Text style={s.muted}>جارٍ تحميل الفواتير…</Text>:null}
        {!loading&&!error&&!result?.rows.length?<Empty title="لا توجد فواتير بعد" detail="تظهر هنا فواتيرك وفواتير الإدارة لمستودعك." />:null}
        {result?.rows.map(row=><Card key={row.id} style={{gap:6}}>
          <View style={s.row}><Text style={[s.heading,{flex:1}]}>{invoiceTitle(row)}</Text>
            <Text style={{color:row.status==="approved"?colors.green:row.status==="rejected"?colors.red:colors.warning}}>{invoiceStatusLabels[row.status]}</Text></View>
          <Text style={s.muted}>{originLabel(row)} · {row.warehouse_name} · {row.lines} صنف</Text>
          {!!row.invoice_no&&<Text style={s.muted}>مرجع الفاتورة {row.reference}</Text>}
          <Text style={s.muted}>{row.source} · {row.received_on}</Text>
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
      <Text style={s.muted}>{detail.warehouse_name} · {detail.source} · {detail.received_on}</Text>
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
  const [form, setForm] = useState(initial);
  const [query, setQuery] = useState("");
  const [products, setProducts] = useState<InvoiceProduct[]>([]);
  const [error, setError] = useState("");
  const [searchError, setSearchError] = useState("");
  const [searching, setSearching] = useState(false);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const canSearch = !readonly && query.trim().length >= 2;
  function changeSearch(next: string) {
    setQuery(next);
    setProducts([]);
    setSearchError("");
    setSearching(next.trim().length >= 2);
  }
  useEffect(() => {
    let active=true;
    if(!canSearch)return;
    const t=setTimeout(async()=>{
      if(!active)return;
      setSearching(true);
      setSearchError("");
      try {
        const rows=await api.inventoryInvoiceProducts(query.trim());
        if(active)setProducts(rows);
      } catch(e) {
        if(active){setProducts([]);setSearchError(message(e));}
      } finally {
        if(active)setSearching(false);
      }
    },240);
    return ()=>{active=false;clearTimeout(t);};
  },[query,canSearch]);
  const field = (key: "reference"|"source"|"receivedOn"|"note", title: string, maxLength: number) => (
    <View>
      <Text>{title}</Text>
      <TextInput accessibilityLabel={title} style={s.input} maxLength={maxLength}
        value={form[key]} editable={!busy}
        placeholder={key==="receivedOn"?"YYYY-MM-DD":undefined} placeholderTextColor={colors.muted}
        autoCapitalize="none"
        onChangeText={text=>setForm(old=>({...old,[key]:key==="receivedOn"?digits(text):text}))} />
    </View>
  );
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
      saved(form.reference.trim(),send);
    } catch(e) { setError(message(e)); }
    finally { inFlight.current=false; setBusyState(false); setBusy(false); }
  }
  return <Sheet title="إضافة فاتورة منتجات" onClose={close} closeDisabled={busy}>
    {field("reference","مرجع الفاتورة",60)}
    {field("source","مصدر البضاعة",100)}
    {field("receivedOn","تاريخ الاستلام",10)}
    {field("note","ملاحظة اختيارية",500)}
    <Text style={s.heading}>البنود · {form.items.length}</Text>
    {form.items.map(item=><Card key={item.id} style={{gap:8}}>
      <Text>{item.name}</Text>
      <View style={s.row}><TextInput style={[s.input,{flex:1}]} accessibilityLabel={"كمية "+item.name}
        keyboardType="number-pad" value={item.quantity} editable={!busy}
        onChangeText={text=>setForm(old=>({...old,items:old.items.map(line=>line.id===item.id?
          {...line,quantity:digits(text).slice(0,12)}:line)}))}/>
        <Button label="إزالة" outline disabled={busy}
          onPress={()=>setForm(old=>({...old,items:old.items.filter(line=>line.id!==item.id)}))}/></View>
    </Card>)}
    <TextInput accessibilityLabel="بحث عن منتج" placeholder="اكتب حرفين من الاسم أو الرمز"
      placeholderTextColor={colors.muted} style={s.input} value={query} maxLength={120}
      editable={!busy&&!readonly} onChangeText={changeSearch}/>
    {canSearch&&searching?<Text style={s.muted}>جارٍ البحث…</Text>:null}
    {canSearch&&!!searchError&&<Text accessibilityRole="alert" style={{color:colors.red}}>{searchError}</Text>}
    {canSearch&&!searching&&!searchError&&!products.length&&<Text style={s.muted}>لا يوجد منتج مطابق.</Text>}
    {canSearch&&products.filter(p=>!form.items.some(item=>item.id===p.id)).map(p=><Button key={p.id}
      label={"إضافة "+p.name} outline disabled={busy||form.items.length>=200||readonly}
      onPress={()=>{
        setForm(old=>old.items.some(line=>line.id===p.id)?old:{...old,items:[...old.items,{...p,quantity:"1"}]});
        changeSearch("");
      }} />)}
    {!!error&&<Text accessibilityRole="alert" style={{color:colors.red}}>{error}</Text>}
    <Button label="إرسال للإدارة للمراجعة" disabled={busy||readonly} onPress={()=>void save(true)} />
    <Button label="حفظ كمسودة" outline disabled={busy} onPress={()=>void save(false)} />
  </Sheet>;
}
