import { client, rpc, server, service } from "./api";
import { downloadOffer, reportHandoff, type DownloadOffer } from "./AccountDownloadFeed.web";
import type { SupervisorSession } from "./supervisor/data";
import { workspaceSessionId } from "./workspaceLoad";
import React, { useEffect, useRef, useState } from "react";
import { AnimatedLogo } from "@naturecare/ui";
import { ThemeProvider, useCorners, usePalette, useTextScale } from "../design/Theme";
import { font } from "../design/tokens";
import { SoundProvider, useSound } from "../sound/SoundProvider";
import { vault } from "./vault";
import { readStorefrontOptions, type StorefrontOptions } from "./storefront/preferences";
import { installPlatform } from "./web/install";
import { installedNow, pwaEnabled, standalone } from "./web/pwa";
import { openInstallSheet } from "./web/InstallInvite";
import { artifact, assignedFile, destination, versionCode } from "./AccountDownloadPolicy";
import type { DownloadProps } from "./AccountDownload";

const maxAge = 120_000;
const paths = {
  verified: "m5 12 4 4 10-10",
  phone: "M7 2h10q2 0 2 2v16q0 2-2 2H7q-2 0-2-2V4q0-2 2-2Zm4 17h2M10 5h4",
  globe: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM2 12h20M12 2q-8 10 0 20 8-10 0-20Z",
  download: "M12 2v13m-5-5 5 5 5-5M4 14v5q0 2 2 2h12q2 0 2-2v-5",
  open: "M10 4H6q-2 0-2 2v12q0 2 2 2h12q2 0 2-2v-4M14 3h7v7M21 3 10 14",
  refresh: "M20 11a8 8 0 1 0-2 6M15 10h6V4",
  direction: "M4 12h16M11 5l-7 7 7 7",
  down: "M5 9l7 7 7-7",
  help: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM9 9a3 3 0 1 1 5 2l-2 2v1m0 3v.1",
  logout: "M10 3H5q-2 0-2 2v14q0 2 2 2h5m0-9h11m-5-5 5 5-5 5",
};
function Icon({ name }: {name: keyof typeof paths}) {
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" fill="none"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>;
}

export default function DownloadPanel(props: DownloadProps) {
  const [prefs, setPrefs] = useState<StorefrontOptions>();
  useEffect(() => {
    let live = true;
    void vault.get<{ storefront?: Partial<StorefrontOptions> }>("prefs." + props.account)
      .then(value => { if (live) setPrefs(readStorefrontOptions(value?.storefront)); }).catch(() => {});
    return () => { live = false; };
  }, [props.account]);
  return <ThemeProvider value={props.appearance}><SoundProvider style={prefs?.soundStyle ?? "zumurrud"} level={prefs?.sound ?? "off"}>
    <Screen {...props} />
  </SoundProvider></ThemeProvider>;
}

