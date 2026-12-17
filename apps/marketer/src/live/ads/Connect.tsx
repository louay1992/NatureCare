// Connecting a Facebook Page and the Instagram professional account linked to it, from «صفحاتي» or from the campaign
// wizard. «المتابعة مع فيسبوك» opens Meta's consent inside the official Facebook app: the screen that shows NatureCare's
// name and the permissions asked. Never a browser, a custom tab or a web view. After her consent the server verifies
// Meta's answer and lists her Pages; a Page with an eligible Instagram account shows both, and one confirmation saves
// both. A Page without Instagram is saved alone, with the way to link Instagram to it and «تحقّقي من الربط». «متصل» shows
// once the server saved a verified consent, «جاهزة للإعلان» once it confirmed NatureCare's ad account may advertise with
// that identity. Every ending returns her where she started. The preview's simulated provider stays available.
import React, { useMemo, useState } from "react";
import { Linking, Platform, StyleSheet, View } from "react-native";
import { ExternalLink, Link2, RefreshCw, Store } from "lucide-react-native";
import { ChannelMark, ChannelPairCard, ChoiceCards, ConsentBridge, PlatformNote, Stepper, type ChannelState, type ConsentPhase } from "@naturecare/ui";
import { Button, Card, Txt } from "../../design/kit";
import { usePalette } from "../../design/Theme";
import { space } from "../../design/tokens";
import { rtlRow, Sheet } from "../storefront/controls";
import { AdButton, AdOutcome, AdScene, AdWait } from "./Motion";
import type { AdAction } from "./api";
import { channelState, connectWording, groupChannels, keepSaved, mentionsAndroidApp, selectionKeys, webAddSteps, type ChannelGroup, type ConnectPlatform, type ConnectReadiness } from "./connectFlow";
import type { MetaLink } from "./meta";
import type { ConnectView } from "./metaConnect";
import { platformName } from "./model";

export type SimulationScenario = "ready" | "checking" | "needs_approval" | "no_assets" | "expired";
const scenarios: { key: SimulationScenario; title: string; detail: string }[] = [
  { key: "ready", title: "جاهزة للإعلان", detail: "تفويض موثّق، والخادم أكد صلاحية الإعلان" },
  { key: "checking", title: "قيد التحقق", detail: "وصل التفويض والخادم لسا عم يتحقق من الصلاحيات" },
  { key: "needs_approval", title: "بانتظار موافقتكِ", detail: "مدير الصفحة لازم يوافق على طلب الشريك" },
  { key: "no_assets", title: "ما في هوية صالحة", detail: "الحساب ما فيه صفحة أو حساب مهني قابل للإعلان" },
  { key: "expired", title: "انتهى التفويض", detail: "التفويض القديم انتهى ولازم إعادة الربط" },
];
export const simulationOutcome: Record<SimulationScenario, { meaning: "done" | "attention" | "problem" | "info"; label: string; detail: string }> = {
  ready: { meaning: "done", label: "متصلة وجاهزة للإعلان (محاكاة)", detail: "صارت الهوية جاهزة. الطلبات اللي بانتظار التفويض بتنحجز مرة واحدة إذا الشروط ما تغيرت." },
  checking: { meaning: "info", label: "متصلة، وقيد التحقق من الصلاحيات (محاكاة)", detail: "فيكِ تحضّري الإعلان. الحجز بيصير بعد ما يكتمل التحقق." },
  needs_approval: { meaning: "attention", label: "بانتظار موافقتكِ (محاكاة)", detail: "وافقي على طلب الشريك من صفحاتي، وبعدها بنتحقق." },
  no_assets: { meaning: "problem", label: "ما لقينا صفحة أو حساب مهني صالح (محاكاة)", detail: "تأكدي إنكِ مديرة الصفحة أو الحساب المهني، أو أضيفيه بالرابط." },
  expired: { meaning: "problem", label: "انتهى التفويض (محاكاة)", detail: "أعيدي الربط. الطلبات المرتبطة بهالهوية رجعت لتحتاج إجراء." },
};

