// «مشاركة المعرض» (owner's decision Q21, 15 December 2026: a QR on the share card): one picture of her showcase to send
// on WhatsApp or post as a status. Her cover (photo or colour), her photo and name, her line, a QR of her link, her code
// and the link itself, so a customer gets in by camera, by tap or by typing. She can also send the link as text.
//
// The picture is made as ProductShare makes its own (share/preparedImage): on the phone it is captured from the tap; on
// the web it is captured once everything on it has loaded, so the browser's share sheet opens straight from the tap.
// A photo the browser refuses to draw into a capture (storage without CORS) is left out of the picture rather than
// breaking it: the colour band and the initial stand in.
//
// Motion: the card arrives with the sheet (no motion of its own, so the capture never catches it mid-way); the QR fades
// in over 180ms once encoded (none under reduced motion).
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Image, Linking, Platform, StyleSheet, View } from "react-native";
import Animated, { FadeIn, ReduceMotion } from "react-native-reanimated";
import * as Sharing from "expo-sharing";
import { Directory, File, Paths } from "expo-file-system";
import { Asset, requestPermissionsAsync } from "expo-media-library";
import { captureRef, releaseCapture } from "react-native-view-shot";
import { Link2 } from "lucide-react-native";
import { QrCode } from "@naturecare/ui/src/QrCode";
import { GradientFill } from "@naturecare/ui";
import { SHOWCASE_COVERS, showcaseShareText, type ShowcaseIdentity, type ShowcaseStore } from "@naturecare/ui/src/showcase";
import { Banner, Button, Txt } from "../../design/kit";
import { isolateLtr } from "../../design/format";
import { radius, space } from "../../design/tokens";
import { useTextScale } from "../../design/Theme";
import { Sheet } from "../storefront/controls";
import { cardSaveDenied, cardSaveRoute } from "../storefront/cardSave";
import { corsReadable } from "../media/webImage";
import { captureFile, useCardPreparation, usePendingShare } from "../share/preparedImage";
import { activationActive, saveMode, shareFilesNow, textShareNotice } from "../share/webShare";
import { shareText } from "../share/shareText";
import { downloadFile, ImageSaveSheet } from "../share/ImageSaveSheet";
import { qrMatrix } from "../share/qr";
import { useShowcasePhoto } from "./ShowcasePhotos";

const web = Platform.OS === "web";
const FILENAME = "NatureCare-showcase.png";
const CARD_WIDTH = 340;

/** Web: whether a picture can be drawn into the capture ("checking" until known; always "ok" with none). */
function useDrawable(url: string | undefined, path: string | null | undefined): "checking" | "ok" | "blocked" {
  const [checked, setChecked] = useState<{ url: string; answer: "ok" | "blocked" }>();
  useEffect(() => {
    let live = true;
    if (web && url) void corsReadable(url).then((answer) => { if (live) setChecked({ url, answer }); });
    return () => { live = false; };
  }, [url]);
  if (!path) return "ok";
  if (!url) return "checking";
  if (!web) return "ok";
  return checked?.url === url ? checked.answer : "checking";
}