function Screen({ account, sessionId, profile, verified, promoted, done, logout, refresh }: DownloadProps) {
  const tone = usePalette(), corners = useCorners(), scale = useTextScale(), fx = useSound();
  const role = destination(profile);
  const [result, setResult] = useState<DownloadOffer | null>();
  const offer = result && result.role !== role ? undefined : result;
  const source = role ? artifact(role, offer?.build) : null;
  const { userAgent: ua, maxTouchPoints } = window.navigator;
  const platform = installPlatform(ua, maxTouchPoints ?? 0);
  const embedded = platform.kind === "inapp";
  const ios = platform.kind === "ios" || platform.kind === "open-safari" || (embedded && platform.os === "ios");
  const android = !embedded && /Android/i.test(ua);
  const apk = android ? source : null;
  const inFlight = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [sentName, setSentName] = useState("");
  const [failure, setFailure] = useState("");
  const installedWeb = standalone() || installedNow();
  const [expired, setExpired] = useState(false);
  const [offline, setOffline] = useState(() => navigator.onLine === false);
  const [page, setPage] = useState<"guide"|"version"|"handoff"|"home">(
    () => apk && new URL(location.href).searchParams.get("launch") === "help" ? "guide" : "home");
  const [entry, setEntry] = useState("");
  const [check, setCheck] = useState<number|null|undefined>();
  const [copy, setCopy] = useState(false);
  const [manual, setManual] = useState(false);
  const card = useRef<HTMLElement>(null);
  const name = "تطبيق " + source?.name;
  const tooNew = !!apk && !!offer && check != null && check > offer.build.code;
  const current = !!apk && !!offer && check === offer.build.code;
  const ready = !offline && !expired && !!source;
  const handed = page === "handoff";
  const body = embedded ? "انسخي الرابط وافتحيه بمتصفّح موبايلك لتكمّلي بنفس الحساب."
    : !apk ? "افتحي حسابك هون على الويب. لتنزيل التطبيق، افتحي الرابط من جهاز أندرويد."
    : handed ? "تابعي الملف من قائمة التنزيلات في متصفّحك."
    : "اخترنا التطبيق حسب حسابك. نزّلي الملف وافتحيه لبدء التثبيت.";
  const returnTo = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (!role || !android || !ready) return;
    const controller = new AbortController();
    const { signal } = controller;
    void downloadOffer(role, signal, server.production)
      .then(next => { if (!signal.aborted) setResult(next); })
      .catch(() => { if (!signal.aborted) setResult(null); });
    return () => controller.abort();
  }, [role, android, ready]);
  useEffect(() => {
    const timer = setTimeout(() => setExpired(true), Math.max(0, verified + maxAge - Date.now()));
    const offlineNow = () => { setOffline(true); setExpired(true); };
    const online = () => setOffline(false);
    const cover = () => { if (document.hidden) { inFlight.current?.abort(); setExpired(true); } };
    window.addEventListener("offline", offlineNow);
    window.addEventListener("online", online);
    document.addEventListener("visibilitychange", cover);
    return () => {
      inFlight.current?.abort();
      clearTimeout(timer);
      window.removeEventListener("offline", offlineNow);
      window.removeEventListener("online", online);
      document.removeEventListener("visibilitychange", cover);
    };
  }, [verified]);
  const visit = (next: typeof page) => {
    if (next !== "home" && document.activeElement instanceof HTMLButtonElement) {
      returnTo.current = document.activeElement;
    }
    fx(next === "home" ? "tap" : "tab");
    setPage(next);
    requestAnimationFrame(() => {
      const node = next === "home" ? (returnTo.current?.isConnected ? returnTo.current
        : card.current?.querySelector<HTMLElement>('[data-testid="account-apk"]'))
        : card.current?.querySelector<HTMLElement>("[data-section]");
      node?.focus({preventScroll: true}); node?.scrollIntoView({block: "nearest"});
    });
  };
  // Fresh reads use the existing, authenticated RPC client, with no privileged key.
  async function requestFile() {
    if (!role || !apk || !sessionId || !offer || offer.paused || inFlight.current || tooNew) return;
    const controller = new AbortController();
    const { signal } = controller;
    inFlight.current = controller;
    setBusy(true);
    if (handed) setPage("home");
    setFailure("");
    const sameAccount = async () => {
      const { data, error } = await client.auth.getSession();
      return !error && data.session?.user.id === account &&
        workspaceSessionId(data.session.access_token) === sessionId ? data.session.access_token : null;
    };
    try {
      if (!await sameAccount()) { setExpired(true); return; }
      const gate = await rpc<{otp_required: boolean} | null>("marketer_session_check", {}, signal);
      if (gate?.otp_required !== false) { setExpired(true); return; }
      const fresh = await service.profile(signal);
      const current = fresh?.role === "supervisor" && ("sales_title" in fresh && fresh.sales_title === null) && !fresh.must_change_password
        ? { ...fresh, supervision: await rpc<SupervisorSession>("supervisor_session", {}, signal) }
        : fresh;
      if (!current || destination(current) !== role) { setExpired(true); return; }
      const next = await downloadOffer(role, signal, server.production).catch(() => null);
      if (signal.aborted) return;
      setResult(next);
      if (!next || next.paused) return;
      if (next.build.code !== offer.build.code) {
        setFailure("اعتمدنا إصدارًا أحدث. راجعي تفاصيله واضغطي التحميل من جديد.");
        return;
      }
      const file = assignedFile(role, current, next);
      const token = await sameAccount();
      if (!file || !token) { setExpired(true); return; }
      if (signal.aborted || document.hidden || navigator.onLine === false || Date.now() - verified >= maxAge ||
          Date.now() < verified) { setExpired(true); return; }
      // Let Android's download manager handle streaming, progress and resumption.
      const link = document.createElement("a");
      link.href = file.url;
      link.download = file.name;
      link.referrerPolicy = "no-referrer";
      link.rel = "noreferrer";
      link.hidden = true;
      document.body.append(link);
      try { link.click(); } finally { link.remove(); }
      void reportHandoff(server.production, token, role).catch(() => {});
      setSentName(file.name);
      visit("handoff");
    } catch {
      if (!signal.aborted) setFailure("تعذّر تأكيد حسابك الآن. تحقّقي من الاتصال وأعيدي المحاولة.");
    } finally {
      inFlight.current = null;
      if (!signal.aborted) setBusy(false);
    }
  }
  const attempt = (e: React.MouseEvent, download: boolean) => {
    const age = Date.now() - verified;
    if (busy) { e.preventDefault(); return; }
    if (!ready || navigator.onLine === false || age < 0 || age >= maxAge) {
      e.preventDefault(); setExpired(true); return;
    }
    fx("tap");
    if (download) void requestFile();
  };
  const action = () => { inFlight.current?.abort(); fx("tap"); done(); };
  const ask = () => { fx("refresh_pull"); refresh(); };
  const openable = !!apk && /Chrome\//.test(ua) && !/; wv\)/.test(ua);
  const downloadLabel = handed ? "إعادة طلب التنزيل" : check == null ? "تنزيل تطبيق " + source?.name : current ? "إعادة تنزيل النسخة" : "تنزيل التحديث";
  const url = "https://web.nature-care.net/?download=account";
  const variables = {
    "--paper":tone.ivory,"--surface":tone.surface,"--brand":tone.brand,"--onBrand":tone.onBrand,"--tint":tone.brandSoft,
    "--ink":tone.ink,"--soft":tone.inkSoft,"--a":tone.heroFrom,"--b":tone.heroTo,"--hero":tone.onHero,
    "--heromuted":tone.heroMuted,"--accent":tone.heroAccent,"--line":tone.line,"--danger":tone.danger,"--warn":tone.warningSoft,
    "--r":corners.lg+"px","--large":corners.xl+"px","--regular":font.regular,"--bold":font.bold,"--word":font.wordmark,
    display:"grid",overflowY:"auto",minHeight:0,flex:1,fontSize:scale+"rem"
  } as React.CSSProperties;
  if (!source) return null;
  return <main dir="rtl" className="ncd" data-testid="account-download" data-destination={role} style={variables}>
    <style>{css}</style>
    <article ref={card} aria-labelledby="ncd-title">
      <div className="ncd-lead">
        <div className="ncd-top">
          <span className="ncd-brand" dir="ltr"><AnimatedLogo size={34} mode="intro" label="شعار ناتشر كير"/>NatureCare</span>
          <span className="ncd-badge"><Icon name={expired ? "help" : "verified"}/>{expired ? "إعادة التحقّق" : "تمّ التحقّق"}</span>
        </div>
        <h1 id="ncd-title">{name}</h1>
        <p>{body}</p>
      </div>
      <div className="ncd-content">
        {promoted && <p className="ncd-note" role="status">تغيّر دورك. حدّثنا طريقة الوصول حسب صلاحياتك الحالية.</p>}
        <div className="ncd-meta"><Icon name={apk ? "phone" : "globe"}/>
          <strong>{apk ? "أندرويد" : embedded ? "المتصفّح الداخلي" : ios ? "آيفون أو آيباد" : "نسخة الويب"}</strong>
          <span>{apk ? (!offer || !ready || offer.paused) ? "" : <>الإصدار <bdi>{apk.version}</bdi> · <bdi>{(apk.bytes / 1e6).toFixed(1)}</bdi> م.ب</> : "من دون ملف تنزيل"}</span>
        </div>
        {!ready && <div role="status" className="ncd-note">
          {offline ? "انقطع الاتصال. أعيدي التحقّق بعد رجوع الشبكة." : expired ? "للتأكّد من دورك الحالي، حدّثي حالة الحساب." : null}
          <button data-testid="account-recheck" onClick={ask} disabled={offline}><Icon name="refresh"/>إعادة التحقّق</button>
        </div>}
        {apk && ready && offer === undefined && <div className="ncd-note ncd-wait" role="status" aria-busy="true">
          <AnimatedLogo size={32} mode="wait" label="التحقق"/> نراجع إتاحة الإصدار لحسابك…
        </div>}
        {apk && ready && (offer === null || offer?.paused) && <div className="ncd-note ncd-pause" role="status" data-testid="account-unavailable">
          <strong>{offer ? "تنزيل التطبيق متوقّف مؤقتًا" : "تعذّر التحقّق من إتاحة الإصدار"}</strong>
          <p>{offer?.reason || (offer ? "فيك تتابعي على الويب وتراجعي التنزيل لاحقًا." : "تأكّدي من اتصالك وأعيدي المحاولة، أو تابعي على الويب.")}</p>
          <button data-testid="account-retry" onClick={ask} disabled={busy}><Icon name="refresh"/>إعادة التحقّق</button>
        </div>}
        {apk && ready && offer && !offer.paused && (offer.notes || offer.fallback) &&
          <details className="ncd-note"><summary>{offer.fallback ? "نعرض آخر إصدار موثّق متاح" : "ملاحظات الإصدار"}</summary>
            {offer.fallback && <p>تعذّرت مزامنة قائمة الإصدارات. فيك تعيدي التحقّق قبل التنزيل.</p>}
            {offer.notes && <p>{offer.notes}</p>}
            {offer.fallback && <button onClick={ask} disabled={busy}><Icon name="refresh"/>تحديث معلومات الإصدار</button>}
          </details>}
        {handed && <section data-section className="ncd-trail" data-testid="account-handoff" tabIndex={-1} aria-labelledby="ncd-sent">
          <strong id="ncd-sent"><Icon name="download"/>أرسلنا طلب التنزيل للمتصفّح</strong>
          <p>إذا ظهر طلب حفظ الملف، وافقي عليه بعد مراجعة اسمه.</p>
          <bdi dir="ltr">{sentName}</bdi>
          <ol>
            <li>تابعي التقدّم من «التنزيلات» حتى يكتمل الملف.</li>
            <li>افتحيه واختاري «تثبيت» أو «تحديث». عند أي تحذير أمان، توقّفي وراجعي الفريق.</li>
          </ol>
          <button onClick={()=>visit("home")}><Icon name="direction"/>العودة لخيارات التطبيق</button>
        </section>}
        {apk && ready && failure && <p role="alert" className="ncd-note">{failure}</p>}
        {apk && ready && offer && !offer.paused && !tooNew &&
          <button className={handed ? "ncd-outline" : "ncd-primary"} data-testid="account-apk" disabled={busy}
            aria-busy={busy} onClick={e=>attempt(e,true)}>
            {busy ? <><AnimatedLogo size={32} mode="wait" label="التحقق"/> نتأكد من تطبيق حسابك…</>
              : <><Icon name="download"/>{downloadLabel}</>}</button>}
        <div className="ncd-options">
        {apk && ready && openable && <a className={handed ? "ncd-primary" : "ncd-button"} data-testid="account-open" href={apk.intent} onClick={e=>attempt(e,false)}>
          <Icon name="open"/>فتح التطبيق المثبّت</a>}
        {!apk && embedded && <button className="ncd-button" onClick={async()=>{
          try { await navigator.clipboard.writeText(url); setCopy(true); fx("share"); }
          catch { setManual(true); }
        }}><Icon name="open"/>{copy ? "نسخنا رابط الدخول" : "نسخ رابط الدخول"}</button>}
        <button data-testid="account-continue" className={apk && ready && offer && !offer.paused ? "ncd-outline" : "ncd-primary"} disabled={busy || offline} onClick={action}>
          <Icon name="globe"/>متابعة على الويب</button>
        </div>
        {manual && <input aria-label="رابط الدخول للنسخ" dir="ltr" readOnly onFocus={e=>e.target.select()} value={url}/>}
        {ready && pwaEnabled && !apk && !embedded && !installedWeb && platform.kind !== "none" &&
          <button className="ncd-button" data-testid="account-install-web" onClick={()=>{fx("tap");openInstallSheet();}}>
            <Icon name="phone"/>{ios ? "إضافة للشاشة الرئيسية" : "تثبيت نسخة الويب"}</button>}
        {ready && apk && !handed && offer && !offer.paused && <>
          <div className="ncd-sub">
            <button aria-expanded={page==="version"} aria-controls="ncd-panel" data-testid="account-version" onClick={()=>visit(page==="version"?"home":"version")}>
              <Icon name="refresh"/>قارني نسختك</button>
            <button aria-expanded={page==="guide"} aria-controls="ncd-panel" data-testid="account-guide" onClick={()=>visit(page==="guide"?"home":"guide")}>
              <Icon name="help"/>دليل التثبيت</button>
          </div>
          <div id="ncd-panel" key={page}>
            {page === "version" && <section data-section tabIndex={-1}>
              <form onSubmit={e=>{e.preventDefault();fx("tap");setCheck(versionCode(entry));}}>
                <label htmlFor="ncd-installed">اكتبي الإصدار الظاهر في تطبيقكِ</label>
                <div><input id="ncd-installed" placeholder="1.0.0" maxLength={20} dir="ltr" value={entry}
                  aria-invalid={check===null} onChange={e=>{setEntry(e.target.value);setCheck(undefined);}}/>
                <button type="submit" className="ncd-button">مقارنة</button></div>
                <p role="status">{check === null ? "اكتبي ثلاثة أرقام بينها نقطتان، مثل ١.٠.٠" : check === undefined ? "ما منقدر نقرأ الإصدار تلقائيًا من المتصفّح."
                : current ? "النسخة المدخلة مطابقة للإصدار المعروض." : tooNew ? "النسخة المدخلة أحدث من المعروضة. احتفظي بنسختك وراجعي الفريق." : "في إصدار أحدث. اختاري «تنزيل التحديث» بالأعلى."}</p>
              </form>
              <button onClick={()=>visit("home")}>رجوع</button>
            </section>}
            {(page==="guide") && <section data-section tabIndex={-1} role="region" aria-label="دليل التثبيت">
              <strong>كيف بثبّت التطبيق؟</strong>
              <ol>
                <li>تأكّدي من اكتمال الملف بقائمة التنزيلات.</li>
                <li>افتحي الملف واضغطي «تثبيت» أو «تحديث». إذا ظهر تحذير، توقّفي وراجعي الفريق.</li>
                <li>ارجعي لتطبيقك وسجّلي بنفس الحساب.</li>
              </ol>
              <button onClick={()=>visit("home")}>رجوع</button>
            </section>}
          </div>
        </>}
        <div className="ncd-bottom">
          {ready && <button data-testid="account-refresh" disabled={busy} onClick={ask}><Icon name="refresh"/>تغيّر دوري</button>}
          <button onClick={()=>{inFlight.current?.abort();fx("tap");logout();}}><Icon name="logout"/>تسجيل الخروج</button>
        </div>
      </div>
    </article>
  </main>;
}

