import { BarcodeScanner } from "./BarcodeScanner";
import { FamilyArt, Tool } from "./FieldKit";
import { api } from "../services/api";
import {countAr, PRODUCTS} from "../domain/arabic";
// Captain private sales: the "+" gallery, the cart, the "my private orders" section and "my private profits".
// Motion follows the references: add-to-cart arc with a badge pulse (Motion UI 6 / Opus Motion), timed on the kit's
// duration.screen (320 ms, ease.inOut) with the thumbnail fading into the cart, the order jumping from the cart into
// the new section (arc + spring settle), and a 400 ms exit when it is delivered (Motion UI 3/7B). With reduced motion
// nothing moves, and a pressed card still dips at once.
import React, { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import {
  Animated,
  Easing,
  FlatList,
  Image,
  LayoutAnimation,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { vault } from "../services/vault";
import { useLiveRevision } from "../services/liveBus";
import { recentSales, suggestion } from "../domain/salePreset";
import { Button, UiContext, Sheet, Card, Empty, Icon, StatusBadge, TabLabel, Text, useMotion, useTheme } from "./primitives";
import { useAnimatedValue } from "./animation";
import Reanimated, { FadeOut, LayoutAnimationConfig, ReduceMotion } from "react-native-reanimated";
import { KIT_EASE_OUT } from "./easing";
import { Stepper } from "./EditItems";
import { money, ascii, date, amount } from "../domain/model";
import { cartProblem, cartTotals, privateMaxProfit, type CartLine } from "../domain/operations";
import { cartSavings, isFreeItem, privateQtyMax, productClearance, productOffer, saleBasket, saleFree, saleLine, saleOrderNext, saleOrderOffer } from "../domain/offers";
import { sachetMark, saleOpensBox } from "../domain/packs";
import { landRun, Landing, BasketBar, BasketGiftList, BasketGiftOffer, ClearanceNote, DailyDealCard, DiscountTag, readDailyDeals, FreeHint, FreeLine, FreeOfferTag, OfferCountdown, OfferPrice, OfferSavings, basketGiftImage, basketOfferCopy, discountSpoken, ease,
  freeLineNote, freeOfferSpoken, offerQtyLimit, basketNote, basketDroppedText, BasketBlocked, OrderOfferNext, OrderOfferReached, perOrderLabel, remainingHint, type BasketChoice, type BasketTier, type OrderTier } from "@naturecare/ui";
import { duration, pressTo } from "@naturecare/ui/src/motion";
import type { CatalogProduct, Order, SalesSummary } from "../domain/types";
import { ListLoading, SkeletonBlock, SummaryLoading } from "./Loading";

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}
const native = Platform.OS !== "web";
// The add-to-cart flight and the cart's pulse share one clock: the thumbnail lands after duration.screen and the cart
// icon swells as it arrives.
const FLIGHT_MS = duration.screen;

// The free pieces' slot under a cart line holds the kit's FreeLine or its FreeHint, never both. The line plays its own
// arrival and is taken away by the app with a short fade, as the kit's motion map asks (FreeOffer.tsx); the basket gift
// leaves the same way. The hint fades in and out. Opacity only, so the fades also play with reduced motion (gentler,
// not none), as the edit sheet's do (EditItems.tsx); nothing in the slot ever moves.
const freeOut = FadeOut.duration(duration.exit).easing(KIT_EASE_OUT).reduceMotion(ReduceMotion.Never);
const hintIn = { ms: duration.feedback, gentle: true } as const;
// The hint leaves faster than it came (180ms in, 120ms out), as every exit in the kit does.
const hintOut = FadeOut.duration(duration.press).easing(KIT_EASE_OUT).reduceMotion(ReduceMotion.Never);

/* ---------- gallery ---------- */
export function SaleGallery({
  scope, orders, customize, repeat, notify, goBack, sales, families, offline,
  products,
  error,
  withProfit,
  currency,
  cart,
  onAdd,
  onRetry,
  header,
  daily,
}: {
  scope:string; goBack:()=>void; sales:()=>void;
  orders:Order[];
  customize:()=>void;
  repeat:(order:Order,products:CatalogProduct[])=>void;
  families:{name:string;total:number;available:number}[];
  offline:boolean;
  notify:(message:string)=>void;
  products: CatalogProduct[] | null;
  /** captain_sale_directory's daily_deals: today's 24-hour offer, drawn above the products (8 December 2026). */
  daily?: unknown;
  error: string;
  withProfit: boolean;
  currency: string;
  cart: CartLine[];
  onAdd: (p: CatalogProduct, from: Rect | null) => void;
  onRetry: () => void;
  header?: React.ReactNode;
}) {
  const { colors, s } = useTheme();
  const { width } = useWindowDimensions();
  const [{text:query, exactId}, search] = useState<{text:string; exactId?:string}>({text:""});
  const setQuery = (text:string) => search({text});
  const [category, setCategory] = useState<string | null>(null);
  const {prefs}=React.useContext(UiContext);
  const [chosenMode,choose]=useState<typeof prefs.saleStart>();
  const [layout,changeLayout]=useState<typeof prefs.saleLayout>();
  const [scanner,setScanner]=useState(false);
  const [selected,inspect]=useState("");

  const storage="sale-favourites-"+scope;
  const [saved,store]=useState<string[]|null>(null);
  const saving=useRef(false);
  useEffect(()=>{
    let live=true;
    void vault.get<string[]>(storage).then(ids=>{if(live)store(Array.isArray(ids)?ids:[]);}).catch(()=>{if(live)store([]);});
    return ()=>{live=false};
  },[storage]);
  const favourites=useMemo(()=>new Set(saved),[saved]);
  const favourite=async(id:string)=>{
    if(!saved||saving.current)return;
    saving.current=true;
    const ids=favourites.has(id)?saved.filter(x=>x!==id):[...saved,id];
    try{await vault.set(storage,ids);store(ids);}
    catch{notify("تعذّر حفظ المفضّلة على الجهاز");}
    finally{saving.current=false;}
  };
  const last=useMemo(()=>recentSales(orders),[orders]);
  const recent=useMemo(()=>new Set(last.flatMap(o=>o.order_items.filter(i=>!isFreeItem(i)).map(i=>i.product_id).filter((id):id is string=>!!id))),[last]);
  const queryText=ascii(query.trim()).toLowerCase();
  const mode=chosenMode??((prefs.saleStart==="fav"&&!favourites.size)||(prefs.saleStart==="recent"&&!recent.size)?"catalog":prefs.saleStart);
  const categories=useMemo(()=>families.filter(c=>!prefs.saleAvailable||c.available>0),[families,prefs.saleAvailable]);
  const directory=mode==="catalog"&&!queryText&&!category;
  const criteria=useMemo(()=>({available:prefs.saleAvailable,...(exactId?{ids:[exactId]}:queryText?{search:queryText}
    :mode==="fav"?{ids:Array.from(favourites)}:mode==="recent"?{ids:Array.from(recent)}:category?{category}:{})}),
    [exactId,queryText,mode,category,recent,favourites,prefs.saleAvailable]);
  const key=JSON.stringify(criteria);
  type Result={key:string;source:CatalogProduct[]|null;rows:CatalogProduct[];boxes:CatalogProduct[];total:number};
  const [results,setResults]=useState<Result|null>(null);
  const [problem,setProblem]=useState("");
  const [retry,again]=useState(0);
  const [more,setMore]=useState(false);
  const [repeating,setRepeating]=useState(false);
  const generation=useRef(0);
  const scanned=useRef<Result|null>(null);
  // Keep the measured list mounted during a stock refresh. Only the cards from the
  // current read can expose prices, receive a tap or open the product detail sheet.
  const sameList=!offline&&!error&&!directory&&results?.key===key?results:null;
  const current=products&&sameList?.source===products?sameList:null;
  const retained=current??(!problem?sameList:null);
  const refreshing=!!retained&&!current;
  const shown=retained?.rows??[];
  const focus=current?.rows.find(p=>p.id===selected);
  const loadedCount=useEffectEvent(()=>results?.key===key?results.rows.length:0);
  const alive=useRef(true);
  const latest=useRef({cart,products,offline});
  useEffect(()=>{latest.current={cart,products,offline};},[cart,products,offline]);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[]);
  useEffect(()=>{
    const seq=++generation.current;
    let active=true;
    const wanted=loadedCount();
    const fresh=scanned.current;
    scanned.current=null;
    const reuse=products&&!offline&&!directory&&fresh?.source===products&&fresh.key===key;
    queueMicrotask(()=>{
      if(!active)return;
      setProblem("");setMore(false);
      setResults(old=>reuse?fresh:!directory&&old?.key===key?{...old,source:null}:null);
    });
    if(!products||offline||directory||reuse)return ()=>{active=false;};
    const read=async()=>{
      const filter=JSON.parse(key);
      const rows:CatalogProduct[]=[], boxes:CatalogProduct[]=[];
      let total:number|undefined;
      // Refresh exactly the previously opened pages for this filter. Publish them
      // together so a partial response never truncates the scroller to one page.
      do {
        const page=await api.saleSelection(filter,rows.length);
        if(!active||seq!==generation.current)return;
        if(total!==undefined&&total!==page.total)throw Error("تغيّر ترتيب الأصناف. أعد المحاولة.");
        total=page.total;
        rows.push(...page.products);
        boxes.push(...page.boxes);
        if(!page.products.length)break;
      } while(rows.length<Math.min(wanted,total));
      if(new Set(rows.map(p=>p.id)).size!==rows.length)throw Error("تغيّر ترتيب الأصناف. أعد المحاولة.");
      setResults({key,source:products,rows,total,boxes});
    };
    const clock=setTimeout(()=>{
      void read().catch(e=>{if(active&&seq===generation.current)setProblem(e.message)});
    },queryText&&!exactId&&!wanted?230:0);
    return ()=>{active=false;clearTimeout(clock)};
  },[key,products,offline,directory,retry,queryText,exactId]);
  const loadMore=async()=>{
    if(!current||more||!products||offline||current.rows.length>=current.total)return;
    const seq=generation.current;
    setMore(true);setProblem("");
    try{
      const r=await api.saleSelection(criteria,current.rows.length);
      if(!alive.current||seq!==generation.current)return;
      // A stock change can reorder the next page before its live invalidation arrives.
      // Refresh this selection if the pages overlap instead of mounting two cards for one ID.
      const prior=new Set(current.rows.map(p=>p.id));
      if(current.total!==r.total||r.products.some(p=>prior.has(p.id))){
        again(n=>n+1);
        return;
      }
      setResults({key,source:products,rows:[...current.rows,...r.products],
        total:r.total,boxes:[...current.boxes,...r.boxes]});
    }catch(e){if(alive.current&&seq===generation.current)setProblem((e as Error).message)}
    finally{if(alive.current&&seq===generation.current)setMore(false)}
  };
  const duplicate=async(order:Order)=>{
    if(repeating||offline||cart.length)return;
    setRepeating(true);
    try{
      const ids=Array.from(new Set(order.order_items.filter(i=>!isFreeItem(i)).map(i=>i.product_id).filter((id):id is string=>!!id)));
      const rows:CatalogProduct[]=[];
      for(let index=0;index<ids.length;index+=32){
        const {products:part}=await api.saleSelection({ids:ids.slice(index,index+32)});
        rows.push(...part);
        if(!alive.current||latest.current.cart.length||latest.current.offline)return;
        if(products!==latest.current.products){notify("تغيّر المخزون. أعد مراجعة البيع.");return;}
      }
      repeat(order,rows);
    }catch(e){if(alive.current)notify((e as Error).message)}
    finally{if(alive.current)setRepeating(false)}
  };
  const waiting=!refreshing&&!error&&!problem&&!offline&&(!products||(!directory&&!current));
  const title=queryText?"نتائج البحث":mode==="fav"?"المفضّلة":mode==="recent"?"آخر المبيعات":category||"اختر التصنيف";
  const list=(layout??prefs.saleLayout)==="list"||width<335;
  const tile = Math.floor((Math.min(width, 760) - 16 * 2 - 12) / 2);
  const counts=useMemo(()=>new Map(cart.map(l=>[l.product.id,l.qty])),[cart]);
  const inCart = (id: string) => counts.get(id) || 0;
  // Show the daily offer's name, but keep the precise item selected even if two products share that name.
  const deals = useMemo(() => readDailyDeals(daily), [daily]);
  const today = deals.live ? (products || []).find((p) => p.id === deals.live!.product_id) : undefined;
  const todayDeal = today && productOffer(today);
  return (
    <>
    <FlatList
      key={list?"list":"grid"}
      initialNumToRender={6}
      maxToRenderPerBatch={6}
      windowSize={7}
      data={shown}
      keyExtractor={(p) => p.id}
      numColumns={list?1:2}
      columnWrapperStyle={list?undefined:{ gap: 12, flexDirection: "row-reverse" }}
      contentContainerStyle={[s.content, {paddingHorizontal:list?12:16,paddingTop:6, gap: list?7:12, paddingBottom: 140 }]}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={
        <View style={{ gap: 7 }}>
          {header}
          <View style={[s.row,{gap:4}]}>
            <Tool icon="back" label={queryText?"العودة من البحث":category?"عودة للتصنيفات":"رجوع من البيع الخاص"} onPress={()=>{if(queryText)setQuery("");else if(category)setCategory(null);else goBack()}}/>
            <View style={{flex:1}}><Text accessibilityRole="header" style={{fontWeight:"700",fontSize:19}}>بيع خاص</Text>
            <Text style={{fontSize:12,color:colors.muted}}>{withProfit?"مع الربح":"بسعر الإدارة"}</Text></View>
            <Tool icon="replyHistory" label="مبيعاتي" caption={width>=390?"مبيعاتي":undefined} onPress={sales}/>
            <Tool testID="sale-settings" label="تفضيلات البيع" caption={width>=390?"الإعدادات":undefined} icon="sliders" onPress={customize}/>
          </View>
          <View style={[s.row,{gap:7}]}>
            <View style={[s.row,{minHeight:48,flex:1,borderRadius:14,backgroundColor:colors.card,borderColor:colors.border,borderWidth:1,paddingHorizontal:9}]}>
              <Icon name="search" size={18}/><TextInput value={query} onChangeText={setQuery} accessibilityLabel="ابحث عن منتج" testID="sale-search"
                placeholder="اسم المنتج، الرمز أو الباركود" placeholderTextColor={colors.muted} style={{flex:1,textAlign:"right",minHeight:46,color:colors.text}}/>
              {!!query&&<Tool icon="x" label="مسح البحث" onPress={()=>setQuery("")}/>}
            </View>
            <Tool icon="scan" label="مسح باركود البيع" disabled={offline||!products} onPress={()=>setScanner(true)}/>
          </View>
          <View style={[s.row,{gap:5}]}>
            <View style={[s.row,{flex:1,gap:2,backgroundColor:colors.card,borderColor:colors.border,borderWidth:1,borderRadius:14,padding:3}]}>
              {([["fav","المفضّلة"],["recent","الأخيرة"],["catalog","التصنيفات"]] as const).map(([id,label])=>
                <Pressable key={id} accessibilityRole="button" accessibilityState={{selected:mode===id&&!queryText}} onPress={()=>{choose(id);setCategory(null);setQuery("");}}
                  style={{flex:1,minHeight:48,paddingHorizontal:1,borderRadius:12,alignItems:"center",justifyContent:"center",backgroundColor:mode===id&&!queryText?colors.primary:colors.card}}>
                  <Text style={{fontWeight:"700",fontSize:13,color:mode===id&&!queryText?"#fff":colors.muted}}>{label}</Text></Pressable>)}
            </View>
            {width>=335&&<Tool icon={list?"grid":"boxes"} label={list?"عرض الشبكة":"عرض القائمة"} onPress={()=>changeLayout(list?"grid":"list")}/>}
          </View>
          <View style={[s.row,{gap:5,flexWrap:"wrap",minHeight:39}]}>
            <Text style={{fontWeight:"700",flex:1,fontSize:15}}>{title}{retained?" · "+retained.total:""}</Text>
            {last[0] && !cart.length && (products||refreshing) && <Pressable accessibilityRole="button" testID="sale-repeat" disabled={!products||repeating||offline} onPress={()=>void duplicate(last[0])} style={[s.row,{minHeight:48}]}>
              <Icon name="replyHistory" size={16}/><Text style={{color:colors.primary,fontSize:14,fontWeight:"700"}}>{repeating?"مراجعة الأسعار…":"كرّر بيع #"+last[0].order_no}</Text></Pressable>}
          </View>
          {!!deals.live && directory && (
            <DailyDealCard deals={deals} price={today ? money(today.admin_price, currency) : undefined}
              regular={todayDeal?.regular != null ? money(todayDeal.regular, "") : undefined}
              icons={{ clock: (ink) => <Icon name="hourglass" size={15} color={ink} />, image: (ink) => <Icon name="box" size={26} color={ink} />,
                next: (ink) => <Icon name="calendar" size={14} color={ink} /> }}
              onOpen={today && !offline ? () => { setCategory(null); search({text:today.name,exactId:today.id}); } : undefined} />
          )}
          {directory&&!!products&&<Landing from={{y:7}} ms={190} testID="sale-directory">
            <View style={[s.row,{gap:8,flexWrap:"wrap"}]}>
              {categories.map((c,index)=><Pressable key={c.name} testID={"sale-category-"+index}
                accessibilityRole="button" accessibilityLabel={c.name} accessibilityHint="عرض منتجات التصنيف"
                disabled={offline} onPress={()=>{choose("catalog");setCategory(c.name)}}
                style={({pressed})=>[s.card,s.row,{gap:8,minHeight:73,paddingHorizontal:9,paddingVertical:9,flexGrow:1,
                  flexBasis:width<345||prefs.font==="large"?"100%":"47%",backgroundColor:pressed?colors.soft:colors.card}]}>
                <FamilyArt name={c.name}/>
                <View style={{flex:1,minWidth:0,gap:2}}>
                  <Text style={{fontWeight:"700",color:colors.text,fontSize:14.5,lineHeight:21}}>{c.name}</Text>
                  <Text style={{fontSize:12.5,color:colors.muted}}>{countAr(prefs.saleAvailable?c.available:c.total,PRODUCTS)}</Text>
                </View>
              </Pressable>)}
            </View>
            {!categories.length&&<Empty title="لا تصنيفات متاحة حالياً" detail="جرّب البحث أو حدّث قائمة التصنيفات"/>}
          </Landing>}
          {!queryText&&category&&mode==="catalog"&&<Pressable accessibilityRole="button" testID="sale-browse"
            accessibilityLabel="تغيير التصنيف" style={[s.row,{minHeight:48,gap:7,borderRadius:14,backgroundColor:colors.soft,paddingHorizontal:12}]}
            onPress={()=>setCategory(null)}><Icon name="grid" size={18}/><Text style={{fontWeight:"700",color:colors.primary}}>تغيير التصنيف</Text></Pressable>}
          {!!(error||problem||offline)&&<View style={{gap:8}}>
            <Text accessibilityRole="alert" style={{color:colors.red}}>{offline?"تحتاج اتصالاً لتحديث الأسعار والكميات.":error||problem}</Text>
            {!offline&&<Button label="إعادة المحاولة" outline icon="refresh" onPress={()=>{if(error)onRetry();else if(current)void loadMore();else again(n=>n+1)}}/>}
          </View>}
          {waiting&&<ListLoading label={directory?"جارٍ تحميل التصنيفات":"جارٍ تحميل الأصناف"} count={3} lines={1}/>}
        </View>
      }
      ListEmptyComponent={!directory&&current&&!offline&&!problem&&!error?<Empty title="لا منتجات مطابقة" detail={!queryText&&mode==="fav"?"اختر النجمة بجانب المنتج لإضافته هنا.":!queryText&&mode==="recent"?"ستظهر هنا أصناف مبيعاتك الخاصة.":"جرّب اسماً أو تصنيفاً آخر."}/>:undefined}
      ListFooterComponent={retained&&retained.total>shown.length&&!problem?<Button testID="sale-more" label={more||refreshing?"جارٍ جلب الأصناف…":"عرض المزيد"} icon="chev" outline disabled={more||refreshing} onPress={()=>void loadMore()}/>:undefined}
      renderItem={({ item }) => (
        <View style={{width:list?"100%":tile}}>
          <View pointerEvents={refreshing?"none":"auto"} aria-hidden={refreshing} style={{flexGrow:1,opacity:refreshing?0:1}}>
          <GalleryCard p={item} size={tile} list={list} quick={prefs.saleQuick} withProfit={withProfit} currency={currency} count={inCart(item.id)}
            refreshing={refreshing}
            onAdd={(p,from)=>{
              if(!current||!alive.current||latest.current.products!==products||latest.current.offline)return;
              if(prefs.saleQuick)onAdd(p,from);else inspect(p.id);
            }}
            opensBox={saleOpensBox(item, retained?.boxes ?? [], inCart(item.id) + 1)} />
          <Pressable accessibilityRole="button" accessibilityLabel={"تفضيل "+item.name} accessibilityState={{selected:favourites.has(item.id)}}
            disabled={!saved||refreshing} onPress={()=>void favourite(item.id)}
            style={{position:"absolute",bottom:list?9:3,left:list?51:3,minWidth:44,minHeight:44,justifyContent:"center",alignItems:"center"}}>
            <Text style={{fontSize:23,color:favourites.has(item.id)?colors.warning:colors.muted}}>{favourites.has(item.id)?"★":"☆"}</Text>
          </Pressable>
          </View>
          {refreshing&&<View accessible accessibilityRole="progressbar" accessibilityLabel="تحديث الأسعار والكميات"
            style={[s.card,{position:"absolute",top:0,bottom:0,right:0,left:0,gap:9,justifyContent:"center",alignItems:"flex-end"}]}>
            <SkeletonBlock width="65%" height={14}/><SkeletonBlock width="40%" height={11}/>
          </View>}
        </View>
      )}
    />
    {scanner&&<Modal visible transparent onRequestClose={()=>setScanner(false)}>
      <BarcodeScanner title="البحث بالباركود" hint="امسح الصنف لمراجعة السعر والكمية قبل إضافته." onClose={()=>setScanner(false)}
        onCode={async code=>{
          const result=await api.saleSelection({barcode:ascii(code).trim()});
          const match=result.products[0];
          if(!match)return {kind:"missing",title:"الصنف غير موجود"};
          if(match.available<=0&&prefs.saleAvailable)return {kind:"missing",title:"نفد الصنف"};
          if(products&&latest.current.products===products&&!latest.current.offline){
            const next={key:JSON.stringify({available:prefs.saleAvailable,ids:[match.id]}),
              source:products,rows:[match],total:1,boxes:result.boxes};
            // Reuse the exact scan. A partial text query could also return other barcodes.
            scanned.current=next.key===key?null:next;
            setResults(next);
          }
          search({text:code,exactId:match.id});setScanner(false);
          return {kind:"close"};
        }}/>
    </Modal>}
    {focus && <Sheet title={focus.name} onClose={()=>inspect("")}>
      <Text>المتاح {focus.available} · في السلة {inCart(focus.id)}</Text>
      <Text>سعر الإدارة {money(focus.admin_price,currency)}</Text>
      {withProfit && <Text>سقف الربح {money(privateMaxProfit(focus),currency)} · المقترح {money(suggestion(focus,prefs),currency)}</Text>}
      <Button label="أضف قطعة" disabled={inCart(focus.id)>=privateQtyMax(focus)} onPress={()=>{inspect("");onAdd(focus,null);}}/>
    </Sheet>}
    </>
  );
}

