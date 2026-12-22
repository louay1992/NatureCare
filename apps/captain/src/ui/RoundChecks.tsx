import React, { useEffect, useMemo, useState } from "react";
import { Modal, Pressable, TextInput, View } from "react-native";
import { money } from "../domain/model";
import type { RoundSummary } from "../domain/operations34";
import type { Stock } from "../domain/types";
import { actualCount, cashGap, stockReview, type Counts } from "../domain/round-review";
import type { PaymentRequestsPage } from "../domain/payment-requests";
import { api } from "../services/api";
import { useLiveRevision } from "../services/liveBus";
import { Icon, Sheet, Text, useTheme } from "./primitives";
import { ListLoading } from "./Loading";

export function RoundChecks({ round, hidden, stock, onPayments, onPeer, ledger, readonly }: {
  round: RoundSummary; hidden: boolean; readonly: boolean; stock: Stock[];
  onPayments?: () => void; onPeer?: (kind: "stock" | "cash", id: string) => void; ledger: () => void;
}) {
  const { colors, s } = useTheme();
  const [panel,setPanel] = useState<"cash" | "stock" | "payments" | null>(null);
  const [counts,setCounts] = useState<Counts>({});
  const [search,setSearch] = useState("");
  const [selected,select] = useState<string>();
  const [input,setInput] = useState("");
  const [cash,setCash] = useState("");
  const [limit,setLimit] = useState(10);
  const [payments,setPayments] = useState<PaymentRequestsPage | null>();
  const [retry,again] = useState(0);
  const revision = useLiveRevision("payments",!readonly);
  useEffect(() => {
    if (readonly) return;
    let active = true;
    const finish = (page: PaymentRequestsPage | null) => { if (active) setPayments(page); };
    void api.paymentRequests().then(finish,()=>finish(null));
    return () => {active=false;};
  }, [readonly, revision, retry]);
  const pending = payments?.rows.filter(r => r.status==="pending");
  const peers = round.pendingPeer ?? [];
  const { rows, reviewed, stale, gaps } = useMemo(()=>stockReview(stock,counts),[stock,counts]);
  const query = search.trim().toLowerCase();
  const filtered = useMemo(() => query ? rows.filter(r=>[r.products.name,r.category,r.barcode].join(" ").toLowerCase().includes(query))
    : [...stale,...gaps,...rows.filter(s=>!stale.includes(s)&&!gaps.includes(s))], [rows,query,stale,gaps]);
  const line = rows.find(s=>s.product_id===selected);
  const count = actualCount(input,true);
  const diff = hidden ? null : cashGap(cash,Number(round.money.closing));
  const m = (n: number) => hidden ? "••••" : money(n,round.currency);
  const amount = diff===null ? "طابق النقد" : diff===0 ? "النقد مطابق" : (diff>0?"زائد ":"ناقص ")+m(Math.abs(diff));
  const close = () => { setPanel(null); select(undefined); setSearch(""); setLimit(10); };
  const button = (id: string, icon: string, label: string, tap:()=>void, warn=false) => (
    <Pressable testID={"round-check-"+id} accessibilityRole="button" onPress={tap}
      style={({pressed})=>[s.row,{flexGrow:id==="ledger"||id==="cash"||id==="stock"||id==="payments"?1:0,flexBasis:id==="ledger"||id==="cash"||id==="stock"||id==="payments"?"44%":"auto",minWidth:116,minHeight:48,gap:6,paddingHorizontal:9,paddingVertical:6,
        borderRadius:13,backgroundColor:warn?colors.warningFill:colors.soft,justifyContent:"center",opacity:pressed?.7:1}]}>
      <Icon name={icon} size={16} color={warn?colors.warning:colors.primary}/>
      <Text style={{fontWeight:"700",textAlign:"center",color:warn?colors.warning:colors.primary,fontSize:14,flexShrink:1}}>{label}</Text>
    </Pressable>
  );
  return <>
    <View style={[s.row,{gap:7,flexWrap:"wrap"}]}>
      {button("ledger","receipt","الحركات",ledger)}
      {button("cash","cash",amount,()=>setPanel("cash"),!!diff)}
      {button("stock","boxes",stale.length?"أعد جرد "+stale.length:gaps.length?"فروقات المخزون · "+gaps.length:reviewed.length?"جُرد "+reviewed.length+" من "+rows.length:"طابق المخزون",()=>setPanel("stock"),!!(stale.length+gaps.length))}
      {button("payments","payout",readonly?"الدفعات · غير متصل":pending?"قيد الاعتماد · "+(payments?.rows.length===100?"≥":"")+pending.length+(peers.length?" + "+peers.length+" مناقلة":""):"راجع الدفعات",()=>setPanel("payments"),!!(pending?.length||peers.length))}
    </View>
    {!!panel&&<Modal visible transparent onRequestClose={close}>
    {panel==="cash"&&<Sheet edge title="مطابقة النقد" onClose={close} footer={button("cash-close","check","رجوع للمراجعة",close)}>
      {hidden?<Text>أظهر المبالغ من حسابي لمطابقة النقد.</Text>:<>
        <Text style={{fontWeight:"700"}}>المطلوب للإدارة · {m(round.money.closing)}</Text>
        <Text style={s.muted}>أدخل نقد الشركة دون أجورك. هذه المقارنة مؤقتة ولا تسجّل دفعة.</Text>
        <TextInput testID="round-cash" accessibilityLabel="النقد الفعلي" keyboardType="decimal-pad" maxLength={20} value={cash}
          onChangeText={setCash} placeholder="النقد الفعلي" placeholderTextColor={colors.muted} style={s.input}/>
        {!!cash&&<Text accessibilityLiveRegion="polite" style={{fontWeight:"700",color:diff===null?colors.red:diff?colors.warning:colors.green}}>
          {diff===null?"أدخل مبلغاً صالحاً":amount}
        </Text>}
        {button("cash-ledger","receipt","راجع حركات العهدة",ledger)}
      </>}
    </Sheet>}
    {panel==="payments"&&<Sheet edge title="بانتظار الاعتماد" onClose={close}>
      <Text style={s.muted}>هذه الطلبات لا تغيّر العهدة حتى تُعتمد.</Text>
      {readonly?<Text>اتصل بالإنترنت لتحديث الدفعات.</Text>:payments===undefined?<ListLoading count={1} label="جارٍ جلب الدفعات"/>:
        !payments?button("retry","refresh","تعذّر تحميل الدفعات · أعد المحاولة",()=>{setPayments(undefined);again(x=>x+1);}):<>
          <Text style={{fontWeight:"700"}}>قيد التأكيد · {m(payments.balance.pending)}</Text>
          {payments.rows.length>=100&&<Text style={s.muted}>التفاصيل من أحدث 100 طلب فقط.</Text>}
          {pending?.map(r=><View style={s.row} key={r.id}>
            <Text style={{flex:1}}>#{r.request_no} · {r.label}</Text><Text>{m(r.amount)}</Text>
          </View>)}
        </>}
      {onPayments&&button("requests","payout","تفاصيل الدفعات",onPayments)}
      {peers.map(p=><Pressable key={p.id} disabled={!onPeer} style={[s.row,{minHeight:48}]} accessibilityRole="button"
        onPress={()=>onPeer?.(p.kind==="stock"?"stock":"cash",p.id)}>
        <Text style={{flex:1}}>مناقلة · {p.reference}</Text><Icon name="chev" size={16}/>
      </Pressable>)}
    </Sheet>}
    {panel==="stock"&&<Sheet edge title="مطابقة المخزون" onClose={close}>
      <Text style={s.muted}>عدّ الموجود فعلاً مع المحجوز. المقارنة مؤقتة لهذه المراجعة ولا تعدّل الرصيد.</Text>
      {line&&selected?<React.Fragment>
        <Text style={{fontWeight:"700"}}>{line.products.name} · المسجّل {line.qty}</Text>
        <TextInput testID="round-count" accessibilityLabel="العدد الفعلي" keyboardType="number-pad" value={input} maxLength={12}
          onChangeText={setInput} placeholder="العدد الفعلي" placeholderTextColor={colors.muted} style={s.input}/>
        {input!==""&&<Text accessibilityLiveRegion="polite">{count===null?"أدخل عدداً صحيحاً":count===line.qty?"العدد مطابق":
          (count>line.qty?"زيادة ":"نقص ")+Math.abs(count-line.qty)}</Text>}
        {count!==null&&button("save","check","تثبيت في المقارنة",()=>{setCounts(c=>({...c,[selected]:{count,expected:line.qty}}));select(undefined);})}
        {button("back","back","رجوع للأصناف",()=>select(undefined))}
      </React.Fragment>:<>
        <Text style={{fontWeight:"700"}}>جُرد {reviewed.length} من {rows.length} · الفروقات {gaps.length} · تغيّر {stale.length}</Text>
        <TextInput accessibilityLabel="ابحث عن صنف" value={search} onChangeText={t=>{setSearch(t);setLimit(10);}}
          placeholder="اسم أو تصنيف أو باركود" placeholderTextColor={colors.muted} style={s.input}/>
        {!filtered.length&&<Text style={s.muted}>لا توجد أصناف مطابقة.</Text>}
        {filtered.slice(0,limit).map(r=>{
          const id=r.product_id!, checked=counts[id], gap=checked?checked.count-r.qty:0;
          return <Pressable key={id} accessibilityRole="button" style={[s.row,{gap:7,minHeight:48}]}
            onPress={()=>{select(id);setInput(checked?.expected===r.qty?String(checked.count):"");}}>
            <View style={{flex:1}}><Text style={{fontWeight:"700"}}>{r.products.name}</Text>
              <Text style={s.muted}>{[r.category,r.barcode].filter(Boolean).join(" · ")}</Text></View>
            <Text style={{color:gap?colors.warning:colors.primary}}>{!checked?"المسجّل "+r.qty:checked.expected!==r.qty?"تغيّر · أعد العدّ":
              !gap?"مطابق":(gap>0?"زيادة ":"نقص ")+Math.abs(gap)}</Text><Icon name="chev" size={14}/>
          </Pressable>;
        })}
        {filtered.length>limit&&button("more","boxes","عرض المزيد",()=>setLimit(x=>x+10))}
      </>}
    </Sheet>}
    </Modal>}
  </>;
}
