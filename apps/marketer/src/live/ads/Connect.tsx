// Connecting a Facebook page or an Instagram professional account. These buttons never open a browser, a custom tab,
// a web view or a web sign-in session. Meta's official mobile SDKs cannot sign in with the business configuration this
// integration needs (Facebook Login for Business), and Instagram's business sign-in is web-only, so an in-app official
// sign-in is not available yet: the sheet says so, can open the official app itself (or its store page when missing),
// and offers the link review the team completes. Opening or returning from the app changes no state. Where the
// environment runs the simulated provider, she can try each connection outcome explicitly.
import React, { useState } from "react";
import { Linking, Platform, StyleSheet, View } from "react-native";
import { ExternalLink, Store } from "lucide-react-native";
import { ChoiceCards } from "@naturecare/ui";
import { Button, Card, Txt } from "../../design/kit";
import { space } from "../../design/tokens";
import { Sheet } from "../storefront/controls";
import { AdButton, AdOutcome, AdWait } from "./Motion";
import type { AdAction } from "./api";
import { platformName, type AdPlatform } from "./model";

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

const apps: Record<AdPlatform, { scheme: string; android: string; ios: string }> = {
  facebook: { scheme: "fb://", android: "market://details?id=com.facebook.katana", ios: "itms-apps://apps.apple.com/app/id284882215" },
  instagram: { scheme: "instagram://app", android: "market://details?id=com.instagram.android", ios: "itms-apps://apps.apple.com/app/id389801252" },
};

export function ConnectSheet({ platform, simulation, busy, operation, error, onSimulate, onManual, onClose }: {
  platform: AdPlatform; simulation: boolean; busy: boolean; operation?: AdAction; error: string;
  onSimulate: (scenario: SimulationScenario) => Promise<boolean>; onManual: () => void; onClose: () => void;
}) {
  const [scenario, setScenario] = useState<SimulationScenario>("ready");
  const [app, setApp] = useState<"idle" | "opened" | "missing">("idle");
  const name = platformName[platform];
  async function openApp() {
    // Only the official app or its store listing: no browser fallback of any kind.
    try {
      if (Platform.OS === "web") throw new Error("no app on the web preview");
      await Linking.openURL(apps[platform].scheme);
      setApp("opened");
    } catch { setApp("missing"); }
  }
  async function openStore() {
    if (Platform.OS === "web") return;
    await Linking.openURL(Platform.OS === "ios" ? apps[platform].ios : apps[platform].android).catch(() => setApp("missing"));
  }
  return <Sheet title={platform === "facebook" ? "اربطي فيسبوك" : "اربطي إنستغرام"} busy={busy} onClose={onClose} footer={
    <View style={styles.group}>
      {simulation && <AdButton title="شغّلي تجربة الربط" mark="identity" testID="ads-simulate-run" loading={busy && operation === "simulate_connect"}
        disabled={busy} onPress={async () => { if (await onSimulate(scenario)) onClose(); }} />}
      <AdButton title="إضافة بالرابط" mark="identity" variant={simulation ? "secondary" : undefined} testID="ads-connect-manual" disabled={busy} onPress={onManual} />
    </View>
  }>
    <View style={styles.group} testID={"ads-connect-sheet-" + platform}>
      <Card style={styles.group}>
        <Txt kind="heading">الربط من داخل تطبيق {name} غير متاح بعد</Txt>
        <Txt kind="small" tone="soft">
          صلاحيات صفحات الأعمال والإعلانات ما بتنطلب من تطبيق {name} الرسمي حالياً، وما منفتح المتصفح بدالكِ. فيكِ تجهّزي الصفحة أو الحساب المهني من التطبيق، وبعدين تضيفيه بالرابط ليراجعه الفريق.
        </Txt>
        <Button title={`افتحي تطبيق ${name}`} icon={ExternalLink} small variant="secondary" testID="ads-open-official-app" disabled={busy} onPress={() => void openApp()} />
        {app === "opened" && <Txt kind="small" tone="soft">فتح التطبيق لحاله ما بيغير حالة الربط. «متصل» بيظهر بس بعد تفويض موثّق، و«جاهز للإعلان» بعد تحقق الخادم.</Txt>}
        {app === "missing" && <View style={styles.group}>
          <AdOutcome meaning="attention" label={`ما قدرنا نفتح تطبيق ${name}`} detail="إذا مو مثبت، ثبّتيه من المتجر، أو كملي بالرابط." />
          {Platform.OS !== "web" && <Button title="ثبّتي التطبيق من المتجر" icon={Store} small variant="ghost" onPress={() => void openStore()} />}
        </View>}
      </Card>
      {simulation && <Card style={styles.group}>
        <Txt kind="heading">تجربة الربط (محاكاة)</Txt>
        <Txt kind="small" tone="soft">بيئة المعاينة بتشغّل مزوّداً تجريبياً. اختاري النتيجة اللي بدك تجربيها، وما بيوصل شي لـ Meta.</Txt>
        <ChoiceCards label="نتيجة الربط التجريبي" value={scenario} onChange={setScenario}
          options={scenarios.map((item) => ({ ...item, testID: "ads-simulate-" + item.key, disabled: busy }))} />
      </Card>}
      {busy && operation === "simulate_connect" && <AdWait action="simulate_connect" />}
      {error ? <AdOutcome meaning="problem" label={error} /> : null}
      {!simulation && <Txt kind="caption" tone="soft">بعد الإضافة بالرابط، بتتابعي الحالة من «صفحاتي وحساباتي».</Txt>}
    </View>
  </Sheet>;
}

const styles = StyleSheet.create({ group: { gap: space.md } });