function GalleryCard({
  list,quick,refreshing,
  p,
  size,
  withProfit,
  currency,
  count,
  onAdd,
  opensBox = false,
}: {
  list:boolean;
  quick:boolean;
  refreshing:boolean;
  p: CatalogProduct;
  size: number;
  withProfit: boolean;
  currency: string;
  count: number;
  onAdd: (p: CatalogProduct, from: Rect | null) => void;
  /** A sachet whose next piece is opened from a closed box (docs/packs.ar.md): said quietly under the price. */
  opensBox?: boolean;
}) {
  const { colors, s } = useTheme();
  const image = useRef<any>(null);
  // A time-limited discount: the owed price is the offer's, with the regular one struck; its limits bound the count.
  const deal = productOffer(p);
  // A free-piece offer (1+1, 2+1, a gift) on the product: its tag on the picture, its terms said with the name.
  const free = saleFree(p);
  // A clearance (8 December 2026): its pieces left and the governorates where it is found. (Free delivery for a product
  // is not shown: a private sale has no delivery fee.)
  const clearance = productClearance(p);
  const max = privateQtyMax(p);
  const out = max - count <= 0;
  const press = useAnimatedValue(1);
  const motion = useMotion();
  const cap = privateMaxProfit(p);
  return (
    <Animated.View style={{ width: list?"100%":size,flexGrow:1,transform: [{ scale: press }] }}>
      <Pressable
        testID={refreshing?undefined:"sale-product-" + p.id}
        accessibilityRole="button"
        accessibilityLabel={`${p.name}، ${free ? `${freeOfferSpoken(free)}، ` : ""}${deal ? `عرض «${deal.offer.title}»، ${discountSpoken(deal.offer)}، ` : ""}${deal?.regular != null ? `السعر قبل العرض ${money(deal.regular, currency)}، السعر الآن ` : ""}${money(p.admin_price, currency)}، المتاح ${p.available}${opensBox && !out ? "، يُفتح من علبة" : ""}`}
        accessibilityHint={out ? "لا كمية متاحة" : quick?"يضيف قطعة إلى السلة":"يفتح تفاصيل الصنف"}
        disabled={out||refreshing}
        onPressIn={() => pressTo(press, 0.95, duration.press, !motion)}
        onPressOut={() => pressTo(press, 1, duration.feedback, !motion)}
        onPress={() => {
          const node = image.current as any;
          if (node?.measureInWindow) node.measureInWindow((x: number, y: number, width: number, height: number) => onAdd(p, { x, y, width, height }));
          else onAdd(p, null);
        }}
        // The card fills its row, so an offer's extra line (time left) keeps the cards of a row the same height.
        style={[s.card, { flexGrow: 1, padding: list?11:10,paddingLeft:list?98:10, paddingBottom:list?11:48, flexDirection:list?"row-reverse":"column", gap: 6, opacity: out ? 0.55 : 1 }]}
      >
        <View ref={image} collapsable={false} style={{ width: list?(deal||free?76:48):"100%", aspectRatio: 1, borderRadius: 14, overflow: "hidden", backgroundColor: colors.soft }}>
          {p.image ? (
            <Image source={{ uri: p.image }} style={{ width: "100%", height: "100%" }} resizeMode="cover" />
          ) : (
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ fontSize: 32, fontWeight: "700", color: colors.primary }}>{p.name.slice(0, 1)}</Text>
            </View>
          )}
          {count > 0 && (
            <View style={{ position: "absolute", top: 8, left: 8, minWidth: 28, height: 28, borderRadius: 14, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 }}>
              <Text style={{ fontWeight: "700", color: colors.onAccent, fontSize: 13 }}>{count}</Text>
            </View>
          )}
          {free ? <FreeOfferTag offer={free} size="small" testID={"sale-free-" + p.id} style={{ position: "absolute", top: 8, right: 8 }} />
            : deal && <DiscountTag offer={deal.offer} size="small" style={{ position: "absolute", top: 8, right: 8 }} />}
        </View>
        {list&&<View pointerEvents="none" style={{position:"absolute",left:8,bottom:9,width:42,height:42,borderRadius:12,backgroundColor:colors.soft,justifyContent:"center",alignItems:"center"}}><Icon name={quick?"plus":"chev"} size={18}/></View>}
        <View style={{flex:1,gap:list?0:5}}>
        <Text numberOfLines={2} style={{ fontWeight: "700", fontSize:list?15:16,minHeight: list?24:44 }}>{p.name}</Text>
        {deal ? (
          <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ gap: 2 }}>
            <OfferPrice size="compact" color={colors.text} accessible={false} amount={money(p.admin_price, currency)} drawKey={`sale:${p.id}:${deal.offer.id}`}
              regular={deal.regular == null ? undefined : money(deal.regular, "")} testID={"sale-offer-" + p.id} />
            <OfferCountdown endsAt={deal.offer.ends_at} size={11} />
          </View>
        ) : (
          <Text style={{ fontWeight: "700",fontSize:list?14:16,color:colors.primary, fontVariant: ["tabular-nums"] }}>{money(p.admin_price, currency)}{list&&!out?" · متاح "+(max-count):""}</Text>
        )}
        {clearance && <ClearanceNote remaining={clearance.remaining} total={clearance.total_limit} provinces={clearance.provinces} size={12}
          testID={"sale-clearance-" + p.id} />}
        {opensBox && !out ? (
          <View testID={"sale-opens-box-" + p.id} style={[s.row, { gap: 4 }]}>
            <Icon name="unpack" size={13} color={colors.muted} />
            <Text numberOfLines={1} style={{ flexShrink: 1, color: colors.muted, fontSize: 12 }}>يُفتح من علبة</Text>
          </View>
        ) : null}
        <View style={[s.row, { justifyContent: "space-between", marginTop: "auto" }]}>
          {(!list||out||!!deal)&&<Text style={[s.muted, { fontSize: 12 }]}>{out ? (p.available && max < p.available ? "بلغت حد العرض" : p.available ? "كلها في السلة" : "نفد") : "المتاح " + (max - count)}</Text>}
          {withProfit && cap > 0 && <Text style={[s.muted, { fontSize: 12 }]}>{deal ? "سقف العرض " : "ربح حتى "}{money(cap, "")}</Text>}
        </View>
        </View>
      </Pressable>
    </Animated.View>
  );
}