const steps = ["الموافقة في فيسبوك", "اختيار الصفحة", "صلاحية الإعلان"];
const asked = [
  "عرض الصفحات اللي بتديريها",
  "قراءة تفاعل الصفحة لعرض منشوراتها",
  "حساب إنستغرام المهني المرتبط بالصفحة",
  "ربط الصفحة بحساب NatureCare الإعلاني",
];
const facebookStore = { android: "market://details?id=com.facebook.katana", ios: "itms-apps://apps.apple.com/app/id284882215" };
export type SavedChannel = MetaLink & { key: string; accessState?: string };
export { connectReadiness, type ConnectReadiness } from "./connectFlow";

export function ConnectSheet({ onApproval, automaticAccess, platform, readiness, view, returnsToDraft, draftSaved, focusKey, simulation, busy, operation, error,
  onBegin, onStop, onSave, onLinkInstagram, onSimulate, onManual, onFinish }: {
  onApproval?: (id: string) => void; automaticAccess?: boolean; platform: ConnectPlatform; readiness: ConnectReadiness; view: ConnectView | null;
  /** She started from the campaign wizard: the last button returns her to her draft. */
  returnsToDraft: boolean;
  /** That draft is saved on the server, so the sheet may say it is kept. */
  draftSaved: boolean;
  /** «تحقّقي من الربط» came back for this Page: it is chosen again. */
  focusKey?: string;
  simulation: boolean; busy: boolean; operation?: AdAction; error: string;
  onBegin: () => void; onStop: () => void;
  /** The saved channels; a problem when the Page was saved and its Instagram account was not. */
  onSave: (keys: string[], activateKey?: string) => Promise<{ saved: SavedChannel[]; problem?: string } | null>;
  onLinkInstagram: (pageKey: string) => void;
  onSimulate: (scenario: SimulationScenario) => Promise<boolean>;
  onManual: () => void;
  /** Closes the sheet and returns to where she started; the saved channels let the wizard choose the new identity. */
  onFinish: (saved?: SavedChannel[]) => void;
}) {
  const [scenario, setScenario] = useState<SimulationScenario>("ready");
  const [selected, setSelected] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saved, setSaved] = useState<SavedChannel[]>();
  // Everything saved while the sheet is open, kept across «تحقّقي من الربط»: every ending returns it to the wizard.
  const [kept, setKept] = useState<SavedChannel[]>([]);
  const finished = kept.length ? kept : undefined;
  const phase = view?.phase;
  const assets = view?.phase === "ready" ? view.result.assets : undefined;
  const { groups, loose } = useMemo(() => groupChannels(assets ?? []), [assets]);
  const attempt = view && "record" in view ? view.record?.attemptId : undefined;
  // A new result starts a new choice: the Page she came back for, else the only one offered. A result she returns to
  // after the app was closed counts as new too, so the first render chooses as well.
  const resultKey = `${attempt ?? ""}|${phase ?? ""}|${focusKey ?? ""}`;
  const [seen, setSeen] = useState<string>();
  if (seen !== resultKey) {
    setSeen(resultKey);
    setSaved(undefined); setSaveError("");
    const only = groups.length + loose.length === 1 ? (groups[0]?.page.key ?? loose[0]?.key) : undefined;
    setSelected(groups.some((group) => group.page.key === focusKey) ? focusKey : only);
  }
  const chosenGroup = groups.find((group) => group.page.key === selected);
  const chosenLoose = loose.find((asset) => asset.key === selected);
  const waiting = phase === "starting" || phase === "consent" || phase === "verifying";
  const name = platformName[platform];

  const allowActivation = automaticAccess && platform === "facebook" && !!chosenGroup;
  async function save(activate = false) {
    const keys = chosenGroup ? (activate ? [chosenGroup.page.key] : selectionKeys(chosenGroup)) : chosenLoose ? [chosenLoose.key] : [];
    if (!keys.length || saving) return;
    setSaving(true); setSaveError("");
    const result = await onSave(keys, activate && allowActivation ? chosenGroup?.page.key : undefined).catch((problem: Error) => { setSaveError(problem.message); return null; });
    setSaving(false);
    if (!result) return;
    setSaved(result.saved);
    setKept((before) => keepSaved(before, result.saved));
    if (result.problem) setSaveError(result.problem);
  }
  async function openStore() {
    if (Platform.OS === "web") return;
    await Linking.openURL(Platform.OS === "ios" ? facebookStore.ios : facebookStore.android).catch(() => undefined);
  }

  // The heading tells where she is in the three steps, and the bridge shows the trip to Facebook and back.
  const stepIndex = saved ? 2 : phase === "ready" ? 1 : 0;
  const bridge: { phase: ConsentPhase; label: string; detail?: string } | null =
    phase === "starting" ? { phase: "waiting", label: "عم نفتح موافقة Meta في تطبيق فيسبوك…" }
      : phase === "consent" ? { phase: "waiting", label: "وافقي من تطبيق فيسبوك",
        detail: "إذا طلب فيسبوك تسجيل الدخول أولاً، سجّلي وكمّلي الطلب نفسه." + (draftSaved ? " مسودتكِ محفوظة بالخطوة نفسها." : "") }
        : phase === "verifying" ? { phase: "verifying", label: "عم نتأكد من موافقتكِ مع Meta…", detail: "الخادم بيتحقق من الرد قبل ما يعرض صفحاتكِ." }
          : phase === "cancelled" ? { phase: "stopped", label: "ألغيتِ الموافقة", detail: draftSaved ? "ما تغيّر شي. مسودتكِ وقنواتكِ متل ما هي." : "ما تغيّر شي. قنواتكِ متل ما هي." }
            : !view && readiness === "ready" ? { phase: "ready", label: platform === "facebook" ? "اربطي صفحتكِ عبر فيسبوك" : "موافقة الربط عبر فيسبوك",
              detail: "بنفتح تطبيق فيسبوك على شاشة Meta اللي بتعرض اسم NatureCare والصلاحيات المطلوبة." } : null;

  const pending = saved?.find((entry) => entry.accessState === "pending");
  const finishTitle = returnsToDraft ? "ارجعي للمسودة" : "تمّ";
  const footer = <View style={styles.group}>
    {waiting ? <AdButton title="إلغاء الانتظار" mark="cancel" variant="ghost" testID="ads-connect-stop" onPress={onStop} />
      : saved ? <>
        {pending && <AdButton title="راجعي طلبات Meta" mark="identity" testID="ads-open-approval" onPress={() => {
          onApproval?.(pending.pageId);
          void Linking.openURL("https://business.facebook.com/settings/requests/").then(() => onFinish(finished))
            .catch(() => setSaveError("افتحي طلبات محفظة الأعمال المالكة من المتصفح أو راجعي «الوصول إلى الصفحة»."));
        }} />}
        <AdButton title={finishTitle} variant={pending ? "ghost" : undefined} mark={returnsToDraft ? "back" : "forward"} testID="ads-connect-finish" onPress={() => onFinish(finished)} />
      </>
        : phase === "ready" && (groups.length || loose.length) ? <>
          {allowActivation && <Txt kind="small" tone="soft">بتفعيل الإعلان بتسمحي لـ NatureCare تطلب صلاحية الإعلان فقط على «{chosenGroup.page.name}». ملكية الصفحة بتبقى إلك، وما بينحجز أي رصيد.</Txt>}
          <AdButton title={allowActivation ? "اربطي الصفحة واطلبي التفعيل" : chosenGroup?.instagram ? "احفظي الصفحة وإنستغرام" : chosenLoose ? "احفظي حساب إنستغرام" : "احفظي الصفحة"}
            mark="save" testID="ads-connect-save" loading={saving} disabled={!selected || saving} onPress={() => void save(allowActivation)} />
          {allowActivation && <AdButton title={chosenGroup.instagram ? "ربط الصفحة وإنستغرام فقط" : "ربط فقط"} mark="save" variant="ghost" disabled={saving} onPress={() => void save()} />}
          <AdButton title="رجوع بدون حفظ" mark="back" variant="ghost" disabled={saving} onPress={() => onFinish(finished)} />
        </>
          : phase === "cancelled" || phase === "failed" || phase === "expired" || phase === "ready" ? <>
            {readiness === "ready" && <AdButton title="جرّبي مرة ثانية" mark="retry" testID="ads-connect-retry" onPress={onBegin} />}
            <AdButton title="إضافة بالرابط" mark="identity" variant="secondary" testID="ads-connect-manual" onPress={onManual} />
          </>
            : <>
              {readiness === "ready" && <AdButton title="المتابعة مع فيسبوك" mark="forward" testID="ads-connect-begin" disabled={busy} onPress={onBegin} />}
              {simulation && <AdButton title="شغّلي تجربة الربط" mark="identity" variant={readiness === "ready" || readiness === "web" ? "secondary" : undefined}
                testID="ads-simulate-run" loading={busy && operation === "simulate_connect"}
                disabled={busy} onPress={async () => { if (await onSimulate(scenario)) onFinish(); }} />}
              <AdButton title="إضافة بالرابط" mark="identity" variant={readiness === "web" ? undefined : readiness === "ready" && simulation ? "ghost" : readiness === "ready" || simulation ? "secondary" : undefined}
                testID="ads-connect-manual" disabled={busy} onPress={onManual} />
            </>}
  </View>;

  // In the browser the sheet explains adding by link, so its title asks that question rather than promising a connection.
  return <Sheet title={connectWording(platform, readiness === "web").sheet} busy={busy || saving} expanded={phase === "ready"}
    onClose={() => onFinish(finished)} footer={footer}>
    <View style={styles.group} testID={"ads-connect-sheet-" + platform}>
      {(readiness === "ready" || view) && <Stepper steps={steps} current={stepIndex} />}
      <AdScene key={(saved ? "saved" : phase ?? "intro") + (attempt ?? "")} direction={phase === "cancelled" ? "back" : "forward"} style={styles.group}>
        {bridge && <ConsentBridge testID="ads-connect-bridge" phase={bridge.phase} label={bridge.label} detail={bridge.detail} />}

        {!view && <Intro platform={platform} readiness={readiness} name={name} onStore={() => void openStore()} />}
        {!view && simulation && <Card style={styles.group}>
          <Txt kind="heading">تجربة الربط (محاكاة)</Txt>
          <Txt kind="small" tone="soft">بيئة المعاينة بتشغّل مزوّداً تجريبياً. اختاري النتيجة اللي بدك تجربيها، وما بيوصل شي لـ Meta.</Txt>
          <ChoiceCards label="نتيجة الربط التجريبي" value={scenario} onChange={setScenario}
            options={scenarios.map((item) => ({ ...item, testID: "ads-simulate-" + item.key, disabled: busy }))} />
        </Card>}
        {!view && busy && operation === "simulate_connect" && <AdWait action="simulate_connect" />}

        {phase === "ready" && !saved && <Choose groups={groups} loose={loose} selected={selected} onSelect={setSelected} saving={saving} />}
        {saved && <Saved saved={saved} groups={groups} loose={loose} returnsToDraft={returnsToDraft} onLinkInstagram={onLinkInstagram} />}

        {view?.phase === "unavailable" && <Unavailable reason={view.reason} onStore={() => void openStore()} />}
        {view?.phase === "failed" && <AdOutcome meaning="problem" label={view.error} detail={(draftSaved ? "مسودتكِ محفوظة. " : "") + "جرّبي مرة ثانية أو أضيفي الصفحة بالرابط."} />}
        {view?.phase === "expired" && <AdOutcome meaning="problem" label="انتهت مهلة الربط" detail={"مرّ وقت طويل على الموافقة. أعيدي الربط" + (draftSaved ? "، ومسودتكِ محفوظة." : ".")} />}
        {saveError ? <AdOutcome meaning="problem" label={saveError} /> : null}
        {error && !view ? <AdOutcome meaning="problem" label={error} /> : null}
      </AdScene>
    </View>
  </Sheet>;
}

