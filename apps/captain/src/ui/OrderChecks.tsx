import React, { useContext, useMemo, useState } from "react";
import { Image, Modal, Pressable, ScrollView, TextInput, useWindowDimensions, View } from "react-native";
import { orderPhoto, tenderOptions } from "../domain/field-stop";
import { amount, cashDue, money } from "../domain/model";
import type { Order, Stock } from "../domain/types";
import { countAr, PIECES } from "../domain/arabic";
import { isFreeItem } from "../domain/offers";
import { sachetLine } from "../domain/packs";
import { Button, Icon, Motion, Sheet, Text, UiContext, useTheme } from "./primitives";

// Keep the three frequent actions together without shrinking a full sentence on narrow phones.
export function OrderTool({ label, title, icon, onPress, disabled=false, primary=false, testID, expanded }:
  {label:string;title:string;icon:string;onPress:()=>void;disabled?:boolean;primary?:boolean;testID?:string;expanded?:boolean}) {
  const { colors }=useTheme();
  const ink=primary?"#fff":colors.primary;
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{disabled,expanded}}
    testID={testID} disabled={disabled} onPress={onPress}
    style={({pressed})=>({flex:primary?1.35:1,minWidth:54,minHeight:56,paddingVertical:6,paddingHorizontal:3,
      borderRadius:15,gap:3,alignItems:"center",justifyContent:"center",backgroundColor:primary?colors.action:colors.soft,
      opacity:disabled?0.48:pressed?0.75:1})}>
    <Icon name={icon} color={ink} size={19}/>
    <Text style={{textAlign:"center",color:ink,fontWeight:"700",fontSize:14}}>{title}</Text>
  </Pressable>;
}