/* ---------- floating cart and the add-to-cart flight ---------- */
export function CartButton({
  count,
  total,
  currency,
  onPress,
  anchor,
  bottom = 92,
}: {
  count: number;
  total: number;
  currency: string;
  onPress: () => void;
  anchor: React.RefObject<View | null>;
  bottom?: number;
}) {
  const { colors, s } = useTheme();
  const pulse = useAnimatedValue(1);
  const motion = useMotion();
  const last = useRef(count);
  // One pulse per landing. Animated.delay runs on its own value, so starting the next sequence would not stop one that
  // is still waiting: keep the running one and stop it first, so rapid adds never stack two pulses on the icon.
  const run = useRef<Animated.CompositeAnimation | null>(null);
  useEffect(() => {
    if (count > last.current && motion) {
      run.current?.stop();
      run.current = Animated.sequence([
        Animated.delay(FLIGHT_MS),
        Animated.timing(pulse, { toValue: 1.18, duration: duration.press, easing: ease.out, useNativeDriver: native }),
        Animated.spring(pulse, { toValue: 1, useNativeDriver: native, speed: 18, bounciness: 10 }),
      ]);
      run.current.start();
    }
    last.current = count;
  }, [count, motion, pulse]);
  useEffect(() => () => run.current?.stop(), []);
  if (!count) return null;
  return (
    <Pressable
      testID="sale-cart"
      accessibilityRole="button"
      accessibilityLabel={`السلة، ${count} قطعة، ${money(total, currency)}`}
      onPress={onPress}
      style={{ position: "absolute", left: 16, right: 16, bottom }}
    >
      <View style={[s.row, { backgroundColor: colors.navy, borderRadius: 28, minHeight: 56, paddingHorizontal: 18, gap: 10 }]}>
        <Animated.View ref={anchor as any} collapsable={false} style={{ transform: [{ scale: pulse }] }}>
          <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center" }}>
            <Icon name="cart" size={20} color={colors.onAccent} />
          </View>
        </Animated.View>
        <Text style={{ color: "#fff", fontWeight: "700", flex: 1 }}>السلة · {count} قطعة</Text>
        <Text style={{ color: "#fff", fontWeight: "700", fontVariant: ["tabular-nums"] }}>{money(total, currency)}</Text>
      </View>
    </Pressable>
  );
}