function Intro({ platform, readiness, name, onStore }: { platform: ConnectPlatform; readiness: ConnectReadiness; name: string; onStore: () => void }) {
  const color = usePalette();
  if (readiness === "checking") return <AdWait label="عم نتأكد من جاهزية الربط…" />;
  if (readiness === "ready") return <>
    {platform === "instagram" && <Card style={styles.group}>
      <View style={[rtlRow, styles.row]}><ChannelMark channel="instagram" size={20} /><Txt kind="heading" style={styles.flex}>إنستغرام بيمرّ من صفحتكِ</Txt></View>
      <Txt kind="small" tone="soft">حساب إنستغرام المهني بيرتبط بصفحة فيسبوك، فالموافقة عليه بتتم من تطبيق فيسبوك نفسه، وبعدها بنعرض الحساب المرتبط بصفحتكِ لتحفظيهم سوا.</Txt>
    </Card>}
    <Card style={styles.group}>
      <Txt kind="heading">شو رح تطلب منكِ Meta</Txt>
      {asked.filter((line) => platform !== "facebook" || !line.includes("إنستغرام")).map((line) => <View key={line} style={[rtlRow, styles.row]}>
        <View style={[styles.dot, { backgroundColor: color.gold }]} /><Txt kind="small" style={styles.flex}>{line}</Txt>
      </View>)}
      <Txt kind="caption" tone="soft">ما منحفظ رمز الدخول على هاتفكِ. الخادم بيتحقق من الموافقة مع Meta مرة وحدة.</Txt>
    </Card>
  </>;
  if (readiness === "web") return <WebIntro platform={platform} />;
  if (readiness === "facebook_missing") return <Card style={styles.group}>
    <AdOutcome meaning="attention" label="تطبيق فيسبوك مو مثبت على هالجهاز" detail="الموافقة بتنفتح داخل تطبيق فيسبوك الرسمي. ثبّتيه وارجعي، أو أضيفي الصفحة بالرابط." />
    {Platform.OS !== "web" && <Button title="ثبّتي فيسبوك من المتجر" icon={Store} small variant="secondary" testID="ads-connect-store" onPress={onStore} />}
  </Card>;
  const detail = readiness === "build"
    ? `افتحي تطبيق NatureCare على أندرويد لتربطي ${name} من تطبيق فيسبوك. من هون فيكِ تضيفيه بالرابط ليراجعه الفريق.`
    : readiness === "server" ? "فريق NatureCare عم يجهّز الربط من تطبيق فيسبوك. لحد ما يجهز، أضيفي الصفحة أو الحساب بالرابط ليراجعه الفريق."
      : "ما فينا نربط من Meta لحسابكِ الآن. أضيفي الصفحة أو الحساب بالرابط ليراجعه الفريق.";
  return <Card style={styles.group} >
    <Txt kind="heading">الربط من تطبيق فيسبوك غير متاح هون</Txt>
    <Txt kind="small" tone="soft">{detail}</Txt>
  </Card>;
}

