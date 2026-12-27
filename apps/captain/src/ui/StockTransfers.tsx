import { useLiveRevision } from "../services/liveBus";
import React, { useCallback, useContext, useEffect, useRef, useState } from "react";
import { Pull } from "./motion";
import { digits } from "../domain/inventory";
import { BackHandler, Pressable, ScrollView, TextInput, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { api } from "../services/api";
import { receiptFields, receiptPayload, transferLabels, type ReceiptDraft, type TransferRow, type TransferDetails } from "../domain/transfers";
import { Button, Icon, Card, Empty, Sheet, Text, UiContext, useTheme } from "./primitives";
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
  const reviewBack=useRef<null|(()=>boolean)>(null);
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
        if(editing){if(!reviewBack.current?.())setEditing(false)}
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
    {detail&&editing?<ReceiptForm backRef={reviewBack} key={detail.id+":"+detail.revision} transfer={detail} readonly={readonly}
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
      {detail.items.some(i=>i.remaining>0)?<Button testID="transfer-receive-open" label="تسجيل الاستلام" onPress={()=>setEditing(true)} disabled={opening||readonly} />:null}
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

function ReceiptForm({transfer,readonly,setBusy,close,saved,backRef}: {
  backRef:React.MutableRefObject<null|(()=>boolean)>;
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
  const [editing,setEditing]=useState(""), [q,search]=useState(""), [pick,setPick]=useState<"all"|"pending"|"diff">("all");
  const [review,setReview]=useState(false),[exit,confirmExit]=useState(false);
  const items=transfer.items.filter(i=>i.shipped>0);
  const stop=busy||readonly;
  const scroll=useRef<React.ComponentRef<typeof ScrollView>>(null);
  const top=()=>requestAnimationFrame(()=>scroll.current?.scrollTo({y:0,animated:false}));
  type Line=typeof items[number];
  const info=(i:Line)=>{
    const row=draft[i.product_id]||{};
    const [good,bad,missing,extra]=receiptFields.map(([key])=>Number(row[key]||0));
    const remaining=i.remaining-good-bad-missing;
    return {good,bad,missing,extra,remaining,diff:!!(bad||missing||extra),done:!!(good||bad||missing||extra),invalid:remaining<0};
  };
  const full=items.filter(i=>i.remaining>0);
  const changed=items.filter(i=>info(i).done), invalid=changed.some(i=>info(i).invalid);
  const differences=changed.filter(i=>info(i).diff);
  const sums=changed.reduce((a,i)=>{const r=info(i);return {
    good:a.good+r.good,bad:a.bad+r.bad,missing:a.missing+r.missing,extra:a.extra+r.extra,
    left:a.left-r.good-r.bad-r.missing};},{good:0,bad:0,missing:0,extra:0,left:items.reduce((a,i)=>a+i.remaining,0)});
  const pending=full.filter(i=>!info(i).done), normalized=digits(q.trim()).toLowerCase();
  const shown=items.filter((i,n)=>(!normalized||i.name.toLowerCase().includes(normalized)||String(n+1)===normalized)&&
    (pick==="all"||pick==="pending"&&pending.includes(i)||pick==="diff"&&(info(i).diff||info(i).invalid)));
  const goBack=()=>{
    if(busy)return true;
    if(exit){confirmExit(false);return true;}
    if(review){setReview(false);top();return true;}
    if(changed.length||note.trim()){confirmExit(true);top();return true;}
    return false;
  };
  useEffect(()=>{backRef.current=goBack;return ()=>{backRef.current=null}});
  const leave=()=>{if(!goBack())close()};
  const toggle=(i:Line)=>{
    if(stop)return;
    const id=i.product_id;
    setError("");setEditing("");
    setDraft(old=>({...old,[id]:info(i).done?{}:{received:String(i.remaining)}}));
  };
  const edit=(i:Line,field:typeof receiptFields[number][0],raw:string)=>{
    const value=digits(raw).trim();
    if(!/^\d{0,10}$/.test(value)||Number(value)>2147483647){setError("أدخل كمية صحيحة.");return}
    const id=i.product_id;
    setError("");
    setDraft(old=>{
      const row={...old[id],[field]:value};
      if((field==="missing"||field==="damaged")&&info(i).remaining===0&&i.remaining>0){
        row.received=String(Math.max(0,i.remaining-Number(row.missing||0)-Number(row.damaged||0)));
      }
      return {...old,[id]:row};
    });
  };
  const next=()=>{
    if(stop||!changed.length||invalid)return;
    setReview(true);setError("");top();
  };
  const footer=exit?<View style={[s.row,{gap:8}]}>
    <Button field style={{flex:1}} label="متابعة العدّ" onPress={()=>confirmExit(false)}/>
    <Button field outline style={{flex:1}} label="تجاهل والخروج" onPress={close}/>
  </View>:<View style={{gap:6}}>
    {!!error&&<Text accessibilityRole="alert" style={{color:colors.red,fontSize:13}}>{error}</Text>}
    {readonly&&<Text style={{color:colors.warning}}>أعد الاتصال لتثبيت الاستلام.</Text>}
    {review?<HoldToConfirm prefs={prefs} pending={busy} disabled={stop||!!differences.length&&!note.trim()} onConfirm={()=>void submit()}
      action="تأكيد الاستلام" pendingLabel="جارٍ حفظ الاستلام…" testID="transfer-receive-hold" />:
      <Button testID="receive-review" field icon="check" disabled={stop||!changed.length||invalid} label={invalid?"صحّح الكميات الزائدة":"مراجعة الاستلام · "+sums.good+" سليمة"} onPress={next}/>}
  </View>;
  return <Sheet title={exit?"تجاهل ما سجّلته؟":review?"مراجعة الاستلام":"تسجيل الاستلام"} edge="details" scrollRef={scroll} onClose={leave} closeDisabled={busy} footer={footer}>
    {exit?<Text>لم يُحفظ الاستلام بعد. الخروج الآن يمسح أعداد هذه الدفعة.</Text>:review?<View style={{gap:12}}>
      <View style={{backgroundColor:colors.navy,borderRadius:18,padding:15,gap:5}}>
        <Text style={{color:colors.headerText}}>مناقلة #{transfer.transfer_no} · {changed.length} أصناف في الدفعة</Text>
        <Text style={{fontWeight:"700",color:"#fff",fontSize:21}}>تُضاف {sums.good} قطعة سليمة</Text>
        <Text style={{fontSize:14,color:"#fff"}}>تالف {sums.bad} · ناقص {sums.missing} · زائد {sums.extra}</Text>
      </View>
      <Text style={{fontWeight:"700",color:sums.left?colors.warning:colors.green}}>{sums.left?"استلام جزئي · تبقى "+sums.left+" قطعة في الطريق":"شملت الدفعة كل القطع المتبقية"}</Text>
      <Text style={{fontWeight:"700"}}>{differences.length?"سبب الفروقات مطلوب":"ملاحظة الاستلام (اختيارية)"}</Text>
      <TextInput testID="receive-note" accessibilityLabel="سبب الفرق أو ملاحظة الاستلام" style={[s.input,{minHeight:64}]} multiline maxLength={500}
        value={note} onChangeText={value=>{setNote(value);setError("")}} placeholder="تفاصيل الدفعة…" placeholderTextColor={colors.muted} editable={!stop}/>
      <Button testID="receive-adjust" field outline icon="edit" label="تعديل الكميات" onPress={leave} disabled={busy}/>
      {[...differences,...changed.filter(i=>!info(i).diff)].map(i=>{
        const r=info(i);
        return <View key={i.product_id} style={{paddingVertical:5,borderBottomWidth:1,borderColor:colors.border}}>
          <View style={[s.row,{gap:6}]}><Text style={{fontWeight:"700",flex:1,fontSize:14}}>{i.name}</Text><Text>سليم {r.good}</Text></View>
          {r.diff&&<Text style={{fontSize:13,color:colors.warning}}>تالف {r.bad} · ناقص {r.missing} · زائد {r.extra}</Text>}
        </View>})}
    </View>:<View style={{gap:6}}>
      <View style={{backgroundColor:colors.soft,paddingHorizontal:12,paddingVertical:9,borderRadius:16,gap:6}}>
        <View style={[s.row,{gap:7}]}><Text style={{fontWeight:"700",color:colors.primary,flex:1}}>مناقلة #{transfer.transfer_no}</Text>
          <Text accessibilityLiveRegion="polite" style={{fontWeight:"700",fontSize:14}}>{full.length-pending.length} من {full.length} صنف</Text></View>
        <View style={{height:5,borderRadius:4,backgroundColor:colors.border,alignItems:"flex-end"}}>
          <View style={{height:5,borderRadius:4,backgroundColor:colors.action,width:((full.length-pending.length)/Math.max(1,full.length)*100)+"%" as `${number}%`}}/></View>
        <Text style={{fontSize:13,color:colors.muted}}>طابق الكمية أو اضغط على الصنف لتسجيل فرق أو دفعة جزئية.</Text>
      </View>
      <View style={[s.row,{gap:6}]}>
        <TextInput value={q} onChangeText={search} accessibilityLabel="البحث في المناقلة" placeholder="الصنف أو ترتيبه" placeholderTextColor={colors.muted} style={[s.input,{minWidth:0,flex:1,fontSize:14,minHeight:48}]}/>
        <Button testID="receive-all" field compact outline icon="check" disabled={stop||!pending.length||!!normalized||pick==="diff"}
          label={pending.length===full.length?"مطابقة الكل":"مطابقة الباقي"} onPress={()=>{
            setDraft(prev=>{const out={...prev};for(const i of pending)out[i.product_id]={received:String(i.remaining)};return out});
            setPick("all");setEditing("");setError("");
          }}/>
      </View>
      <View style={[s.row,{gap:3}]}>
        {([["all","الأصناف",items.length],["pending","لم تُعدّ",pending.length],["diff","فروق",differences.length]] as const).map(([k,label,n])=>
          <Pressable key={k} accessibilityRole="button" accessibilityState={{selected:pick===k}} onPress={()=>setPick(k)}
            style={{flex:1,minHeight:48,borderRadius:12,alignItems:"center",justifyContent:"center",backgroundColor:k===pick?colors.soft:colors.card}}>
            <Text style={{fontWeight:"700",color:k===pick?colors.primary:colors.muted,fontSize:13}}>{label} {n}</Text></Pressable>)}
      </View>
      {!shown.length&&<Text style={s.muted}>{normalized?"لا يوجد صنف مطابق.":pick==="pending"?"انتهيت من عدّ الأصناف.":"لا توجد فروقات."}</Text>}
      <View style={{borderRadius:15,backgroundColor:colors.card,borderWidth:1,borderColor:colors.border,overflow:"hidden"}}>
        {shown.map(i=>{
          const id=i.product_id,r=info(i),open=editing===id;
          return <View key={id} style={{borderBottomWidth:1,borderColor:colors.border,paddingHorizontal:7,backgroundColor:open?colors.bg:colors.card}}>
            <View style={[s.row,{gap:4,minHeight:53}]}>
              <Pressable testID={"receive-edit-"+id} accessibilityRole="button" aria-expanded={open} accessibilityLabel={"تعديل "+i.name} disabled={stop}
                onPress={()=>{setEditing(open?"":id);setError("")}}
                style={[s.row,{flex:1,gap:5,minHeight:50,paddingVertical:3}]}>
                <Text style={{color:colors.muted,fontSize:12,minWidth:18}}>{items.indexOf(i)+1}</Text>
                <View style={{flex:1}}><Text style={{fontWeight:"700",fontSize:14}}>{i.name}</Text>
                  {(r.diff||r.invalid||r.done&&r.remaining>0)&&<Text style={{fontSize:12,color:r.invalid?colors.red:colors.warning}}>{r.invalid?"تجاوز المتبقي":r.diff?"تالف "+r.bad+" · ناقص "+r.missing+" · زائد "+r.extra:"متبقّي "+r.remaining}</Text>}</View>
                <Icon name="edit" size={14} color={colors.muted}/>
              </Pressable>
              <Pressable testID={"receive-match-"+id} accessibilityRole="checkbox" aria-checked={r.done} accessibilityState={{checked:r.done}}
                accessibilityLabel={(r.done?"مسح كمية ":"مطابقة ")+i.name+"، "+i.remaining+" قطعة"} onPress={()=>toggle(i)} disabled={stop||!i.remaining&&!r.done}
                style={[s.row,{minWidth:83,minHeight:48,paddingHorizontal:5,justifyContent:"center",gap:6,borderRadius:12,backgroundColor:r.done?colors.soft:colors.bg}]}>
                <Text style={{fontSize:15,fontWeight:"700",color:r.done?colors.green:colors.text,writingDirection:"ltr"}}>{r.done?r.good+" / "+i.remaining:i.remaining}</Text>
                <View style={{borderWidth:1.5,borderColor:r.done?colors.green:colors.border,borderRadius:7,width:22,height:22,alignItems:"center",justifyContent:"center",backgroundColor:r.done?colors.action:colors.card}}>
                  {r.done&&<Icon name="check" size={14} color="#fff"/>}</View>
              </Pressable>
            </View>
            {open&&<View style={{paddingBottom:8,gap:5}}>
              <Text style={{fontSize:13,color:colors.muted}}>المتبقي {i.remaining} · إذا لم تصل الدفعة كاملة اترك المتبقي في الطريق.</Text>
              <View style={[s.row,{flexWrap:"wrap",gap:5}]}>
                {receiptFields.map(([key,label])=><View key={key} style={{flexBasis:59,flexGrow:1,gap:3}}>
                  <Text style={{fontSize:13,fontWeight:"700",textAlign:"center"}}>{label}</Text>
                  <TextInput testID={"receive-"+key+"-"+id} accessibilityLabel={label+" "+i.name} keyboardType="number-pad" maxLength={10} placeholder="0" placeholderTextColor={colors.muted}
                    style={[s.input,{minWidth:0,paddingHorizontal:2,minHeight:48,textAlign:"center",backgroundColor:colors.card}]}
                    value={draft[id]?.[key]||""} onChangeText={v=>edit(i,key,v)} editable={!stop&&(i.remaining>0||key==="excess")}/>
                </View>)}
              </View>
              <Text style={{fontSize:13,color:r.invalid?colors.red:colors.primary}}>{r.invalid?"أدخل الفائض في «زائد» بدل زيادة السليم":"يُضاف "+r.good+" · يبقى في الطريق "+r.remaining}</Text>
            </View>}
          </View>;
        })}
      </View>
    </View>}
  </Sheet>;
}