export function ProductCheck({ order, stock, children, onExit, compact, currency, area, onReview, blocked=false }: {
  order:Order; stock:Stock[]; currency?:string; area?:string; blocked?:boolean; onReview?:()=>void; compact?:boolean; children?:React.ReactNode; onExit?:()=>void;
}) {
  const {s,colors} = useTheme();
  const [index,setIndex] = useState<number|null>(onExit&&order.order_items.length?0:null);
  const {prefs}=useContext(UiContext);
  const {height,width,fontScale}=useWindowDimensions();
  const [zoom,setZoom]=useState(false);
  const [failed,setFailed] = useState("");
  const [checked,setChecked] = useState<string[]>([]);
  // IDs, never a loose name or the picture of the enclosing box. No read per order line.
  const visible = index!==null;
  const images = useMemo(()=>!visible ? null : new Map(stock.map(row=>[row.product_id,row])),[stock,visible]);
  const lines=order.order_items;
  const item=index===null?null:lines[index];
  const product=item?.product_id ? images?.get(item.product_id) : undefined;
  const photo=item&&orderPhoto(item,product);
  const src=photo?.uri;
  const mismatch=photo?.mismatch;
  const locked=blocked||mismatch;
  if(!item||index===null)return onExit?null:<View style={[s.row,{gap:6,alignItems:"stretch",flexWrap:"wrap"}]}>
    {children}
    {compact&&!!lines.length?<Pressable testID="order-eye" accessibilityRole="button" accessibilityLabel="صور المنتجات ومطابقتها"
      style={[s.row,{minHeight:44,gap:5,borderRadius:12,paddingHorizontal:10,backgroundColor:colors.soft}]} onPress={()=>setIndex(0)}>
      <Icon name="eye" size={18}/><Text style={{fontWeight:"700",fontSize:13,color:colors.primary}}>{checked.length?checked.length+" / "+lines.length:lines.length>1?"الصور":"الصورة"}</Text>
    </Pressable>:!!lines.length && <OrderTool testID="order-eye" icon="eye" label="صور المنتجات ومطابقتها"
      title={checked.length?"طابقت "+checked.length+" من "+lines.length:"الصور"} onPress={()=>setIndex(0)}/>}
  </View>;
  const done=checked.includes(item.id);
  const close=()=>{setZoom(false);if(onExit)onExit();else setIndex(null)};
  const move=(next:number)=>{setZoom(false);setIndex(next)};
  const available=!!src&&failed!==src;
  const multi=lines.length>1;
  const tight=height<710||width<355||fontScale>1.15;
  const pictureHeight=Math.max(150,Math.min(570,height-(multi?406:tight?320:326)));
  const mark=()=>{
    if(locked)return;
    setChecked(xs=>done?xs.filter(k=>k!==item.id):[...xs,item.id]);
    if(!done&&index<lines.length-1)move(index+1);
  };
  const match=!locked&&<Button field compact style={{flex:1,minWidth:106}} testID="order-inspection-match"
    label={done?"تراجع عن المطابقة":"طابقت القطع"} icon={tight?undefined:"checkc"} outline={done} onPress={mark}/>;
  const footer=<View style={[s.row,{gap:8,flexWrap:"wrap"}]}>
    {onReview||locked?<Button label={"مراجعة الطلب \u2066#"+order.order_no+"\u2069"} field style={{flex:1,minWidth:120}}
      icon={tight?undefined:"eye"} onPress={onReview??close}/>:match}
    <Button field compact style={{minWidth:tight?60:86}} icon={tight?undefined:"back"} testID="order-inspection-close" outline label="رجوع" onPress={close}/>
  </View>;
  const header=<View style={[s.row,{backgroundColor:colors.soft,borderRadius:12,paddingVertical:7,paddingHorizontal:12}]}>
    <Text style={{fontWeight:"700",color:colors.primary,writingDirection:"ltr"}}>{"\u2066#"+order.order_no+"\u2069"}</Text>
  </View>;
  return <Modal visible transparent onRequestClose={()=>zoom?setZoom(false):close()}>
    <Sheet edge="details" title="صور المنتجات" headerTools={header} onClose={close} footer={footer}>
      <View style={[s.row,{gap:6,flexWrap:"wrap"}]}>
        <Text style={{flex:1,minWidth:95,fontSize:14,fontWeight:"700"}}>{order.customer_name}{area?" · "+area:""}</Text>
        <Text style={s.muted} accessibilityLiveRegion="polite">الصنف {index+1} من {lines.length}</Text>
      </View>
      <Motion identity={item.id} fill={false}>
        <View style={{gap:10}}>
          <View style={{height:available?pictureHeight*(zoom?2:1):Math.min(270,pictureHeight),borderRadius:22,overflow:"hidden",
            backgroundColor:colors.card,borderColor:colors.border,borderWidth:1,padding:11,alignItems:"center",justifyContent:"center"}}>
            {available?<ScrollView horizontal key={String(zoom)+src} scrollEnabled={zoom} style={{width:"100%"}} contentContainerStyle={{flexGrow:1}}>
              <Pressable accessibilityRole="button" accessibilityLabel={zoom?"تصغير الصورة":"تكبير الصورة"} accessibilityState={{expanded:zoom}}
                onPress={()=>setZoom(!zoom)} style={{width:zoom?(Math.min(width,480)-50)*2:"100%",flexGrow:1}}>
                <Image key={src} source={{uri:src}} accessibilityLabel={item.products.name}
                  onError={()=>{setFailed(src);setZoom(false)}} resizeMode="contain"
                  style={{width:"100%",height:"100%",borderRadius:12}}/>
              </Pressable>
            </ScrollView>:<>
              <Icon name="unavailable" color={colors.warning} size={36}/>
              <Text style={{fontWeight:"700",marginTop:8}}>الصورة غير متاحة</Text>
            </>}
            {mismatch&&<Text style={{position:"absolute",top:10,right:10,fontSize:13,color:colors.warning,backgroundColor:colors.warningFill,
              paddingHorizontal:10,paddingVertical:5,borderRadius:10,fontWeight:"700"}}>صورة غير معتمدة</Text>}
            {available&&<Pressable accessibilityRole="button" accessibilityLabel={zoom?"العودة للحجم الأصلي":"عرض التفاصيل المكبّرة"}
              onPress={()=>setZoom(!zoom)} style={{position:"absolute",left:10,top:10,width:48,height:48,borderRadius:24,
                alignItems:"center",justifyContent:"center",backgroundColor:colors.soft}}>
              <Icon name={zoom?"minus":"search"}/>
            </Pressable>}
            <Text style={{position:"absolute",bottom:10,right:10,fontSize:14,color:"#fff",backgroundColor:colors.navy,
              paddingHorizontal:10,paddingVertical:5,borderRadius:10,fontWeight:"700"}}>{countAr(item.qty,PIECES)}</Text>
          </View>
          <View style={[s.row,{gap:10,flexWrap:"wrap",alignItems:"flex-start"}]}>
            <View style={{flex:1,minWidth:110}}>
              <Text style={{fontWeight:"700",fontSize:17}}>{item.products.name}</Text>
              <Text style={s.muted}>{sachetLine(item.products)||"الكمية × "+item.qty}</Text>
            </View>
            {!prefs.hideBalance&&<View>
              <Text style={{fontWeight:"700",fontVariant:["tabular-nums"]}}>{isFreeItem(item)?"هدية":money(item.unit_price,currency)}</Text>
              {!isFreeItem(item)&&<Text style={[s.muted,{textAlign:"left"}]}>للقطعة</Text>}
            </View>}
          </View>
          {multi&&<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[s.row,{gap:6}]}>
            {lines.map((line,i)=>{
              const row=line.product_id?images?.get(line.product_id):undefined;
              const preview=orderPhoto(line,row);
              return <Pressable key={line.id} accessibilityRole="button" accessibilityState={{selected:i===index}}
                accessibilityLabel={line.products.name+" · "+countAr(line.qty,PIECES)} onPress={()=>move(i)}
                style={{width:56,height:56,justifyContent:"center",alignItems:"center",backgroundColor:colors.card,
                  borderWidth:i===index?2:1,borderRadius:12,borderColor:i===index?colors.primary:colors.border}}>
                {preview&&!preview.mismatch&&preview.uri!==failed?<Image resizeMode="contain" source={{uri:preview.uri}} style={{width:46,height:46}}/>:<Icon name="box"/>}
                {checked.includes(line.id)&&<View style={{position:"absolute",bottom:0,right:0,borderRadius:11,backgroundColor:colors.paper}}><Icon name="checkc" size={17} color={colors.green}/></View>}
              </Pressable>;
            })}
          </ScrollView>}
          {(!available||locked)&&<View style={[s.row,{backgroundColor:colors.warningFill,padding:10,borderRadius:13,gap:7}]}>
            <Icon name="info" color={colors.warning} size={17}/>
            <Text style={{flex:1,color:colors.warning,fontSize:14}}>{blocked?"الطلب موقوف. الصور للمراجعة فقط.":mismatch?
              "اسم الصنف في المخزون «"+product?.products.name+"» مختلف. راجع الصنف قبل التجهيز.":"لا تتوفر صورة مؤكدة لهذا الصنف. طابق الاسم والكمية."}</Text>
          </View>}
        </View>
      </Motion>
      {(multi||!!onReview&&!locked)&&<View style={[s.row,{gap:5,flexWrap:"wrap"}]}>
        {multi&&<Button field compact outline label="السابق" disabled={index===0} onPress={()=>move(index-1)}/>}
        {onReview&&match}
        {multi&&<Button field compact outline label="التالي" disabled={index===lines.length-1} onPress={()=>move(index+1)}/>}
      </View>}
      {!locked&&<Text accessibilityLiveRegion="polite" style={s.muted}>طابقت {checked.length} من {lines.length} · فحص مؤقت لا يسجّل التسليم</Text>}
    </Sheet>
  </Modal>;
}

