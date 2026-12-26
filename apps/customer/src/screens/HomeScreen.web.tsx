import React, { useState } from "react";
import { AnimatedLogo } from "@naturecare/ui/src/AnimatedLogo";
import { storeTitle } from "../format";
import { Header } from "../v3/Listing";
import { Page } from "../v3/Page";
import type { HomeScreen as Native } from "./HomeScreen";

export function Launching() {
  return <div dir="rtl" data-testid="launching" className="v3"><div className="loading" aria-label="نفتح معرضك"><AnimatedLogo size={96} mode="wait" label="" once="customer-launch" /></div></div>;
}
export function HomeScreen({ openStore, unknown, openOrders, last }: React.ComponentProps<typeof Native>) {
  const [code, setCode] = useState("");
  const clean = code.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  const valid = /^[A-Z0-9]{5,12}$/.test(clean);
  return <Page name="gate" testID="home">
    <Header title="فتح معرض" />
    <section className="gate nc-gate">
      <div className="nc-brandmark"><img alt="" width={70} height={70} src="/v3/logo0.webp" /><bdi className="word" dir="ltr">NatureCare</bdi></div>
      <h2>لكل معرض رمزه الخاص</h2>
      <p>{unknown ? "لم نتعرّف إلى هذا الرابط. افتح الرابط كما وصلك، أو اكتب رمز المعرض." : "أدخل الرمز الذي وصلك من المسوّقة."}</p>
      <form id="codeForm" onSubmit={(e) => { e.preventDefault(); if (valid) openStore(clean); }}>
        <label htmlFor="storeCode">رمز المعرض</label>
        <input id="storeCode" className="field" placeholder="مثل SARA25" dir="ltr" spellCheck={false} autoComplete="off" autoCapitalize="characters" maxLength={14}
          value={code} onChange={(e) => setCode(e.target.value)} data-testid="home-code" />
        <div id="codeErr" role="alert">{code && !valid && "الرمز من 5 إلى 12 حرفاً ورقماً لاتينياً."}</div>
        <button className="primary wide" disabled={!valid} data-testid="home-open">افتح المعرض</button>
      </form>
      {last && <button className="subtle wide" data-testid="home-last" onClick={() => openStore(last.code)}>العودة إلى {storeTitle(last.name)}</button>}
      {openOrders && <button className="textlink" data-testid="home-orders" onClick={openOrders}>طلباتي</button>}
    </section>
  </Page>;
}