/** A thumbnail flies along an arc from where it was tapped to a target, shrinking to 0.3 and fading out over the last
 *  30% so it melts into the target (duration.screen, ease.inOut: a move on screen), then removes itself. */
export function Flight({ from, to, image, label, onEnd }: { from: Rect; to: Rect; image?: string | null; label: string; onEnd: () => void }) {
  const { colors } = useTheme();
  const t = useAnimatedValue(0);
  // The parent passes a new onEnd on every render: keep the latest in a ref and start the flight once, on mount. A
  // re-render must neither restart the flight nor end it, and only a flight that lands removes itself, so one stopped
  // because a newer flight replaced it never removes the newer one.
  const end = useRef(onEnd);
  useEffect(() => { end.current = onEnd; }, [onEnd]);
  useEffect(() => {
    return landRun(Animated.timing(t, { toValue: 1, duration: FLIGHT_MS, easing: ease.inOut, useNativeDriver: native }), () => end.current(), FLIGHT_MS);
  }, [t]);
  const size = 56;
  const sx = from.x + from.width / 2 - size / 2,
    sy = from.y + from.height / 2 - size / 2,
    ex = to.x + to.width / 2 - size / 2,
    ey = to.y + to.height / 2 - size / 2;
  const lift = Math.min(160, Math.abs(ex - sx) / 2 + 80);
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        width: size,
        height: size,
        borderRadius: 16,
        overflow: "hidden",
        backgroundColor: colors.soft,
        zIndex: 1000,
        elevation: 12,
        opacity: t.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 1, 0] }),
        transform: [
          { translateX: t.interpolate({ inputRange: [0, 1], outputRange: [sx, ex] }) },
          { translateY: t.interpolate({ inputRange: [0, 0.45, 1], outputRange: [sy, Math.min(sy, ey) - lift, ey] }) },
          { scale: t.interpolate({ inputRange: [0, 0.2, 1], outputRange: [1, 1.05, 0.3] }) },
        ],
      }}
    >
      {image ? (
        <Image source={{ uri: image }} style={{ width: size, height: size }} />
      ) : (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ fontWeight: "700", color: colors.primary, fontSize: 22 }}>{label.slice(0, 1)}</Text>
        </View>
      )}
    </Animated.View>
  );
}