export function CashCheck({ order,currency,inline=false,suggest=false }:{order:Order;currency:string;inline?:boolean;suggest?:boolean}){
  const [raw,setRaw]=useState("");
  const [show,setShow]=useState(false);
  const {s,colors}=useTheme();
  const diff=amount(raw), due=cashDue(order);
  return <View style={{gap:6}}>
    {!inline&&<Pressable accessibilityRole="button" accessibilityState={{expanded:show}} onPress={()=>setShow(!show)}
      style={[s.row,{minHeight:48,gap:8,paddingHorizontal:9,borderRadius:12,backgroundColor:colors.soft}]}>
      <Icon name="cash" size={18} color={colors.primary}/>
      <Text style={{fontWeight:"700",flex:1}}>احسب الباقي</Text>
      <Text style={{color:colors.primary}}>{show?"طيّ":"فتح"}</Text>
    </Pressable>}
    {(inline||show)&&<>
      {suggest&&<View style={[s.row,{gap:6,flexWrap:"wrap"}]}>
        {tenderOptions(due).map(v=><Pressable key={v} accessibilityRole="button" accessibilityState={{selected:diff===v}}
          onPress={()=>setRaw(String(v))} style={{flexGrow:1,alignItems:"center",justifyContent:"center",borderRadius:13,minHeight:44,paddingHorizontal:9,
            backgroundColor:diff===v?colors.action:colors.soft}}>
          <Text style={{fontWeight:"700",color:diff===v?"#fff":colors.primary}}>{v===due?"المبلغ نفسه":money(v,"")}</Text>
        </Pressable>)}
      </View>}
      <TextInput value={raw} onChangeText={setRaw} keyboardType="number-pad" accessibilityLabel="النقد الذي أعطاك الزبون" placeholder="النقد الذي أعطاك الزبون" placeholderTextColor={colors.muted} style={s.input}/>
      <Text accessibilityLiveRegion="polite" style={{fontWeight:"700",color:diff!==null&&diff<due?colors.red:colors.text}}>
        {diff===null?"أدخل المبلغ للحساب فقط":diff<due?"ناقص "+money(due-diff,currency):diff===due?"المبلغ مطابق":"أعد للزبون "+money(diff-due,currency)}
      </Text>
    </>}
  </View>;
}
