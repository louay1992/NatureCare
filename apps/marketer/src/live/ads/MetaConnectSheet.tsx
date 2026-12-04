import React, { useEffect, useRef, useState } from "react";
import { Image, Pressable, StyleSheet, View } from "react-native";
import { Camera, Circle, CircleCheck, Link2, Store } from "lucide-react-native";
import { Card, Txt } from "../../design/kit";
import { useFeedback } from "../../design/Feedback";
import { themedStyles, usePalette } from "../../design/Theme";
import { space, touch } from "../../design/tokens";
import { rtlRow, Sheet } from "../storefront/controls";
import { AdButton, AdOutcome, AdWait } from "./Motion";
import { cancelMetaDiscovery, discoverMetaAssets, linkMetaAsset, MetaConnectCancelled, type MetaAsset, type MetaDiscovery } from "./meta";
import { platformName } from "./model";

export type MetaDiscoveryTask = {
  result: Promise<MetaDiscovery>;
  readonly pending: boolean;
  discard: () => void;
  consume: () => void;
};
type LinkingResult = Awaited<ReturnType<typeof linkMetaAsset>>;
type Phase = "discovering" | "choose" | "empty" | "cancelled" | "failed";

/** Starts on the button press so the platform can associate the system browser with the user's gesture. */
export function startMetaDiscovery(): MetaDiscoveryTask {
  const controller = new AbortController();
  let pending = true;
  let finished = false;
  let readyAttempt: string | undefined;
  const result = discoverMetaAssets(controller.signal).then((value) => {
    if (finished) void cancelMetaDiscovery(value.attemptId);
    else readyAttempt = value.attemptId;
    return value;
  }).finally(() => { pending = false; });
  // The sheet subscribes on mount. A fast failure should still become a visible state instead of an unhandled rejection.
  void result.catch(() => {});
  return {
    result,
    get pending() { return pending && !finished; },
    discard() {
      if (finished) return;
      finished = true;
      controller.abort();
      if (readyAttempt) void cancelMetaDiscovery(readyAttempt);
    },
    consume() { finished = true; readyAttempt = undefined; },
  };
}

export function MetaConnectSheet({ task, onRetry, onClose, onManual, onLinked }: {
  task: MetaDiscoveryTask; onRetry: () => void; onClose: () => void; onManual: () => void; onLinked: (result: LinkingResult) => void;
}) {
  const [phase, setPhase] = useState<Phase>("discovering");
  const [discovery, setDiscovery] = useState<MetaDiscovery>();
  const [selected, setSelected] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const savingRequest = useRef<AbortController | null>(null);
  const sheetClose = useRef<(() => void) | null>(null);
  const useManual = useRef(false);
  const color = usePalette();
  useEffect(() => {
    let observing = true;
    void task.result.then((value) => {
      if (!observing) return;
      setDiscovery(value);
      setSelected(value.assets.length === 1 ? value.assets[0].key : undefined);
      setPhase(value.assets.length ? "choose" : "empty");
    }).catch((problem: unknown) => {
      if (observing) setPhase(problem instanceof MetaConnectCancelled ? "cancelled" : "failed");
    });
    // Discovery is owned by AdsRoot so a protected system-browser handoff can transfer it to a new view.
    return () => { observing = false; savingRequest.current?.abort(); };
  }, [task]);

  async function confirm() {
    if (!selected || !discovery || savingRequest.current) return;
    const controller = new AbortController();
    savingRequest.current = controller;
    setSaving(true);
    setSaveFailed(false);
    try {
      const result = await linkMetaAsset(discovery.attemptId, selected, controller.signal);
      if (!controller.signal.aborted) {
        task.consume();
        onLinked(result);
      }
    } catch {
      if (!controller.signal.aborted) setSaveFailed(true);
    } finally {
      if (savingRequest.current === controller) savingRequest.current = null;
      if (!controller.signal.aborted) setSaving(false);
    }
  }

  const stop = () => { savingRequest.current?.abort(); task.discard(); return false; };
  const manual = () => { useManual.current = true; sheetClose.current?.(); };
  const retry = () => {
    setPhase("discovering");
    setDiscovery(undefined);
    setSelected(undefined);
    setSaveFailed(false);
    onRetry();
  };
  const canChoose = phase === "choose";
  const waiting = phase === "discovering";
  return <Sheet title="ربط فيسبوك" busy={saving} closeRef={sheetClose} holdClose={stop} onClose={() => {
    stop();
    if (useManual.current) onManual(); else onClose();
  }} footer={<>
    {canChoose && <AdButton title={saveFailed ? "أعيدي محاولة الربط" : "اربطي الصفحة"} testID="ads-meta-confirm"
      mark="identity" disabled={!selected} loading={saving} onPress={() => void confirm()} />}
    {!canChoose && !waiting && <AdButton title="أعيدي المحاولة" testID="ads-meta-retry" mark="identity" onPress={retry} />}
    {waiting ? <AdButton title="إلغاء" testID="ads-meta-close" variant="secondary" mark="cancel" onPress={() => { stop(); sheetClose.current?.(); }} />
      : <AdButton title="إضافة بالرابط" testID="ads-meta-manual" variant="secondary" mark="identity" disabled={saving} onPress={manual} />}
  </>}>
    {waiting && <View testID="ads-meta-loading" style={styles.group}>
      <AdWait label="عم نجيب صفحاتكِ من فيسبوك…" />
      <Txt kind="small" tone="soft">كمّلي الموافقة في نافذة Meta الرسمية، وبترجعي لهون لتختاري صفحتكِ.</Txt>
    </View>}
    {phase === "cancelled" && <View testID="ads-meta-cancelled"><AdOutcome meaning="info" label="ألغيتِ موافقة Meta"
      detail="بتقدري تعيدي المحاولة أو تضيفي رابط الصفحة." /></View>}
    {phase === "failed" && <View testID="ads-meta-error"><AdOutcome meaning="problem" label="تعذّر تحميل صفحاتكِ"
      detail="تحققي من الاتصال ثم أعيدي المحاولة، أو أضيفي رابط الصفحة." /></View>}
    {phase === "empty" && <Card>
      <View testID="ads-meta-empty" style={styles.group}>
        <Link2 size={26} color={color.brand} aria-hidden />
        <Txt kind="heading" accessibilityRole="header">ما ظهرت صفحات متاحة</Txt>
        <Txt tone="soft">تأكدي أنكِ دخلتِ بالحساب الذي يدير الصفحة واخترتِ إتاحتها في Meta.</Txt>
      </View>
    </Card>}
    {canChoose && <View style={styles.group} testID="ads-meta-picker">
      <Txt kind="small" tone="soft">اختاري الصفحة التي سيظهر الإعلان باسمها. بتتأكّد NatureCare من صلاحية الإعلان بعد الربط.</Txt>
      <View accessibilityRole="radiogroup" accessibilityLabel="اختاري صفحتكِ" style={styles.group}>
        {discovery?.assets.map((asset) => <MetaPageChoice key={asset.key} asset={asset}
          selected={asset.key === selected} disabled={saving} onSelect={() => setSelected(asset.key)} />)}
      </View>
      {saving && <AdWait label="جارٍ التحقق من صلاحية الإعلان…" />}
      {saveFailed && <>
        <AdOutcome meaning="problem" label="تعذّر ربط الصفحة" detail="اختياركِ محفوظ. أعيدي محاولة الربط أو ابدئي من جديد." />
        <AdButton title="ابدئي الربط من جديد" testID="ads-meta-retry-connect" mark="identity" variant="ghost" onPress={retry} />
      </>}
    </View>}
  </Sheet>;
}