/* ---------- cart ---------- */
export function CartForm({
  onClose,closeRef,
  note,setNote,giftId,setGiftId,customize,stale,reload,
  lines,
  tiers = [],
  orderTiers = [],
  withProfit,
  currency,
  readonly,
  onChange,
  onSubmit,
}: {
  onClose:()=>void;
  closeRef:React.MutableRefObject<(() => void) | null>;
  note:string; setNote:(v:string)=>void;
  giftId:string|null; setGiftId:(v:string|null)=>void;
  customize:()=>void; stale?:string; reload:()=>void;
  lines: CartLine[];
  /** captain_catalog's live basket gift tiers (phase 6). */
  tiers?: readonly BasketTier[];
  /** captain_catalog's tiers that take a discount off the order (stage C2, order_offers). */
  orderTiers?: readonly OrderTier[];
  withProfit: boolean;
  currency: string;
  readonly: boolean;
  onChange: (lines: CartLine[]) => void;
  /** Sends the sale with the basket gift he picked (its product id), if any. */
  onSubmit: (note: string, gift: string | null) => Promise<void>;
}) {
  const { colors, s } = useTheme();
  const motion = useMotion();
  const {width}=useWindowDimensions();
  const [first] = useState(lines); // the cart as the sheet opened with it
  const [quote,setQuote]=useState(false),
    [giftDropped, setGiftDropped] = useState(""),
    [saving, setSaving] = useState(false),
    [texts, setTexts] = useState<Record<string, string>>({});
  // Basket gifts (phase 6): the cart's console value toward the next tier. The gift is for sales without offers (owner,
  // 8 December 2026): a cart with an offer is offered none, and the card names the offers that keep it away.
  const basket = saleBasket(lines, tiers);
  // The basket gift is a suggestion (owner, 7 December 2026): none is added until he picks one of the gifts of every tier
  // the cart reaches. A pick the cart no longer reaches, or that an offer now keeps away, is dropped, and said.
  const choices = basket?.gifts ?? [];
  const gift = giftId ? choices.find((g) => g.product_id === giftId) ?? null : null;
  if (giftId && !gift) {
    setGiftId(null);
    setGiftDropped(basketDroppedText(basket, "him"));
  }
  const totals = cartTotals(lines, withProfit);
  const problem = cartProblem(lines, withProfit);
  // What the customer saves on the offer lines (regular price less the offer's).
  const saved = cartSavings(lines);
  // The basket tier's order discount (stage C2): off what the customer pays and what he owes, never his profit. With a
  // gift picked only the gift's tier applies. The server counts the same lines and says the last word with the sale.
  const tierOff = saleOrderOffer(lines, orderTiers, gift?.tier_id ?? null);
  const tierNext = saleOrderNext(lines, orderTiers, gift?.tier_id ?? null);
  const off = tierOff?.discount ?? 0;
  const update = (id: string, patch: Partial<CartLine>) =>
    onChange(lines.map((l) => (l.product.id === id ? { ...l, ...patch } : l)).filter((l) => l.qty > 0));
  // Nothing in the cart fades in when the sheet opens (`first`). When the whole cart or one of its lines goes, the
  // free-piece fades inside it are skipped (skipExiting): Reanimated would otherwise keep the removed card on screen
  // until a child's fade ends.
  const footer=(
    <View style={[s.row,{gap:10}]} testID="cart-footer">
      <View style={{flex:1,minWidth:0}}>
        <Text style={{color:colors.muted,fontSize:12}}>المبلغ من الزبون</Text>
        <Text testID="cart-total" accessibilityLiveRegion="polite" adjustsFontSizeToFit minimumFontScale={0.75}
          style={{fontWeight:"700",color:colors.primary,fontSize:width<360?15:17,fontVariant:["tabular-nums"]}}>
          {stale?"بانتظار التحديث":money(totals.total-off,currency)}
        </Text>
      </View>
      <Button compact style={{width:"46%"}} label={saving?"جارٍ الإنشاء…":"إتمام الطلب"}
        icon={width>=360?"check":undefined} testID="cart-submit"
        disabled={readonly || saving || !!problem || !!stale}
        onPress={() => {
          setSaving(true);
          void onSubmit(note, gift?.product_id ?? null).finally(() => setSaving(false));
        }}
      />
    </View>
  );
  return (
    <Sheet title="سلة البيع الخاص" onClose={onClose} closeRef={closeRef} closeDisabled={saving} footer={footer}>
    <LayoutAnimationConfig skipExiting>
    <View style={{ gap: 12 }}>
      <View style={[s.row,{gap:6,flexWrap:"wrap"}]}>
        <Button testID="sale-quote" label="عرض للزبون" icon="eye" outline disabled={!!problem||!!stale||saving} onPress={()=>setQuote(true)}/>
        <Button label="تفضيلات البيع" outline icon="sliders" disabled={saving} onPress={customize}/>
      </View>
      {!!stale && <View><Text style={{color:colors.warning}}>{stale}</Text>
        <Button label="تحديث السلة" outline onPress={reload} disabled={saving}/></View>}
      {readonly && <Text style={s.muted}>الإنشاء يحتاج اتصالاً. تبقى السلة مفتوحة.</Text>}
      {quote && <Modal visible animationType={motion?"fade":"none"} onRequestClose={()=>setQuote(false)}>
        <View style={{flex:1,backgroundColor:colors.bg,paddingVertical:44,paddingHorizontal:18,gap:16}} testID="customer-quote">
          <Text style={s.pageTitle}>ملخّص الطلب</Text>
          <ScrollView contentContainerStyle={{gap:12}}>
            {lines.map(l=>{
              const sale=saleLine(l.product,l.qty,withProfit?l.profit:0);
              return <View style={s.card} key={l.product.id}>
                {!!l.product.image&&<Image source={{uri:l.product.image}} resizeMode="contain" style={{width:64,height:64,borderRadius:12}}/>}
                <Text style={{fontWeight:"700"}}>{l.product.name}</Text>
                <Text>{l.qty} × {money(sale.unit+sale.profit,currency)}</Text>
                {sale.line&&<Text>هدية · {sale.line.name} × {sale.line.qty}</Text>}
              </View>;
            })}
            {gift&&<Text>هدية · {gift.name} × {gift.get_qty}</Text>}
            {off>0&&<Text>حسم الطلب {money(off,currency)}</Text>}
          </ScrollView>
          <Text style={{fontSize:22,fontWeight:"700"}}>الإجمالي {money(totals.total-off,currency)}</Text>
          {!!stale && <Text>يلزم تحديث الأسعار والكميات</Text>}
          <Button label="عودة للسلة" onPress={()=>setQuote(false)}/>
        </View>
      </Modal>}
      {lines.map((l) => {
        const most = privateQtyMax(l.product);
        // A free-piece offer: the free pieces the line brings now, the hint below the condition, and at a bundle's
        // condition the paid pieces sell normally: the regular console price (no discount) with his profit, within the
        // cap of that price (the server's rule, owner 7 December 2026).
        const sale = saleLine(l.product, l.qty, l.profit);
        const deal = sale.bundle ? undefined : productOffer(l.product);
        const max = privateMaxProfit(sale.bundle ? { admin_price: sale.unit, profit_cap: l.product.profit_cap } : l.product);
        const gain = withProfit && Number.isFinite(l.profit) ? l.profit : 0;
        // The offer's own limits, said under the stepper when they are what stops it.
        const limit = deal ? offerQtyLimit({ max_order_qty: l.product.max_order_qty || null, offer: deal.offer }) : null;
        const limitNote = limit && limit.max < l.product.available && limit.by !== "product"
          ? limit.by === "offer" ? `حد العرض: ${perOrderLabel(limit.max)}` : remainingHint(limit.max) ?? "" : "";
        return (
          <LayoutAnimationConfig key={l.product.id} skipExiting>
          <View style={[s.card, { padding: 12, gap: 8 }]} testID={"cart-line-" + l.product.id}>
            <View style={s.row}>
              <Text style={{ fontWeight: "700", flex: 1 }}>{l.product.name}</Text>
              {sale.bundle ? <Text style={{ fontVariant: ["tabular-nums"] }} testID={"cart-free-unit-" + l.product.id}>{money(sale.unit + gain, currency)}</Text>
                : deal ? <OfferPrice size="compact" color={colors.text} amount={money(Number(l.product.admin_price) + gain, currency)} drawKey={`sale:${l.product.id}:${deal.offer.id}`}
                regular={deal.regular == null ? undefined : money(deal.regular + gain, "")} />
                : <Text style={{ fontVariant: ["tabular-nums"] }}>{money(Number(l.product.admin_price) + (withProfit ? l.profit : 0), currency)}</Text>}
            </View>
            {sale.offer ? <FreeOfferTag offer={sale.offer} size="small" style={{ alignSelf: "flex-end" }} />
              : deal && <DiscountTag offer={deal.offer} size="small" />}
            <View style={s.row}>
              <Stepper value={l.qty} label={l.product.name} max={most} onChange={(q) => update(l.product.id, { qty: Math.min(q, most) })} />
              <Text style={[s.muted, { flex: 1 }]}>المتاح {l.product.available}</Text>
            </View>
            {!!limitNote && <Text style={{ color: colors.warning, fontSize: 13 }} testID={"cart-offer-limit-" + l.product.id}>{limitNote}</Text>}
            {sale.line && sale.offer && (
              <Reanimated.View exiting={freeOut}>
                <FreeLine name={sale.line.name} qty={sale.line.qty} note={freeLineNote(sale.offer)} zero={money(0, currency)} message={sale.message} arriveOnMount testID={"cart-free-line-" + l.product.id}
                  icon={(ink) => <Icon name="gift" size={17} color={ink} />} />
              </Reanimated.View>
            )}
            {sale.hint && (
              <Reanimated.View exiting={hintOut}><Landing {...hintIn} play={lines !== first}>
                <FreeHint text={sale.hint} testID={"cart-free-hint-" + l.product.id} icon={(ink) => <Icon name="gift" size={15} color={ink} />} />
              </Landing></Reanimated.View>
            )}
            {!!sale.limit && <Text style={{ color: colors.warning, fontSize: 13 }} testID={"cart-free-limit-" + l.product.id}>{sale.limit}</Text>}
            {withProfit && sale.bundle && (
              <Text style={s.muted} testID={"cart-free-profit-" + l.product.id}>قطع عرض {l.product.name.length > 24 ? "المنتج" : `«${l.product.name}»`} المدفوعة بسعر الإدارة العادي مع ربحك، والمجانية بلا مقابل ولا ربح.</Text>
            )}
            {withProfit && max > 0 && (
              <View style={{ gap: 4 }}>
                <Text style={s.muted}>{deal ? `ربحك للقطعة (سقف ربحك بسعر العرض ${money(max, currency)})` : `ربحك للقطعة (حتى ${money(max, currency)})`}</Text>
                <TextInput
                  value={texts[l.product.id] ?? (l.profit ? String(l.profit) : "")}
                  onChangeText={(v) => {
                    setTexts({ ...texts, [l.product.id]: v });
                    const value = amount(v);
                    update(l.product.id, { manual:true, profit: value === null ? (v.trim() ? NaN : 0) : value });
                  }}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  placeholderTextColor={colors.muted}
                  accessibilityLabel={"ربحك لـ " + l.product.name}
                  testID={"cart-profit-" + l.product.id}
                  style={s.input}
                />
              </View>
            )}
          </View>
          </LayoutAnimationConfig>
        );
      })}
      {gift && (
        <Reanimated.View key={gift.product_id} exiting={freeOut}>
          <FreeLine name={gift.name} qty={gift.get_qty} note={`هدية السلة «${gift.title}»`} zero={money(0, currency)} message={`أُضيفت هدية السلة: ${gift.name}`} arriveOnMount
            image={gift.image} icon={(ink) => <Icon name="gift" size={17} color={ink} />} testID="cart-basket-gift" />
        </Reanimated.View>
      )}
      <BasketBlocked progress={basket} arriveOnMount={motion} icon={(ink) => <Icon name="gift" size={18} color={ink} />} testID="cart-basket-blocked" />
      {basket && !basket.blocked.length && <BasketBar progress={basket} money={(n) => money(n, currency)} voice="him" arriveOnMount testID="cart-basket"
        image={basketGiftImage(tiers, basket.next ?? basket.reached)} reachedImage={basketGiftImage(tiers, basket.reached)} icon={(ink) => <Icon name="gift" size={20} color={ink} />}
        note={`${basketNote} ${gift ? "الهدية مجانية بلا ربح، وتُحجز من مستودعك. " : ""}يؤكد النظام الهدية عند إتمام الطلب.`} />}
      <SaleBasketGift choices={choices} chosen={gift} currency={currency} onPick={(id) => { setGiftId(id); setGiftDropped(""); }} />
      {!!giftDropped && <Text style={{ color: colors.warning, fontSize: 13 }} accessibilityLiveRegion="polite" testID="cart-basket-gift-dropped">{giftDropped}</Text>}
      {tierOff && <OrderOfferReached key={tierOff.tier.id} offer={{ id: tierOff.tier.id, title: tierOff.tier.title, min: tierOff.tier.min_total, kind: tierOff.tier.kind,
        value: tierOff.tier.value, free_delivery: false }} money={(n) => money(n, currency)} arriveOnMount icon={(ink) => <Icon name="tag" size={17} color={ink} />} testID="cart-order-offer" />}
      {tierNext && <OrderOfferNext key={tierNext.id} next={tierNext} money={(n) => money(n, currency)} arriveOnMount icon={(ink) => <Icon name="tag" size={17} color={ink} />}
        testID="cart-order-next" />}
      <View style={[s.notice, { gap: 4 }]}>
        {off > 0 && (
          <View style={s.row} testID="cart-order-discount">
            <Text style={[s.muted, { flex: 1 }]}>عرض الإدارة · {tierOff?.tier.title}</Text>
            <Text style={{ color: colors.green, fontVariant: ["tabular-nums"] }}>{money(-off, currency)}</Text>
          </View>
        )}
        <View style={s.row}>
          <Text style={[s.muted, { flex: 1 }]}>عليك للإدارة (سعر الإدارة{off > 0 ? " بعد العرض" : ""})</Text>
          <Text style={{ fontVariant: ["tabular-nums"] }}>{money(totals.owed - off, currency)}</Text>
        </View>
        {withProfit && (
          <View style={s.row}>
            <Text style={[s.muted, { flex: 1 }]}>ربحك</Text>
            <Text style={{ color: colors.green, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{money(totals.profit, currency)}</Text>
          </View>
        )}
        <OfferSavings amount={saved} label="توفير الزبون بالعرض" currency={currency} testID="cart-savings" />
      </View>
      <TextInput value={note} onChangeText={setNote} maxLength={500} placeholder="ملاحظة (اختياري)" placeholderTextColor={colors.muted} accessibilityLabel="ملاحظة الطلب" style={s.input} />
      {!!problem && lines.length > 0 && <Text style={{ color: colors.red }}>{problem}</Text>}
    </View>
    </LayoutAnimationConfig>
    </Sheet>
  );
}

/** Once the cart reaches a basket tier: «قيمة السلة مؤهلة للحصول على هدية مجانية مميزة» with «أضف هدية», which opens the
 *  eligible gifts right under it (the cart is already a sheet). A pick joins at 0 and never changes the total; removing it
 *  leaves the order as it was. */
function SaleBasketGift({ choices, chosen, currency, onPick }: {
  choices: readonly BasketChoice[];
  chosen: BasketChoice | null;
  currency: string;
  onPick: (id: string | null) => void;
}) {
  const motion = useMotion();
  const [open, setOpen] = useState(false);
  const copy = useMemo(() => basketOfferCopy("him"), []);
  if (!choices.length) return null;
  return (
    <View style={{ gap: 8 }}>
      <BasketGiftOffer gifts={choices} chosen={chosen} copy={copy} zero={money(0, currency)} voice="him" arriveOnMount={motion}
        icon={(ink) => <Icon name="gift" size={18} color={ink} />} testID="cart-basket-offer"
        onAdd={() => setOpen((o) => !o)} onRemove={() => { setOpen(false); onPick(null); }} />
      {open && (
        <GiftListIn>
          <BasketGiftList gifts={choices} chosen={chosen?.product_id ?? null} copy={copy} zero={money(0, currency)} money={(n) => money(n, currency)}
            icon={(ink) => <Icon name="gift" size={22} color={ink} />} testID="cart-basket-gifts"
            onPick={(id) => { setOpen(false); onPick(id); }} />
        </GiftListIn>
      )}
    </View>
  );
}
/** The gift list opening under its card: a short rise and fade (200 ms, ease-out); instant with reduced motion. */
function GiftListIn({ children }: { children: React.ReactNode }) {
  return <Landing from={{ y: 6 }} ms={200}>{children}</Landing>;
}

/* ---------- "my private orders" section ---------- */
export function PrivateSection({
  orders,
  currency,
  landing,
  onLanded,
  busy,
  onDeliver,
  onOpen,
}: {
  orders: Order[];
  currency: string;
  /** The order that just left the cart, and where the cart was on screen. */
  landing: { id: string; from: Rect | null } | null;
  onLanded: () => void;
  busy: boolean;
  onDeliver: (o: Order) => void;
  onOpen: (o: Order) => void;
}) {
  const { colors, s } = useTheme();
  const motion = useMotion();
  const [rows, setRows] = useState<{ o: Order; leaving: boolean }[]>(() => orders.map((o) => ({ o, leaving: false })));
  const [seen, setSeen] = useState(orders);
  // Orders that left the list (delivered or cancelled) stay a moment to animate out.
  if (seen !== orders) {
    setSeen(orders);
    const next = orders.map((o) => ({ o, leaving: false }));
    for (const r of rows) if (!orders.some((o) => o.id === r.o.id)) next.push({ o: r.o, leaving: true });
    setRows(next.sort((a, b) => Date.parse(b.o.created_at) - Date.parse(a.o.created_at)));
  }
  const appear = useAnimatedValue(orders.length ? 1 : 0);
  const shownRef = useRef(orders.length > 0);
  const live = rows.filter((r) => !r.leaving).length;
  useEffect(() => {
    if (live && !shownRef.current) {
      shownRef.current = true;
      const land = () => { if (shownRef.current) appear.setValue(1); };
      if (motion) landRun(Animated.timing(appear, { toValue: 1, duration: duration.enter, easing: ease.out, useNativeDriver: native }), land, duration.enter);
      else land();
    } else if (!live && shownRef.current && !rows.length) {
      shownRef.current = false;
      appear.setValue(0);
    }
  }, [live, rows.length, motion, appear]);
  const drop = (id: string) => {
    if (motion && Platform.OS !== "web") LayoutAnimation.configureNext(LayoutAnimation.create(300, "easeInEaseOut", "opacity"));
    setRows((current) => current.filter((r) => r.o.id !== id));
  };
  if (!rows.length) return null;
  return (
    <Animated.View
      testID="private-section"
      style={{
        gap: 10,
        opacity: appear,
        transform: [{ translateY: appear.interpolate({ inputRange: [0, 1], outputRange: [-16, 0] }) }],
      }}
    >
      <View style={[s.row, { justifyContent: "space-between" }]}>
        <View style={s.row}>
          <Icon name="cart" size={20} color={colors.accent} />
          <Text style={s.heading}>طلباتي الخاصة</Text>
        </View>
        <Text style={[s.muted, { fontWeight: "700" }]}>{live} طلب</Text>
      </View>
      {rows.map((r) => (
        <PrivateCard
          key={r.o.id}
          o={r.o}
          currency={currency}
          leaving={r.leaving}
          busy={busy}
          landingFrom={landing?.id === r.o.id ? landing.from : undefined}
          onLanded={onLanded}
          onGone={() => drop(r.o.id)}
          onDeliver={onDeliver}
          onOpen={onOpen}
        />
      ))}
    </Animated.View>
  );
}

function PrivateCard({
  o,
  currency,
  leaving,
  busy,
  landingFrom,
  onLanded,
  onGone,
  onDeliver,
  onOpen,
}: {
  o: Order;
  currency: string;
  leaving: boolean;
  busy: boolean;
  landingFrom?: Rect | null;
  onLanded: () => void;
  onGone: () => void;
  onDeliver: (o: Order) => void;
  onOpen: (o: Order) => void;
}) {
  const { colors, s } = useTheme();
  const motion = useMotion();
  const box = useRef<any>(null);
  const x = useAnimatedValue(0),
    y = useAnimatedValue(0),
    scale = useAnimatedValue(1),
    fade = useAnimatedValue(landingFrom === undefined ? 1 : 0),
    started = useRef(false),
    away = useRef(false);
  // The parent passes a new onGone on every render: a re-render must neither restart the leaving nor end it.
  const gone = useRef(onGone);
  useEffect(() => { gone.current = onGone; }, [onGone]);
  const pieces = o.order_items.reduce((n, i) => n + Number(i.qty), 0);
  const profit = o.order_items.reduce((n, i) => n + (Number(i.unit_price) - Number(i.list_price)) * Number(i.qty), 0);
  // Jump in: from the cart's place on screen, along an arc, then a spring settle.
  const land = () => {
    if (landingFrom === undefined || started.current) return;
    started.current = true;
    const node = box.current as any;
    if (!motion || !landingFrom || !node?.measureInWindow) {
      fade.setValue(1);
      onLanded();
      return;
    }
    node.measureInWindow((cx: number, cy: number, w: number, h: number) => {
      const dx = landingFrom.x + landingFrom.width / 2 - (cx + w / 2),
        dy = landingFrom.y + landingFrom.height / 2 - (cy + h / 2);
      x.setValue(dx);
      y.setValue(dy);
      scale.setValue(0.35);
      fade.setValue(1);
      // In its place and whole, whether or not the phone reports the jump's end (520, then the spring's settle).
      landRun(Animated.parallel([
        Animated.timing(x, { toValue: 0, duration: 520, easing: ease.inOut, useNativeDriver: native }),
        Animated.timing(y, { toValue: 0, duration: 520, easing: Easing.bezier(0.3, -0.45, 0.4, 1), useNativeDriver: native }),
        Animated.sequence([
          Animated.timing(scale, { toValue: 1.06, duration: 520, easing: ease.out, useNativeDriver: native }),
          Animated.spring(scale, { toValue: 1, useNativeDriver: native, speed: 14, bounciness: 12 }),
        ]),
      ]), () => {
        if (!away.current) { x.setValue(0); y.setValue(0); scale.setValue(1); }
        onLanded();
      }, 1250);
    });
  };
  // Leave: the delivered order checks out and folds away (400 ms), then the section closes the gap.
  useEffect(() => {
    if (!leaving) return;
    away.current = true;
    if (!motion) {
      gone.current();
      return;
    }
    return landRun(Animated.parallel([
      Animated.timing(fade, { toValue: 0, duration: 400, easing: ease.out, useNativeDriver: native }),
      Animated.timing(scale, { toValue: 0.86, duration: 400, easing: ease.out, useNativeDriver: native }),
      Animated.timing(x, { toValue: -40, duration: 400, easing: ease.out, useNativeDriver: native }),
    ]), () => gone.current(), 400);
  }, [leaving, motion, fade, scale, x]);
  return (
    <Animated.View
      ref={box as any}
      collapsable={false}
      onLayout={land}
      style={{ zIndex: landingFrom !== undefined ? 10 : 0, opacity: fade, transform: [{ translateX: x }, { translateY: y }, { scale }] }}
    >
      <Pressable
        testID={"private-order-" + o.order_no}
        accessibilityRole="button"
        accessibilityLabel={`طلب خاص رقم ${o.order_no}، ${pieces} قطعة، ${money(o.total, currency)}`}
        onPress={() => onOpen(o)}
        style={[s.card, { gap: 8, borderWidth: 1, borderColor: colors.accent }]}
      >
        <View style={s.row}>
          <Text style={{ fontWeight: "700", flex: 1 }}>طلب خاص #{o.order_no}</Text>
          <StatusBadge label={leaving ? "سُلّم" : "معك"} color={leaving ? colors.green : colors.accent} icon={leaving ? "checkc" : "cart"} />
        </View>
        <Text numberOfLines={2}>{o.order_items.map((i) => i.products.name + sachetMark(i.products) + " ×" + i.qty + (isFreeItem(i) ? " (هدية)" : "")).join("، ")}</Text>
        <View style={s.row}>
          <Text style={[s.muted, { flex: 1 }]}>
            {pieces} قطعة · {date(o.created_at)}
            {profit > 0 ? " · ربحك " + money(profit, currency) : ""}
          </Text>
          <Text style={{ fontWeight: "700", fontSize: 18, fontVariant: ["tabular-nums"] }}>{money(o.total, currency)}</Text>
        </View>
        {!leaving && (
          <Button label="تم التسليم" icon="checkc" disabled={busy} testID={"private-deliver-" + o.order_no} onPress={() => onDeliver(o)} />
        )}
      </Pressable>
    </Animated.View>
  );
}

/* ---------- "my private profits" ---------- */
export function PrivateProfits({
  load,
  currency,
  hideBalance,
}: {
  load: (days: number) => Promise<SalesSummary>;
  currency: string;
  hideBalance: boolean;
}) {
  const { colors, s } = useTheme();
  const revision=useLiveRevision("sales");
  const [days, setDays] = useState(30),
    [result, setResult] = useState<{ days: number; data?: SalesSummary; error?: string } | null>(null);
  useEffect(() => {
    let live = true;
    load(days)
      .then((v) => live && setResult({ days, data: v }))
      .catch((e) => live && setResult({ days, error: e.message }));
    return () => {
      live = false;
    };
  }, [days, load, revision]);
  const current = result?.days === days ? result : null;
  const data = current?.data || null,
    error = current?.error || "";
  const hide = (v: number) => (hideBalance ? "••••" : money(v, currency));
  const top = Math.max(1, ...(data?.by_day || []).map((d) => Number(d.profit)));
  return (
    <ScrollView contentContainerStyle={s.content}>
      <Text accessibilityRole="header" style={s.pageTitle}>أرباحي الخاصة</Text>
      <View style={s.row}>
        {[7, 30, 90].map((d) => (
          <Pressable
            key={d}
            accessibilityRole="button"
            accessibilityState={{ selected: days === d }}
            onPress={() => setDays(d)}
            style={[s.chip, { minHeight: 44, flex: 1, alignItems: "center", backgroundColor: days === d ? colors.primary : colors.card }]}
          >
            <Text style={{ fontWeight: "700", color: days === d ? "#fff" : colors.text }}>آخر {d} يومًا</Text>
          </Pressable>
        ))}
      </View>
      {error ? (
        <Text style={{ color: colors.red }}>{error}</Text>
      ) : !data ? (
        <SummaryLoading label="جارٍ تحميل أرباحك" />
      ) : (
        <>
          <Card style={{ gap: 6 }}>
            <Text style={s.muted}>ربحك من الطلبات الخاصة المسلّمة</Text>
            <Text style={{ fontSize: 28, lineHeight: 36, fontWeight: "700", color: colors.green, fontVariant: ["tabular-nums"] }} testID="private-profit">
              {hide(data.profit)}
            </Text>
            <Text style={s.muted}>
              {data.orders} طلب · {data.pieces} قطعة · مبيعات {hide(data.revenue)} · عليك للإدارة {hide(data.owed)}
            </Text>
            {data.open > 0 && <Text style={s.muted}>{data.open} طلب خاص لم يُسلَّم بعد</Text>}
          </Card>
          {data.by_day.length > 0 && (
            <Card style={{ gap: 8 }}>
              <Text style={{ fontWeight: "700" }}>الربح حسب اليوم</Text>
              {data.by_day.slice(-14).map((d) => (
                <View key={d.day} style={s.row} accessibilityLabel={`${d.day}: ${money(d.profit, currency)}`}>
                  <Text style={[s.muted, { width: 86 }]}>{d.day}</Text>
                  <View style={{ flex: 1, height: 10, borderRadius: 5, backgroundColor: colors.soft, overflow: "hidden" }}>
                    <View style={{ width: `${(Number(d.profit) / top) * 100}%`, height: 10, backgroundColor: colors.accent }} />
                  </View>
                  <Text style={{ width: 92, textAlign: "left", fontVariant: ["tabular-nums"] }}>{hide(Number(d.profit))}</Text>
                </View>
              ))}
            </Card>
          )}
          {data.products.length > 0 ? (
            <Card style={{ gap: 4 }}>
              <Text style={{ fontWeight: "700" }}>حسب المنتج</Text>
              {data.products.map((p) => (
                <View key={p.product_id} style={[s.row, { paddingVertical: 8, borderBottomWidth: 1, borderColor: colors.border }]}>
                  <Text style={{ flex: 1 }}>{p.name}</Text>
                  <Text style={s.muted}>×{p.qty}</Text>
                  <Text style={{ fontWeight: "700", minWidth: 90, textAlign: "left", fontVariant: ["tabular-nums"] }}>{hide(Number(p.profit))}</Text>
                </View>
              ))}
            </Card>
          ) : (
            <Empty title="لا مبيعات خاصة مسلّمة في هذه الفترة" detail="استخدم زر «+» لتسجيل ما تبيعه من مخزونك." />
          )}
        </>
      )}
    </ScrollView>
  );
}

/* ---------- the "+" in the bottom bar ---------- */
/** Raised round button sitting in a notch of the bar (reference 22); "+" turns into "×" while the gallery is open
 *  (Motion UI 5); press shrinks to 92% and springs back. */
export function PlusTab({ on, label, count, onPress, inline = false }: { on: boolean; label: string; count: number; onPress: () => void; inline?: boolean }) {
  const { colors } = useTheme();
  const motion = useMotion();
  const turn = useAnimatedValue(on ? 1 : 0),
    press = useAnimatedValue(1);
  useEffect(() => {
    if (motion) Animated.spring(turn, { toValue: on ? 1 : 0, useNativeDriver: native, speed: 16, bounciness: 6 }).start();
    else turn.setValue(on ? 1 : 0);
  }, [on, motion, turn]);
  return (
    <Pressable
      testID="tab-sale"
      accessibilityRole="tab"
      accessibilityLabel={on ? "إغلاق البيع الخاص" : "بيع خاص: إضافة طلب لصالحك"}
      accessibilityState={{ selected: on }}
      onPress={onPress}
      onPressIn={() => motion && Animated.spring(press, { toValue: 0.92, useNativeDriver: native, speed: 40, bounciness: 0 }).start()}
      onPressOut={() => Animated.spring(press, { toValue: 1, useNativeDriver: native, speed: 20, bounciness: 10 }).start()}
      style={{ flex: 1, alignItems: "center", justifyContent: inline ? "center" : "flex-end", minHeight: inline ? 50 : 58, gap: inline ? 2 : 0, paddingBottom: inline ? 0 : 6 }}
    >
      {/* Raised in the current bar; inside the bar in the circular and compact shapes. */}
      <Animated.View
        style={{
          position: inline ? "relative" : "absolute",
          top: inline ? 0 : -30,
          width: inline ? 32 : 64,
          height: inline ? 32 : 64,
          borderRadius: inline ? 12 : 32,
          borderWidth: inline ? 0 : 5,
          borderColor: colors.card,
          backgroundColor: on ? colors.navy : colors.action,
          alignItems: "center",
          justifyContent: "center",
          shadowColor: "#000",
          shadowOpacity: inline?0:0.18,
          shadowRadius: 8,
          shadowOffset: { width: 0, height: 4 },
          elevation: inline?0:6,
          transform: [{ scale: press }],
        }}
      >
        <Animated.View style={{ transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "45deg"] }) }] }}>
          <Icon name="plus" size={inline ? 20 : 28} color="#fff" />
        </Animated.View>
        {count > 0 && !on && (
          <View style={{ position: "absolute", top: -4, right: -4, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 4, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ fontSize: 11, lineHeight: 16, fontWeight: "700", color: colors.onAccent }}>{count}</Text>
          </View>
        )}
      </Animated.View>
      <TabLabel color={on ? colors.primary : colors.muted}>{label}</TabLabel>
    </Pressable>
  );
}
