import { useLiveRevision } from "../services/liveBus";
import React, { useCallback, useContext, useEffect, useRef, useState } from "react";
import { Pull } from "./motion";
import { BackHandler, ScrollView, TextInput, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { api } from "../services/api";
import { receiptFields, receiptPayload, transferLabels, type ReceiptDraft, type TransferRow, type TransferDetails } from "../domain/transfers";
import { Button, Card, Empty, Sheet, Text, UiContext, useTheme } from "./primitives";
import { HoldToConfirm } from "./DeliveryConfirm";
import { ListLoading } from "./Loading";

const pageSize = 50;
const errorMessage = (e: unknown) => e instanceof Error ? e.message : "تعذّر إكمال العملية. حاول مجدداً.";
const title = (t: TransferRow | TransferDetails) => `مناقلة #${t.transfer_no}`;
const time = (value:string) => new Date(value).toLocaleString("ar-SY-u-nu-latn",{timeZone:"Asia/Damascus",dateStyle:"short",timeStyle:"short"});

export function StockTransfers({ readonly, header, onStockChanged, stamp, initialId }: {
  readonly:boolean; header?: React.ReactNode; onStockChanged:()=>void; stamp?: number;
  /** Opens this transfer at once (a held order's «استلام المناقلة»). */
  initialId?: string;
}) {
  const { colors,s } = useTheme();
  const [page,setPage] = useState<{rows:TransferRow[];total:number;offset:number}>();
  const [detail,setDetail] = useState<TransferDetails>();
  const [editing,setEditing] = useState(false);
  const [loading,setLoading] = useState(true);
  const [opening,setOpening] = useState(false);
  const [error,setError] = useState("");
  const [detailError,setDetailError] = useState("");
  const [notice,setNotice] = useState("");
  const request = useRef(0), receiptInFlight = useRef(false);
  const cancelRead = useCallback(()=>{request.current++;},[]);

  const load = useCallback(async(offset=0)=>{
    const attempt=++request.current;
    setLoading(true);
    setError("");
    try {
      const result=await api.stockTransfers(offset);
      if(attempt===request.current)setPage({...result,offset});
    } catch(e){if(attempt===request.current)setError(errorMessage(e));}
    finally{if(attempt===request.current)setLoading(false);}
  },[]);
  useEffect(()=>{
    let active=true;
    if(!readonly)queueMicrotask(()=>{if(active)void load();});
    return ()=>{active=false;cancelRead();};
  },[load,readonly,cancelRead]);
  // The header's refresh reloads this list too, at the page the captain is on.
  const liveTick=useLiveRevision("transfers",!readonly);
  const freshness=String(stamp)+":"+liveTick;
  const offset=useRef(0), stamped=useRef(freshness);
  useEffect(()=>{offset.current=page?.offset??0;},[page]);
  useEffect(()=>{
    if(stamped.current===freshness)return;
    stamped.current=freshness;
    if(!readonly)queueMicrotask(()=>void load(offset.current));
  },[freshness,readonly,load]);
  useEffect(()=>{
    if(!detail)return;
    const handler=BackHandler.addEventListener("hardwareBackPress",()=>{
      if(!receiptInFlight.current&&!opening){
        if(editing)setEditing(false);
        else setDetail(undefined);
      }
      return true;
    });
    return ()=>handler.remove();
  },[detail,editing,opening]);

  const opened=useRef(false);
  useEffect(()=>{
    if(!initialId||opened.current||readonly)return;
    opened.current=true;
    queueMicrotask(()=>void open(initialId));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[initialId,readonly]);
  async function open(id:string,alreadyOpen=false){
    if(opening||readonly)return;
    setOpening(true);
    setDetailError("");
    if(!alreadyOpen){setError("");setNotice("");}
    try{
      setDetail(await api.stockTransfer(id));
      setEditing(false);
    }catch(e){
      if(alreadyOpen)setDetailError(errorMessage(e));else setError(errorMessage(e));
    }finally{setOpening(false);}
  }

  return <View style={{flex:1}} testID="stock-transfers-screen">
    <Pull refresh={readonly?undefined:{refreshing:loading&&!!page,onRefresh:()=>void load(page?.offset)}}>
    <ScrollView contentContainerStyle={s.content}>
      {header}
      <Card style={{gap:8}}><Text style={s.heading}>المناقلات الواردة</Text>
        <Text style={s.muted}>الشحنات المرسلة إلى مستودعك وإيصالات استلامها.</Text></Card>
      {readonly?<Text style={s.muted}>اتصل بالإنترنت لعرض المناقلات وتأكيد الاستلام.</Text>:
        <>
          {!!error&&<Text accessibilityRole="alert" style={{color:colors.red}}>{error}</Text>}
          {loading&&!page?<ListLoading label="جارٍ تحميل المناقلات" />:null}
          {!error&&!loading&&!page?.rows.length?<Empty title="لا توجد مناقلات واردة" detail="تظهر هنا الشحنات المسندة إليك بعد خروجها من المستودع الرئيسي." />:null}
          {page?.rows.map(t=><Card style={{gap:8}} key={t.id}>
            <Text style={s.heading}>{title(t)}</Text>
            <Text>{transferLabels[t.status]} · {t.source_name} ← {t.destination_name}</Text>
            <Text style={s.muted}>في الطريق {t.remaining} · الفروقات المفتوحة {t.differences}</Text>
            <Text style={s.muted}>مرجع الشحن {t.shipping_reference}</Text>
            <Button label={`تفاصيل مناقلة ${t.transfer_no}`} onPress={()=>void open(t.id)} disabled={opening} outline />
          </Card>)}
          {page&&page.total>pageSize?<View style={s.row}>
            <Button label="السابق" outline disabled={loading||page.offset===0} onPress={()=>void load(page.offset-pageSize)} />
            <Text>{Math.min(page.total,page.offset+pageSize)} / {page.total}</Text>
            <Button label="التالي" outline disabled={loading||page.offset+pageSize>=page.total} onPress={()=>void load(page.offset+pageSize)} />
          </View>:null}
        </>}
    </ScrollView>
    </Pull>
    {detail&&editing?<ReceiptForm key={detail.id+":"+detail.revision} transfer={detail} readonly={readonly}
      setBusy={value=>{receiptInFlight.current=value;}} close={()=>setEditing(false)} saved={()=>{
        setNotice("حُفظ الاستلام وحُدّث مخزون القطع السليمة.");
        setEditing(false);
        void open(detail.id,true);
        void load();
        onStockChanged();
      }} />:null}
    {detail&&!editing?<Sheet title={title(detail)} onClose={()=>setDetail(undefined)} closeDisabled={opening}>
      <Text style={s.heading}>{transferLabels[detail.status]}</Text>
      <Text>{detail.source_name} ← {detail.destination_name}</Text>
      <Text>مرجع الشحن {detail.shipping_reference}</Text>
      <Text style={s.muted}>المرسل {detail.dispatched_by} · {time(detail.dispatched_at)}</Text>
      {!!detail.note&&<Text>{detail.note}</Text>}
      {!!notice&&<Text accessibilityLiveRegion="polite" style={{color:colors.green}}>{notice}</Text>}
      {!!detailError&&<Text accessibilityRole="alert" style={{color:colors.red}}>{detailError}</Text>}
      {detail.status!=="completed"?<Button label="تسجيل الاستلام" onPress={()=>setEditing(true)} disabled={opening||readonly} />:null}
      <Button label="تحديث التفاصيل" outline onPress={()=>void open(detail.id,true)} disabled={opening||readonly} />
      {detail.items.filter(i=>i.shipped>0).map(i=><Card style={{gap:4}} key={i.product_id}>
        <Text style={s.heading}>{i.name}</Text>
        <Text>مشحون {i.shipped} · سليم {i.received} · في الطريق {i.remaining}</Text>
        <Text style={s.muted}>تالف {i.damaged} · ناقص {i.missing} · زائد {i.excess}</Text>
        {i.returned||i.written_off?<Text style={s.muted}>معاد {i.returned} · مشطوب {i.written_off}</Text>:null}
      </Card>)}
      {detail.events.filter(e=>e.action==="receive"||e.action==="settle").map(e=><View key={e.revision}>
        <Text>{e.action==="receive"?"إيصال استلام":"تسوية فرق"} · {e.actor} · {time(e.date)}</Text>
        {e.payload.note?<Text style={s.muted}>{e.payload.note}</Text>:null}
      </View>)}
    </Sheet>:null}
  </View>;
}

function ReceiptForm({transfer,readonly,setBusy,close,saved}: {
  transfer:TransferDetails; readonly:boolean; setBusy:(value:boolean)=>void; close:()=>void; saved:()=>void;
}) {
  const {colors,s}=useTheme();
  const {prefs}=useContext(UiContext);
  const [draft,setDraft]=useState<ReceiptDraft>({});
  const [note,setNote]=useState("");
  const [error,setError]=useState("");
  const [busy,setLocalBusy]=useState(false);
  const flight=useRef(false);
  const last=useRef<{json:string;id:string}>(null);
  async function submit(){
    if(flight.current||readonly)return;
    setError("");
    flight.current=true;
    setBusy(true);
    setLocalBusy(true);
    try{
      const payload=receiptPayload(transfer.items,draft,note);
      const json=JSON.stringify(payload);
      if(last.current?.json!==json)last.current={json,id:randomUUID()};
      await api.receiveStockTransfer(transfer.id,last.current.id,transfer.revision,payload);
      saved();
    }catch(e){setError(errorMessage(e));}
    finally{flight.current=false;setLocalBusy(false);setBusy(false);}
  }
  return <Sheet title="تسجيل الاستلام" onClose={close} closeDisabled={busy}>
    <Text style={s.muted}>أدخل عدّ هذه الدفعة. يضاف السليم إلى مستودعك عند التأكيد.</Text>
    {transfer.items.filter(i=>i.shipped>0).map(i=><Card style={{gap:8}} key={i.product_id}>
      <Text style={s.heading}>{i.name}</Text>
      <Text style={s.muted}>في الطريق {i.remaining} من {i.shipped}</Text>
      <View style={[s.row,{flexWrap:"wrap",gap:8}]}>
        {receiptFields.map(([field,label])=><View style={{flexBasis:"43%",flexGrow:1}} key={field}>
          <Text>{label}</Text><TextInput accessibilityLabel={`${label} ${i.name}`} style={s.input}
            keyboardType="number-pad" maxLength={10} editable={!busy&&!readonly&&(i.remaining>0||field==="excess")}
            value={draft[i.product_id]?.[field]||""} onChangeText={value=>setDraft(old=>({
              ...old,[i.product_id]:{...old[i.product_id],[field]:value},
            }))} />
        </View>)}
      </View>
    </Card>)}
    <Text>سبب الفرق أو ملاحظة الاستلام</Text>
    <TextInput accessibilityLabel="سبب الفرق أو ملاحظة الاستلام" style={s.input} multiline maxLength={500}
      value={note} onChangeText={setNote} editable={!busy&&!readonly} />
    {!!error&&<Text accessibilityRole="alert" style={{color:colors.red}}>{error}</Text>}
    {/* Receipt moves stock into this warehouse: confirm it the way a delivery is confirmed, with a deliberate hold
        (length from the captain's preference; a plain tap when they chose "tap"). */}
    <HoldToConfirm prefs={prefs} pending={busy} disabled={readonly} onConfirm={()=>void submit()}
      action="تأكيد الاستلام" pendingLabel="جارٍ حفظ الاستلام…" testID="transfer-receive-hold" />
  </Sheet>;
}