export function ShowcaseShare({ store, identity, close, notify }: {
  /** The published store: its code, link and the identity customers see. */
  store: ShowcaseStore;
  /** Published identity (her photos as customers see them). */
  identity: ShowcaseIdentity;
  close: () => void;
  notify: (title: string, ok: boolean) => void;
}) {
  const shot = useRef<React.ComponentRef<typeof View>>(null);
  // Side by side while both labels fit on one line; stacked at full width when they no longer do (a small phone, larger text).
  const actionBasis = Math.round(150 * useTextScale());
  const matrix = useMemo(() => qrMatrix(store.link), [store.link]);
  const coverUrl = useShowcasePhoto(identity.cover_photo);
  const photoUrl = useShowcasePhoto(identity.photo);
  const coverDrawable = useDrawable(coverUrl, identity.cover_photo);
  const photoDrawable = useDrawable(photoUrl, identity.photo);
  const [loaded, setLoaded] = useState<Record<string, boolean>>({});
  const showCover = !!coverUrl && coverDrawable === "ok";
  const showPhoto = !!photoUrl && photoDrawable === "ok";
  const imagesReady = (!showCover || loaded.cover) && (!showPhoto || loaded.photo);
  const settled = coverDrawable !== "checking" && photoDrawable !== "checking" && imagesReady;
  const palette = SHOWCASE_COVERS[identity.cover] ?? SHOWCASE_COVERS.leaf;
  const ink = showCover ? "#fffaf0" : palette.ink;

  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [settingsHint, setSettingsHint] = useState(false);
  const [save, setSave] = useState<{ file: globalThis.File; reason?: string } | null>(null);
  const [againFor, setAgainFor] = useState("");
  const running = useRef(false);
  const share = usePendingShare();
  const key = `${store.link}|${identity.display_name}|${identity.bio}|${identity.cover}|${showCover}|${showPhoto}`;
  const card = useCardPreparation({ key, settled, render: () => {
    if (!shot.current) return Promise.reject(Error("card not ready"));
    return captureFile(shot.current, FILENAME);
  } });
  const preparing = web && settled && !card.file && !card.failed && card.waiting;
  const again = againFor === key;

  function shareOnWeb(file: globalThis.File) {
    const shared = key;
    setAgainFor(""); setStatus(""); setError("");
    const started = share.run(() => shareFilesNow(navigator, [file], { title: identity.display_name, text: store.link }));
    void started?.then((result) => {
      if (result === "blocked") setAgainFor(shared);
      else if (result === "unsupported") setSave({ file, reason: "هذا المتصفح لا يرسل الصور إلى التطبيقات مباشرة، فاحفظي البطاقة وأرسليها بنفسك." });
      else if (result === "failed") setSave({ file, reason: "تعذّر فتح المشاركة، فاحفظي البطاقة وأرسليها بنفسك." });
    });
  }
  async function exportCard(toShare: boolean) {
    if (!shot.current || !settled || running.current) return;
    running.current = true;
    setBusy(true); setError(""); setStatus(""); setSettingsHint(false);
    let uri: string | undefined;
    let handed = false;
    try {
      uri = await captureRef(shot.current, { format: "png", result: "tmpfile" });
      if (toShare && await Sharing.isAvailableAsync()) {
        handed = true;
        await Sharing.shareAsync(uri, { mimeType: "image/png", dialogTitle: "مشاركة بطاقة المعرض" });
      } else if (cardSaveRoute(Platform.OS, Platform.Version) === "gallery") {
        const permission = await requestPermissionsAsync(true);
        if (!permission.granted) {
          const denied = cardSaveDenied(permission.canAskAgain);
          setSettingsHint(denied.settings);
          setError(denied.message);
        } else {
          const named = new File(Paths.cache, `NatureCare-${Date.now()}.png`);
          try { new File(uri).copy(named); await Asset.create(named.uri); } finally { if (named.exists) named.delete(); }
          setStatus("حُفظت بطاقة المعرض في صوركِ.");
        }
      } else {
        const folder = await Directory.pickDirectoryAsync();
        if (folder) { new File(uri).copy(new File(folder, `NatureCare-${Date.now()}.png`)); setStatus("حُفظت بطاقة المعرض في المجلد المختار."); }
      }
    } catch (problem) {
      if ((problem as Error).name !== "AbortError" && !/cancel/i.test((problem as Error).message)) setError("تعذّر تجهيز الصورة. أعيدي المحاولة.");
    } finally {
      if (uri && !handed) releaseCapture(uri);
      running.current = false;
      setBusy(false);
    }
  }
  const onShare = () => {
    if (!web) { void exportCard(true); return; }
    if (share.pending) return;
    if (card.file) shareOnWeb(card.file);
    else if (settled) void card.ensure().then((file) => { if (!file) return; if (activationActive(navigator)) shareOnWeb(file); else setAgainFor(key); });
  };
  const onSave = () => {
    if (!web) { void exportCard(false); return; }
    const saveFile = (file: globalThis.File) => {
      if (saveMode(navigator) === "download") { downloadFile(file); setStatus("حُفظت بطاقة المعرض للتنزيل."); } else setSave({ file });
    };
    if (card.file) saveFile(card.file);
    else if (settled) void card.ensure().then((file) => { if (file) saveFile(file); });
  };
  const shareLink = async () => {
    const result = await shareText(showcaseShareText({ ...store, display_name: identity.display_name }), "معرضي في NatureCare");
    const notice = textShareNotice(result);
    if (notice) notify(notice, result === "copied" || result === "shared");
  };

  const footer = (
    <View style={{ gap: space.sm }}>
      {web && again && <Txt kind="small" tone="soft" accessibilityLiveRegion="polite">البطاقة جاهزة. اضغطي الزر مرة أخرى لتفتح قائمة المشاركة.</Txt>}
      <Button title={web && share.pending ? "المشاركة مفتوحة" : web && again ? "اضغطي للمشاركة" : "مشاركة البطاقة"} disabled={!settled}
        loading={busy || preparing || share.pending} accent={web && again && !share.pending} onPress={onShare} testID="showcase-share-send"
        hint={!settled ? "نجهّز صور البطاقة" : undefined} />
      <View style={[styles.row, styles.actions]}>
        <View style={[styles.action, { flexBasis: actionBasis }]}><Button title="حفظ الصورة" variant="secondary" disabled={!settled || busy} onPress={onSave} testID="showcase-share-save" /></View>
        <View style={[styles.action, { flexBasis: actionBasis }]}><Button title="إرسال الرابط" variant="ghost" icon={Link2} onPress={() => void shareLink()} testID="showcase-share-link" /></View>
      </View>
    </View>
  );

  const initial = identity.display_name.trim().charAt(0) || "N";
  return (
    <Sheet title="بطاقة المعرض" busy={busy} onClose={close} footer={footer}>
      <View style={styles.stage}>
        <View collapsable={false} ref={shot} style={styles.card} testID="showcase-share-card">
          <View style={styles.cover}>
            <GradientFill colors={[palette.from, palette.to]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} />
            {showCover && <>
              <Image source={{ uri: coverUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityIgnoresInvertColors
                onLoad={() => setLoaded((l) => ({ ...l, cover: true }))} onError={() => setLoaded((l) => ({ ...l, cover: true }))} />
              <View style={StyleSheet.absoluteFill}>
                <GradientFill colors={["rgba(8,24,16,0.25)", "rgba(8,24,16,0.8)"]} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} />
              </View>
            </>}
            <View style={[styles.row, styles.who]}>
              <View style={[styles.avatar, { borderColor: showCover ? "#f7ecd3" : palette.accent, backgroundColor: palette.to }]}>
                {showPhoto ? <Image source={{ uri: photoUrl }} style={styles.fill} resizeMode="cover" accessibilityIgnoresInvertColors
                  onLoad={() => setLoaded((l) => ({ ...l, photo: true }))} onError={() => setLoaded((l) => ({ ...l, photo: true }))} />
                  : <Txt kind="heading" style={{ color: palette.ink, textAlign: "center" }}>{initial}</Txt>}
              </View>
              <View style={styles.flex}>
                <Txt kind="title" numberOfLines={2} style={{ color: ink }}>{identity.display_name}</Txt>
                {!!identity.bio && <Txt kind="small" numberOfLines={2} style={{ color: ink, opacity: 0.92 }}>{identity.bio}</Txt>}
              </View>
            </View>
          </View>
          <View style={styles.body}>
            <Animated.View entering={FadeIn.duration(180).reduceMotion(ReduceMotion.System)} style={styles.qrFrame}>
              <QrCode matrix={matrix} size={176} label={`رمز QR يفتح معرض ${identity.display_name}`} testID="showcase-share-qr" />
            </Animated.View>
            <Txt kind="small" style={styles.dark}>بكاميرا الهاتف يفتح المعرض مباشرة</Txt>
            <View style={styles.codeBox}>
              <Txt kind="caption" style={styles.soft}>أو بالرمز</Txt>
              <Txt kind="heading" numeric selectable style={styles.code}>{store.code}</Txt>
            </View>
            <Txt kind="caption" selectable style={[styles.soft, { writingDirection: "ltr" }]}>{isolateLtr(store.link.replace(/^https:\/\//, ""))}</Txt>
          </View>
          <View style={styles.brand}><Txt kind="caption" style={styles.brandText}>NatureCare</Txt></View>
        </View>
      </View>
      {coverDrawable === "blocked" || photoDrawable === "blocked"
        ? <Txt kind="small" tone="soft">تعذّر وضع صوركِ في الصورة على هذا المتصفح، فتظهر البطاقة بلون الغلاف.</Txt> : null}
      {!!status && <Banner tone="success" message={status} />}
      {!!error && <Banner tone="warning" message={error} action={settingsHint ? { title: "فتح الإعدادات", onPress: () => { void Linking.openSettings().catch(() => {}); } } : undefined} />}
      {card.failed && <Banner tone="warning" message="تعذّر تجهيز صورة البطاقة. أعيدي المحاولة." action={{ title: "إعادة المحاولة", onPress: () => { void card.ensure(); } }} />}
      {save && <ImageSaveSheet file={save.file} label={`بطاقة معرض ${identity.display_name}`} reason={save.reason} onClose={() => setSave(null)} />}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  actions: { gap: space.sm, flexWrap: "wrap", alignItems: "stretch" },
  action: { flexGrow: 1, minWidth: 0 },
  row: { flexDirection: "row-reverse", alignItems: "center" },
  stage: { alignItems: "center" },
  // Fixed colours: the picture looks the same whatever theme she uses.
  card: { width: CARD_WIDTH, maxWidth: "100%", borderRadius: radius.lg, overflow: "hidden", backgroundColor: "#faf4e5" },
  cover: { minHeight: 150, justifyContent: "flex-end", padding: space.lg },
  who: { gap: space.md },
  avatar: { width: 64, height: 64, borderRadius: 32, borderWidth: 2, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  fill: { width: "100%", height: "100%" },
  body: { alignItems: "center", gap: space.sm, padding: space.lg },
  qrFrame: { padding: 6, borderRadius: radius.md, backgroundColor: "#ffffff", borderWidth: 1, borderColor: "#e6dcc3" },
  dark: { color: "#20372d", textAlign: "center" },
  soft: { color: "#4e6158", textAlign: "center" },
  codeBox: { alignItems: "center", paddingHorizontal: space.lg, paddingVertical: space.xs, borderRadius: radius.md, backgroundColor: "#f1e7cc" },
  code: { color: "#08341d", letterSpacing: 3, writingDirection: "ltr", textAlign: "center" },
  brand: { backgroundColor: "#123c33", paddingVertical: space.sm },
  brandText: { color: "#fff1cf", textAlign: "center", writingDirection: "ltr" },
});
