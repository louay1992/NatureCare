import React, { useEffect, useRef, useState } from "react";
import { useStableCallback } from "../stable";
import { View } from "react-native";
import { Button, Txt } from "../../design/kit";
import { formatMoney } from "../../design/format";
import { client } from "../api";
import type { Catalog, Product } from "../model";
import type { ProvinceAvailability } from "../storefront/availability";
import { availabilityService } from "../storefront/availabilityService";
import { cardAmounts } from "../storefront/cardPresentation";
import { needRequest, type Need } from "../storefront/needs";

export function useCatalogueSearch(query:string, catalog:Catalog, enabled:boolean) {
  const [result, setNeed] = useState<Need | null>(null);
  const [notice, setNotice] = useState("");
  const [thinking, setThinking] = useState(false);
  const sequence = useRef(0);
  const invalidate = useStableCallback(()=>{ sequence.current++; });
  const [provinceFilter, setProvinceFilter] = useState<ProvinceAvailability | null>(null);
  const [pickingProvince, setPickingProvince] = useState(false);

  const [answered,setAnswered]=useState("");
  const need=enabled && answered===query ? result : null;
  function cancel(){
    sequence.current++;setThinking(false);setNeed(null);setNotice("");
  }
  useEffect(()=>{
    // Discard a delayed governorate or companion response when the
    // keyword changes externally or the seller hides amounts.
    return invalidate;
  },[query,enabled,invalidate]);
  const [lastQuery,setLastQuery]=useState({query,enabled});
  if(lastQuery.query!==query||lastQuery.enabled!==enabled){
    setLastQuery({query,enabled});
    setThinking(false);setNotice("");setNeed(null);
  }
  async function byNeed() {
    if(!enabled || !query.trim())return;
    const ticket=++sequence.current;
    setThinking(true); setNotice(""); setNeed(null);
    const parsed=needRequest(query,catalog);
    try {
      const area=parsed.province;
      if (parsed.locationRequired && !area && !provinceFilter) {
        setPickingProvince(true); setNotice("اختاري المحافظة ثم أعيدي البحث حسب الحاجة."); return;
      }
      const result=area ? await availabilityService.province(area.id) : provinceFilter;
      if(ticket!==sequence.current)return;
      if(area && result?.province_id!==area.id)throw Error();
      const ai=await client.functions.invoke("catalogue-companion",{body:{mode:"need",query}}).catch(()=>null);
      if(ticket!==sequence.current)return;
      const next=needRequest(query,catalog,ai?.data?.choice);
      if(!next.topic && !next.profitable && !next.routine && next.budget==null && !area && !next.locationRequired && !next.cheap) {
        setNotice("لم تتضح الحاجة، جرّبي مثلاً روتين عناية بالبشرة بحدود ٣٠٠٠ ليرة.");return;
      }
      if(area && result)setProvinceFilter({...result,province_name:result.province_name||area.name});
      setNotice(ai?.data?.choice ? "" : "استخدمنا قواعد الكتالوج لأن التحليل الذكي غير متاح.");
      setAnswered(query);setNeed(next);
    } catch { if(ticket===sequence.current)setNotice("تعذّر تأكيد توافر المحافظة. أعيدي المحاولة."); }
    finally { if(ticket===sequence.current)setThinking(false); }
  }
  function changeProvince(next: ProvinceAvailability | null) {
    sequence.current++;setThinking(false);setNeed(null);setNotice("");setProvinceFilter(next);
  }

  return {provinceFilter,setProvinceFilter,pickingProvince,setPickingProvince,changeProvince,need,notice,thinking,cancel,byNeed};
}

export function NeedControls({state,items,profits,offerTime}:{
  state:ReturnType<typeof useCatalogueSearch>;items:Product[];profits:Record<string,number>;offerTime:number|undefined
}){
  const {need,thinking,notice,cancel,byNeed}=state;
  return <View style={{gap:4}}>
        <Button variant="ghost" title={thinking?"نراجع طلبك…":need?"العودة للبحث بالاسم":"بحث ذكي حسب الحاجة"} disabled={thinking}
          onPress={()=>need?cancel():void byNeed()} />
        {!!notice && <Txt kind="caption" tone="warning" accessibilityLiveRegion="polite">{notice}</Txt>}
        {need && <Txt kind="caption" tone="brand" accessibilityLiveRegion="polite">
          {need.routine?"روتين مقترح · مجموع القطع "+formatMoney(items.reduce((sum,p)=>sum+(cardAmounts(p,profits[p.id],offerTime)?.customer ?? 0),0)):need.profitable?"الأعلى سقف ربح أولاً":need.cheap?"الأرخص أولاً":"حسب حاجتك"}
          {need.budget!=null?" · حتى "+formatMoney(need.budget):""} · بأسعار الزبونة قبل التوصيل
        </Txt>}
      </View>;
}
