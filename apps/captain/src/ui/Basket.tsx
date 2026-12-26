import { countAr, ORDERS } from "../domain/arabic";
import { useMemo, useState } from "react";
import { Platform, Pressable, View, useWindowDimensions } from "react-native";
import { Segmented } from "@naturecare/ui";
import * as Haptics from "expo-haptics";
import type { Order, Stock } from "../domain/types";
import type { Prepared, PickingRow } from "../domain/picking";
import { type PackingDraft,assignScan, numberBags, packingLines, setPacked, type BagLine } from "../domain/packing";
import { BarcodeScanner, type ScanOutcome } from "./BarcodeScanner";
import { Stagger } from "./motion";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, Card, Empty, Icon, Text, useTheme } from "./primitives";
import type { Preferences } from "../domain/preferences";

export function Basket({
  orders, stock, prepared, onSave, draft, setDraft, draftError, onApply,
  rows,
  ordersCount,
  remaining,
  total,
  prefs,
  disabled,
  onPick,
  error,
}: {
  draft:PackingDraft;
  draftError:boolean;
  onApply:(d:PackingDraft)=>Promise<void>;
  setDraft:(d:PackingDraft)=>void;
  orders:Order[];
  stock:Stock[];
  prepared:Prepared;
  onSave:(update:(saved:Prepared)=>Prepared)=>Promise<void>;
  rows: PickingRow[];
  ordersCount: number;
  remaining: number;
  total: number;
  prefs: Preferences;
  disabled: boolean;
  onPick: (key: string) => void;
  error: string;
}) {
  const { colors, s } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [mode,change]=useState<"product"|"order">("product");
  const [numbers,renumber]=useState(()=>numberBags(orders,new Map()));
  const assigned=useMemo(()=>numberBags(orders,numbers),[orders,numbers]);
  const {bags,products}=useMemo(()=>packingLines(orders,assigned,prepared),[orders,assigned,prepared]);
  const [scan,scanBag]=useState<string|null>(null);
  const [saving,setSaving]=useState(""), [problem,setProblem]=useState("");
  if(assigned.size!==numbers.size)renumber(assigned);
  if (!rows.length) return <Empty title="لا توجد منتجات للتجهيز" />;
  const complete = remaining === 0;
  const tiles =
    prefs.basketView === "tiles" &&
    width - insets.left - insets.right >= 360 &&
    fontScale <= 1.2 &&
    prefs.font !== "large";
  const percent = total ? Math.round((1 - remaining / total) * 100) : 0;
  const update=async(line:BagLine,count:number)=>{
    if(disabled||saving) throw Error("انتظر إتمام الحفظ");
    setSaving(line.id);setProblem("");
    try{
      await onSave(saved=>setPacked(saved,line,count));
      if(scan===null&&prefs.haptics&&Platform.OS!=="web") void Haptics.selectionAsync().catch(()=>{});
    }finally{setSaving("")}
  };
  const modify=(l:BagLine,n:number)=>void update(l,n).catch(e=>setProblem(e.message));
  const read=async(code:string):Promise<ScanOutcome>=>{
    let line:BagLine;
    try{line=assignScan(stock,code,products,scan||undefined)}
    catch(e){return {kind:"missing",title:(e as Error).message,detail:"لم تتغيّر الكميات"}}
    await update(line,line.checked+1);
    return {kind:"added",title:"كيس "+line.bag+" · طلب #"+line.number,detail:line.name+" · "+(line.checked+1)+" من "+line.qty};
  };
  const pending=Object.values(draft);
  const previewDraft=(line:BagLine)=>{
    const next={...draft};
    if(next[line.id])delete next[line.id];
    else next[line.id]={line,quantity:line.qty,revision:orders.find(o=>o.id===line.order)?.content_revision};
    setDraft(next);
  };
  const applyDraft=async()=>{
    if(saving||disabled)return;
    setSaving("draft");setProblem("");
    try{await onApply(draft);}
    catch(e){setProblem((e as Error).message);}
    finally{setSaving("");}
  };
  const rowView = (row: PickingRow) => {
    const done = row.remaining === 0;
    return (
      <Pressable
        key={row.key}
        accessibilityRole="checkbox"
        accessibilityLabel={row.name + "، " + row.quantity + " قطعة"}
        accessibilityState={{ checked: done, disabled }}
        aria-checked={done}
        disabled={disabled||!!saving}
        onPress={() => onPick(row.key)}
        style={({ pressed }) => [
          s.card,
          tiles ? { width: "48%", padding: 11, gap: 8 } : s.row,
          {
            minHeight: 64,
            backgroundColor: done
              ? colors.successFill
              : pressed
                ? colors.soft
                : colors.card,
          },
        ]}
      >
        <View style={tiles ? s.row : { alignSelf: "flex-start" }}>
          <Icon
            name={done ? "checkc" : "box"}
            color={done ? colors.green : colors.primary}
            size={23}
          />
          {tiles && (
            <Text style={{ fontWeight: "700", color: colors.primary }}>
              ×{row.quantity}
            </Text>
          )}
        </View>
        <View style={{ flex: tiles ? undefined : 1, minWidth: 0, gap: 3 }}>
          <Text style={{ fontWeight: "700" }}>{row.name}</Text>
          <Text style={{color:colors.primary,fontSize:13}}>{products.get(row.key)?.map(l=>"كيس "+l.bag+" · #"+l.number+" ×"+l.qty).join("  /  ")}</Text>
          <Text style={s.muted}>
            {done
              ? "تم التجهيز"
              : "باقي " + row.remaining + " من " + row.quantity}
          </Text>
        </View>
        {!tiles && (
          <Text
            style={{ fontSize: 19, fontWeight: "700", color: colors.primary }}
          >
            ×{row.quantity}
          </Text>
        )}
      </Pressable>
    );
  };
  return (
    <View testID={"basket-view-" + prefs.basketView} style={{ gap: 10 }}>
      <Card
        style={{
          gap: 8,
          backgroundColor: complete ? colors.successFill : colors.soft,
        }}
      >
        <View style={s.row}>
          <Icon
            name={complete ? "checkc" : "box"}
            color={complete ? colors.green : colors.primary}
          />
          <Text
            accessibilityLiveRegion="polite"
            style={{
              fontWeight: "700",
              flex: 1,
              color: complete ? colors.green : colors.text,
            }}
          >
            {complete
              ? "جاهز للتوصيل"
              : remaining +
                (prefs.basketCount === "kinds" ? " صنف متبقٍ" : " قطعة متبقية")}
          </Text>
          <Text style={s.muted}>{percent}%</Text>
        </View>
        <View
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 0, max: 100, now: percent }}
          style={{ height: 6, borderRadius: 6, backgroundColor: colors.border }}
        >
          <View
            style={{
              height: 6,
              width: percent + "%",
              borderRadius: 6,
              alignSelf: "flex-end",
              backgroundColor: complete ? colors.green : colors.primary,
            }}
          />
        </View>
        <Text style={s.muted}>{countAr(ordersCount,ORDERS)} قيد التوصيل</Text>
      </Card>
      <Segmented label="تجميع التجهيز" options={[{key:"product",label:"حسب الصنف"},{key:"order",label:"حسب الطلب"}]} value={mode} onChange={change}/>
      <Text style={s.muted}>المطابقة للتجهيز فقط. تبقى أرقام الأكياس حتى إغلاق السلّة.</Text>
      {draftError&&<Text accessibilityRole="alert" style={{color:colors.red}}>تعذّر تحديث المسودة على الجهاز. راجع التجهيز قبل الإغلاق.</Text>}
      {(disabled||!!pending.length)&&<Card style={{gap:6}} testID="packing-draft">
        <Text style={{fontWeight:"700"}}>مسودة تجهيز مؤقتة · {pending.length}</Text>
        {!!pending.length&&<Text style={s.muted}>تبقى 15 دقيقة من آخر تعديل. تُستبعد القطع التي تغيّر طلبها.</Text>}
        <Text style={s.muted}>{disabled?"من «حسب الطلب» حدّد القطع لتراجعها عند الاتصال. لا تتغيّر أعداد التجهيز.":"راجع القطع قبل حفظ التجهيز محلياً. لن تُرسَل أي عملية."}</Text>
        {pending.map(({line,quantity})=><Text key={line.id}>#{line.number} · {line.name} × {quantity}</Text>)}
        {!!pending.length&&<View style={[s.row,{flexWrap:"wrap"}]}>
          {!disabled&&<Button label="اعتماد التجهيز" disabled={!!saving} onPress={()=>void applyDraft()}/>}
          <Button label="تجاهل المسودة" outline disabled={!!saving} onPress={()=>{setDraft({});setProblem("")}}/>
        </View>}
      </Card>}
      <Button outline icon="scan" label="طابق قطعة بالباركود" disabled={disabled||!!saving} onPress={()=>scanBag("")}/>
      {scan!==null&&<BarcodeScanner title={scan?"مطابقة كيس "+assigned.get(scan):"توزيع القطع"} hint={scan?"كل قراءة تطابق قطعة من هذا الطلب فقط.":"كل قراءة تطابق قطعة واحدة وتبيّن رقم الكيس."} onCode={read} onClose={()=>scanBag(null)}/>}
      {!!problem&&<Text accessibilityRole="alert" style={{color:colors.red}}>{problem}</Text>}
      {!!error && (
        <Text accessibilityRole="alert" style={{ color: colors.red }}>
          {error}
        </Text>
      )}
      {mode==="order"?[...bags].map(([id,lines],index)=>
        <Stagger key={id} index={index} group="bags">
          <Card style={{gap:6,padding:10}}>
            <View style={s.row}>
              <Text style={{flex:1,fontWeight:"700"}}>كيس {lines[0].bag} · طلب #{lines[0].number}</Text>
              <Pressable accessibilityRole="button" disabled={disabled||!!saving} accessibilityLabel={"مسح للكيس "+lines[0].bag}
                onPress={()=>scanBag(id)} style={s.iconButton}><Icon name="scan"/></Pressable>
            </View>
            {lines.map(l=>{
              const done=l.qty===l.checked;
              return <View style={[s.row,{gap:5,borderTopWidth:1,borderColor:colors.border}]} key={l.id}>
                <Pressable accessibilityRole="checkbox" accessibilityState={{checked:done||(disabled&&!!draft[l.id])}} disabled={!!saving||(disabled&&done)}
                  style={{flex:1,minHeight:52,justifyContent:"center"}} onPress={()=>disabled?previewDraft(l):modify(l,done?0:l.qty)}>
                  <Text style={{fontWeight:"700",color:done?colors.green:colors.text}}>{l.name}</Text>
                  <Text accessibilityLiveRegion="polite" style={s.muted}>{disabled&&draft[l.id]?"في المسودة · اضغط للتراجع":saving===l.id?"جارٍ الحفظ…":done?"تم تجهيز "+l.qty:l.checked+" من "+l.qty}</Text>
                </Pressable>
                {([-1,1]).map(step=>{
                  const blocked=disabled||!!saving||(step===1?done:!l.checked);
                  return <Pressable key={step} disabled={blocked} accessibilityRole="button" accessibilityState={{disabled:blocked}}
                    accessibilityLabel={(step===1?"طابق قطعة ":"تراجع عن قطعة ")+l.name}
                    onPress={()=>modify(l,l.checked+step)} style={({pressed})=>[s.iconButton,{opacity:blocked?0.35:pressed?0.7:1}]}>
                    <Icon name={step===1?"plus":"minus"} size={16}/>
                  </Pressable>
                })}
              </View>
            })}
          </Card>
        </Stagger>
      ):prefs.basketView === "progress" ? (
        [false, true].map((done) => {
          const group = rows.filter((row) => (row.remaining === 0) === done);
          return group.length ? (
            <View key={String(done)} style={{ gap: 8 }}>
              <Text style={{ fontWeight: "700", color: colors.muted }}>
                {done ? "تم تجهيزها" : "بانتظار التجهيز"} · {group.length}
              </Text>
              {group.map(rowView)}
            </View>
          ) : null;
        })
      ) : (
        <View
          style={
            tiles
              ? [
                  s.row,
                  {
                    flexWrap: "wrap",
                    alignItems: "stretch",
                    justifyContent: "space-between",
                  },
                ]
              : { gap: 8 }
          }
        >
          {rows.map(rowView)}
        </View>
      )}
    </View>
  );
}