const css = `
.ncd{background:radial-gradient(ellipse at 10% -10%,var(--tint),transparent 64%),var(--paper);color:var(--ink);padding:clamp(10px,3vw,36px);padding-bottom:max(16px,env(safe-area-inset-bottom));min-width:0;grid-template-columns:minmax(0,1fr);font-family:var(--regular),sans-serif;line-height:1.65;scroll-padding:20px 0 40px;overscroll-behavior:contain}
.ncd *{box-sizing:border-box}
.ncd article{position:relative;margin:auto;width:min(100%,444px);background:var(--surface);border-radius:var(--large);box-shadow:0 18px 52px #0b361514,0 4px 14px #1c411708;overflow:hidden;animation:ncdUp .45s cubic-bezier(.18,.76,.22,1) both}
.ncd .ncd-lead{position:relative;isolation:isolate;overflow:hidden;background:linear-gradient(112deg,var(--b),var(--a));color:var(--hero);padding:22px 6% 25px}
.ncd-lead:before,.ncd-lead:after{content:"";position:absolute;bottom:-53px;left:-92px;height:162px;width:214px;border:1px solid var(--accent);background:linear-gradient(50deg,var(--accent),transparent 85%);border-radius:120% 0;opacity:.12;z-index:-1;transform:rotate(-22deg);transform-origin:bottom left;animation:ncdLeaf .85s cubic-bezier(.2,.7,.15,1) both}
.ncd-lead:after{transform:rotate(16deg);height:154px;left:-24px;bottom:-86px;opacity:.13;animation-delay:.1s}
.ncd h1,.ncd strong,.ncd bdi,.ncd label{font-family:var(--bold),sans-serif;font-weight:400}
.ncd h1{margin:26px 0 5px;font-size:1.88em;line-height:1.45;text-wrap:balance}
.ncd p{margin:0;text-wrap:pretty}
.ncd-lead p{color:var(--heromuted);max-width:34ch;font-size:.97em;line-height:1.72}
.ncd-top,.ncd-brand,.ncd-badge,.ncd-meta,.ncd-sub,.ncd-bottom,.ncd form div{display:flex;align-items:center;flex-wrap:wrap;gap:9px}
.ncd-top,.ncd-bottom{justify-content:space-between}
.ncd-brand{font:400 1.28em/1.45 var(--word),serif;gap:7px}
.ncd-brand>div:first-child{background:#fff;border-radius:50%;padding:3px}
.ncd-badge{font:400 .81em/1.5 var(--bold),sans-serif;color:var(--accent);gap:4px}
.ncd-badge svg{border:1px solid currentColor;padding:2px;border-radius:50%;stroke-width:2.5}
.ncd-badge path{stroke-dasharray:21;animation:ncdCheck .65s ease .2s both}
.ncd-content{padding:20px 6% 12px}
.ncd-meta{gap:7px;color:var(--brand);font-size:.95em;margin:0 0 16px}
.ncd-meta span{margin-inline-start:auto;font-size:.9em;color:var(--soft)}
.ncd bdi{font-variant-numeric:tabular-nums;unicode-bidi:isolate;direction:ltr}
.ncd a,.ncd button{font:400 .95em/1.55 var(--bold),sans-serif;display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;color:var(--brand);background:none;text-decoration:none;cursor:pointer;padding:6px 0;border:0;border-radius:var(--r);transition:transform .17s ease,background-color .17s ease;touch-action:manipulation}
.ncd a:active,.ncd button:active{transform:scale(.975)}
.ncd a:focus-visible,.ncd button:focus-visible,.ncd input:focus-visible{outline:3px solid var(--brand);outline-offset:3px}
.ncd [disabled]{pointer-events:none;opacity:.6}
.ncd .ncd-primary,.ncd .ncd-outline,.ncd-content>.ncd-button{width:100%;min-height:50px;margin-bottom:9px;padding-inline:8px;font-size:1em}
.ncd .ncd-primary{background:var(--brand);color:var(--onBrand)}
.ncd .ncd-button{background:var(--tint);padding-inline:13px}
.ncd .ncd-outline{border:1px solid var(--line);color:var(--ink)}
.ncd svg{flex-shrink:0;transition:transform .22s ease}
.ncd-primary svg:last-child:not(:first-child),.ncd-outline svg:last-child{margin-inline-start:auto}
.ncd-outline svg:first-child,.ncd-primary svg:first-child:not(:last-child){margin-inline-start:8px}
.ncd-options{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:8px}
.ncd .ncd-options>*{flex:1 1 152px;min-width:0;min-height:48px;padding:8px;font-size:.92em;margin:0}
.ncd .ncd-options .ncd-outline svg{margin:0}
.ncd .ncd-options input{flex-basis:100%}
.ncd .ncd-trail{margin:0 0 12px;padding:16px;background:var(--tint);overflow-wrap:anywhere}
.ncd .ncd-trail strong{display:flex;gap:8px;align-items:center;color:var(--brand);margin-bottom:6px}
.ncd-trail bdi{display:block;color:var(--brand);font-size:.92em;font-family:var(--bold),sans-serif;word-break:break-word;text-align:right}
.ncd .ncd-trail button{padding-inline:6px}
.ncd .ncd-trail svg,.ncd button[data-testid=account-apk]:not(:disabled) svg{animation:ncdDrop .48s ease both}
.ncd [role=alert]{color:var(--danger)}
.ncd .ncd-sub{gap:6px}
.ncd input{scroll-margin-block:60px}
.ncd .ncd-lead{padding-bottom:18px}
.ncd .ncd-meta{padding:10px 12px;background:var(--paper);border-radius:var(--r);margin-bottom:12px}
.ncd .ncd-meta span:empty{display:none}
.ncd .ncd-meta bdi{font-family:var(--bold),sans-serif}
.ncd .ncd-top{row-gap:5px}
@keyframes ncdDrop{0%{transform:translateY(-4px)}65%{transform:translateY(2px)}100%{transform:none}}
.ncd-sub button{flex:1 0 fit-content;min-width:fit-content;font-size:.89em}
.ncd-sub button[aria-expanded=true]{background:var(--tint)}
.ncd-sub button[aria-expanded=true] svg{transform:rotate(-15deg) scale(1.06)}
.ncd .ncd-bottom{border-top:1px solid var(--line);margin-top:12px;padding-top:7px}
.ncd .ncd-bottom button{font-family:var(--regular),sans-serif;font-size:.89em;color:var(--soft)}
.ncd .ncd-bottom svg{width:17px;height:17px}
.ncd .ncd-note,.ncd section{border-radius:var(--r);padding:15px;background:var(--paper);font-size:.93em;animation:ncdIn .27s ease both}
.ncd section{margin-top:10px;scroll-margin:1.25rem;outline:none}
.ncd .ncd-note{margin:0 0 14px}
.ncd .ncd-note button{display:flex;min-height:48px}
.ncd .ncd-note p{overflow-wrap:anywhere;white-space:pre-line;margin-top:5px}
.ncd .ncd-pause{background:var(--warn)}
.ncd .ncd-wait{display:flex;align-items:center;gap:10px}
.ncd details.ncd-note{padding-block:3px}
.ncd details[open]{padding-bottom:12px}
.ncd summary{cursor:pointer;font-family:var(--bold),sans-serif;color:var(--brand);line-height:1.6;padding-block:12px;border-radius:var(--r)}
.ncd summary:focus-visible{outline:3px solid var(--brand);outline-offset:2px}
.ncd ol{padding-inline-start:24px;margin:7px 0}
.ncd li+li{margin-top:6px}
.ncd form div{margin:10px 0;gap:6px}
.ncd form p{font-size:.95em;color:var(--soft)}
.ncd input{font:400 max(16px,1em)/1.5 var(--regular),sans-serif;padding:9px 12px;border:1px solid var(--line);border-radius:var(--r);color:var(--ink);background:var(--surface);width:100%;min-width:0;height:46px}
.ncd form input{flex:1 0 100px}
.ncd input[aria-invalid=true]{border-color:var(--danger)}
.ncd form:has(input[aria-invalid=true]) p{color:var(--danger)}
@keyframes ncdCheck{from{stroke-dashoffset:22}to{stroke-dashoffset:0}}
@keyframes ncdUp{from{opacity:0;transform:translateY(13px) scale(.988)}}
@keyframes ncdLeaf{from{opacity:0;transform:rotate(6deg) scale(.85)}}
@keyframes ncdIn{from{opacity:0;transform:translateX(-10px)}}
@media(hover:hover){.ncd a:hover,.ncd button:hover{transform:translateY(-2px)}.ncd-primary:hover svg{transform:translateY(2px)}.ncd-bottom button:first-child:hover svg{transform:rotate(-65deg)}}
@media(max-width:360px),(max-height:570px){.ncd{padding:8px}.ncd .ncd-lead{padding:14px 5% 18px}.ncd h1{margin:14px 0 2px;font-size:1.6em}.ncd-content{padding:14px 5% 7px}.ncd-top,.ncd-bottom{gap:4px}.ncd-brand{font-size:1.09em}.ncd a,.ncd button{gap:5px}.ncd .ncd-meta{gap:6px;margin-bottom:10px}.ncd-meta span{font-size:.86em}}
@media(prefers-reduced-motion:reduce){.ncd *,.ncd *:before,.ncd *:after{animation:none!important;transition:none!important;scroll-behavior:auto!important}.ncd a:hover,.ncd button:hover,.ncd a:active,.ncd button:active,.ncd svg{transform:none!important}}
`;