// The browser (web.nature-care.net): Meta's consent runs only inside the Facebook app, so here adding by link is the way
// in, not a fallback (owner's decision: never a browser OAuth from these buttons). It leads with that path and its four
// steps as they run (the request, her approval in Meta when the card asks, the team's check), and names the Android app
// only to a visitor on Android, who can install it.
function WebIntro({ platform }: { platform: ConnectPlatform }) {
  const color = usePalette();
  const android = mentionsAndroidApp(typeof navigator === "undefined" ? undefined : navigator.userAgent);
  const what = platform === "facebook" ? "صفحتكِ على فيسبوك" : "حساب إنستغرام المهني";
  return <PlatformNote testID="ads-connect-web" tone="brand" icon={<Link2 size={22} color={color.brand} aria-hidden />}
    title={platform === "facebook" ? "أضيفي صفحتكِ بالرابط" : "أضيفي حسابكِ بالرابط"}
    body={`من المتصفح بتضيفي ${what} بالرابط: بتطلبي التفويض، بتوافقي على طلبنا في Meta، والفريق بيتحقق قبل ما يصير جاهز للإعلان.`}
    steps={webAddSteps(platform)}>
    <View style={[rtlRow, styles.row]}>
      <ChannelMark channel={platform} size={18} />
      <Txt kind="caption" tone="soft" style={styles.flex}>{android
        ? "الربط المباشر بموافقة Meta بيتم من تطبيق NatureCare على أندرويد، داخل تطبيق فيسبوك نفسه."
        : "الربط المباشر بموافقة Meta بيتم داخل تطبيق فيسبوك، وما منفتحه من المتصفح حفاظاً على حسابكِ."}</Txt>
    </View>
  </PlatformNote>;
}