function MetaPageChoice({ asset, selected, disabled, onSelect }: {
  asset: MetaAsset; selected: boolean; disabled: boolean; onSelect: () => void;
}) {
  const color = usePalette();
  const s = useStyles();
  const tick = useFeedback();
  const [photoFailed, setPhotoFailed] = useState(false);
  const Icon = asset.platform === "instagram" ? Camera : Store;
  return <Pressable accessibilityRole="radio" accessibilityLabel={`${asset.name}، ${platformName[asset.platform]}`}
    accessibilityState={{ checked: selected, disabled }} disabled={disabled} testID={`ads-meta-page-${asset.key}`}
    onPress={() => { tick(); onSelect(); }}>
    {({ pressed }) => <Card style={[styles.choice, selected && s.selected, pressed && s.pressed]}>
      <View style={s.avatar} aria-hidden>
        {asset.pictureUrl?.startsWith("https://") && !photoFailed
          ? <Image source={{ uri: asset.pictureUrl }} style={styles.photo} onError={() => setPhotoFailed(true)} />
          : <Icon size={20} color={color.brand} />}
      </View>
      <View style={styles.flex}>
        <Txt kind="heading">{asset.name}</Txt>
        <Txt kind="small" tone="soft">{platformName[asset.platform]}</Txt>
      </View>
      {selected ? <CircleCheck size={19} color={color.brand} aria-hidden /> : <Circle size={19} color={color.inkSoft} aria-hidden />}
    </Card>}
  </Pressable>;
}

const styles = StyleSheet.create({
  group: { gap: space.md },
  choice: { ...rtlRow, minHeight: touch, gap: space.md, paddingVertical: space.md },
  flex: { flex: 1, minWidth: 0 },
  photo: { width: "100%", height: "100%" },
});

const useStyles = themedStyles((color, corners) => ({
  selected: { borderColor: color.brand, backgroundColor: color.brandSoft },
  pressed: { opacity: 0.8 },
  avatar: { width: 44, height: 44, borderRadius: corners.pill, backgroundColor: color.surfaceAlt, overflow: "hidden" as const,
    alignItems: "center" as const, justifyContent: "center" as const },
}));
