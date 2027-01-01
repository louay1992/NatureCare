import React from "react";
import { Banknote, Coins, Leaf, Wallet } from "lucide-react-native";
import { JasmineIcon } from "../../design/JasmineIcon";
import { useJasmine, useTextScale } from "../../design/Theme";
import { formatAmount } from "../../design/format";
import type { MetricsProps } from "./types";
import { cardStyle } from "./cardStyle";

export function SalesMetrics({balance,points,entry,masked,loading,openPoints,pickups}: MetricsProps) {
  const jasmine = useJasmine();
  const scale = useTextScale();
  const amount = masked ? "••••" : balance == null ? loading ? "…" : "غير متاح" : formatAmount(balance);
  const size = amount.length > 12 ? "f8max" : amount.length > 10 ? "f8large" : amount.length > 9 ? "f8long" : "";
  return <div dir="rtl" className={"ncSalesCard" + (jasmine?"":" n-original") + (scale>1.1?" expanded":"")}>
    <style>{cardStyle}</style>
    <div className={"sales cash5hero f8account"+(openPoints?"":" f8wide")}>
      <button className="f8heroValue" onClick={()=>void entry.open("statement")} aria-label={"كشف حركات الرصيد المالي المتاح · "+amount}>
        <span>{jasmine?<JasmineIcon name="wallet" size={23}/>:<Wallet size={18} color="white" aria-hidden/>}الرصيد المالي المتاح</span>
        <strong className={"f8cash "+size} key={amount}><bdi dir="ltr">{amount}</bdi> {!masked&&balance!=null&&<small>ل.س</small>}</strong>
      </button>
      {openPoints&&<button className="p5points" onClick={openPoints}>
        {jasmine?<JasmineIcon name="coin" size={21}/>:<Coins size={18} color="white" aria-hidden/>}
        <span>رصيد النقاط</span><b>{masked?"••••":points==null?loading?"…":"—":formatAmount(points)}</b>
      </button>}
      <div className="f8cardMenu">
        <button onClick={()=>void entry.open("parts")}><Leaf size={16} color="currentColor" aria-hidden/> تفاصيل الرصيد</button>
        <button onClick={pickups}><Banknote size={18} color="currentColor" aria-hidden/> طلب قبض</button>
      </div>
    </div>
  </div>;
}