function Choose({ groups, loose, selected, onSelect, saving }: {
  groups: ChannelGroup[]; loose: ReturnType<typeof groupChannels>["loose"]; selected?: string; onSelect: (key: string) => void; saving: boolean;
}) {
  if (!groups.length && !loose.length) return <AdOutcome meaning="problem" label="ما لقينا صفحة أو حساب مهني تديريه"
    detail="تأكدي إنكِ مديرة الصفحة في Meta، وإنكِ اخترتِ الصفحة أثناء الموافقة، وبعدين جرّبي مرة ثانية." />;
  return <View style={styles.group} accessibilityRole="radiogroup" accessibilityLabel="الصفحات المتاحة">
    <Txt kind="heading" accessibilityRole="header">{groups.length === 1 && !loose.length ? "صفحتكِ" : "اختاري الصفحة"}</Txt>
    {groups.some((group) => group.instagram) && <Txt kind="small" tone="soft">إذا كان مع الصفحة حساب إنستغرام مهني، بنحفظهم سوا بتأكيد واحد.</Txt>}
    {groups.map((group) => <ChannelPairCard key={group.page.key} testID={"ads-connect-page-" + group.page.key}
      page={{ title: group.page.name, picture: group.page.pictureUrl }}
      instagram={group.instagram && { title: group.instagram.name, picture: group.instagram.pictureUrl }}
      instagramNote={group.instagram ? undefined : "بلا حساب إنستغرام مهني مرتبط"}
      selected={selected === group.page.key} saving={saving && selected === group.page.key} disabled={saving}
      onPress={() => onSelect(group.page.key)} />)}
    {loose.length > 0 && <>
      <Txt kind="small" tone="soft">حسابات إنستغرام صفحتها مو ضمن هالموافقة:</Txt>
      <ChoiceCards label="حسابات إنستغرام" value={loose.some((asset) => asset.key === selected) ? selected! : null} onChange={onSelect}
        options={loose.map((asset) => ({ key: asset.key, title: asset.name, detail: "حساب إنستغرام مهني", testID: "ads-connect-instagram-" + asset.key, disabled: saving }))} />
    </>}
  </View>;
}

function Saved({ saved, groups, loose, returnsToDraft, onLinkInstagram }: {
  saved: SavedChannel[]; groups: ChannelGroup[]; loose: ReturnType<typeof groupChannels>["loose"]; returnsToDraft: boolean;
  onLinkInstagram: (pageKey: string) => void;
}) {
  const state = (key?: string): ChannelState | undefined => {
    const entry = key ? saved.find((item) => item.key === key) : undefined;
    return entry ? channelState(entry.status) : undefined;
  };
  const group = groups.find((item) => saved.some((entry) => entry.key === item.page.key));
  const alone = loose.find((asset) => saved.some((entry) => entry.key === asset.key));
  const access = saved.find((entry) => entry.accessState)?.accessState;
  const ready = saved.every((entry) => entry.status === "verified");
  return <View style={styles.group} testID="ads-connect-saved">
    {access && !ready ? <AdOutcome meaning="info" label={access === "pending" ? "بقيت موافقة مسؤول الصفحة" : "تم ربط الصفحة"}
      detail={access === "pending" ? "راجعي طلب NatureCare من حساب مسؤول الصفحة. بعد الموافقة بنتحقق تلقائياً."
        : access === "expired" ? "انتهت مهلة التفعيل. افتحي صفحاتي لتكملي التفعيل."
        : access === "unknown" ? "ما تأكدنا من نتيجة الطلب. راجعي حالة الصفحة قبل أي محاولة جديدة."
        : "تابعي حالة التفعيل من صفحاتي. ما انحجز أي رصيد."} /> : <AdOutcome meaning={ready ? "done" : "info"} label={ready ? (saved.length > 1 ? "اتصلت القناتين وجاهزات للإعلان" : "اتصلت وجاهزة للإعلان") : "اتصلت. بنتحقق من صلاحية الإعلان"}
      detail={ready ? "بيظهر اسمها في معاينة الحملة قبل ما تؤكدي الحجز." : (returnsToDraft ? "فيكِ تكمّلي المسودة، والحجز" : "فيكِ تجهّزي حملة، والحجز")
        + " بيصير بعد ما يأكد الخادم إن حساب NatureCare الإعلاني بيقدر يعلن بهالهوية."} />}
    {group && <ChannelPairCard page={{ title: group.page.name, picture: group.page.pictureUrl }}
      instagram={group.instagram && saved.some((entry) => entry.key === group.instagram!.key) ? { title: group.instagram.name, picture: group.instagram.pictureUrl } : undefined}
      selected result={{ facebook: state(group.page.key), instagram: state(group.instagram?.key) }} />}
    {alone && <Card style={styles.group}>
      <View style={[rtlRow, styles.row]}><ChannelMark channel="instagram" size={20} /><Txt kind="heading" style={styles.flex}>{alone.name}</Txt></View>
      <Txt kind="small" tone={state(alone.key) === "ready" ? "success" : "info"}>{state(alone.key) === "ready" ? "متصل · جاهزة للإعلان" : "متصل · بانتظار صلاحية الإعلان"}</Txt>
    </Card>}
    {group && !group.instagram && !access && <Card style={styles.group} >
      <View style={[rtlRow, styles.row]}><ChannelMark channel="instagram" size={20} /><Txt kind="heading" style={styles.flex}>ربط إنستغرام بالصفحة</Txt></View>
      <Txt kind="small" tone="soft">١. افتحي صفحة «{group.page.name}» في تطبيق فيسبوك.</Txt>
      <Txt kind="small" tone="soft">٢. من إعدادات الصفحة اختاري «الحسابات المرتبطة» ثم «إنستغرام» واربطي حسابكِ المهني.</Txt>
      <Txt kind="small" tone="soft">٣. ارجعي لهون واضغطي «تحقّقي من الربط».</Txt>
      <View style={styles.actions}>
        {Platform.OS !== "web" && <Button title="افتحي تطبيق فيسبوك" icon={ExternalLink} small variant="secondary" testID="ads-connect-open-facebook"
          onPress={() => { void Linking.openURL("fb://").catch(() => undefined); }} />}
        <Button title="تحقّقي من الربط" icon={RefreshCw} small variant="ghost" testID="ads-connect-check-instagram" onPress={() => onLinkInstagram(group.page.key)} />
      </View>
    </Card>}
  </View>;
}

function Unavailable({ reason, onStore }: { reason: string; onStore: () => void }) {
  if (reason === "app_switch_disabled") return <AdOutcome meaning="attention" label="Meta ما فتحت الموافقة من تطبيق فيسبوك"
    detail="إعداد Meta لهالتطبيق ما بيسمح بالموافقة من تطبيق فيسبوك حالياً. أضيفي الصفحة بالرابط ليراجعها الفريق." />;
  return <Card style={styles.group}>
    <AdOutcome meaning="attention" label="ما قدرنا نفتح تطبيق فيسبوك" detail="الموافقة بتنفتح داخل تطبيق فيسبوك الرسمي. تأكدي إنه مثبت ومفعّل، أو أضيفي الصفحة بالرابط." />
    {Platform.OS !== "web" && <Button title="ثبّتي فيسبوك من المتجر" icon={Store} small variant="secondary" onPress={onStore} />}
  </Card>;
}

const styles = StyleSheet.create({
  group: { gap: space.md },
  row: { gap: space.sm },
  flex: { flex: 1 },
  actions: { flexDirection: "row-reverse", flexWrap: "wrap", gap: space.sm },
  dot: { width: 6, height: 6, borderRadius: 3 },
});
