import React, { useEffect, useRef, useState } from "react";
import { Image as RNImage, Linking, Platform, StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import * as Sharing from "expo-sharing";
import { Directory, File, Paths } from "expo-file-system";
import { Asset, requestPermissionsAsync } from "expo-media-library";
import { captureRef, releaseCapture } from "react-native-view-shot";
import { Banner, Button, Row, Txt } from "../../design/kit";
import { formatMoney, formatPhone, isolateLtr } from "../../design/format";
import { color, radius, space } from "../../design/tokens";
import { marketerAccount, type Account } from "../account";
import { coverOf } from "../parts";
import { type Product } from "../model";
import { purchasePreview } from "../storefront/pricing";
import { offerSentence } from "../studio/model";
import { ProfitInput } from "../storefront/ProfitInput";
import { Sheet } from "../storefront/controls";
import { cardSaveDenied, cardSaveRoute } from "../storefront/cardSave";
import { corsReadable } from "../media/webImage";
import { captureFile, useCardPreparation, usePendingShare } from "../share/preparedImage";
import { activationActive, saveMode, shareFilesNow } from "../share/webShare";
import { downloadFile, ImageSaveSheet } from "../share/ImageSaveSheet";

const web = Platform.OS === "web";
const mark = require("../../../assets/marketer-mark.png");
const FILENAME = "NatureCare-product.png";
/** The card is captured once its content has been still this long (the profit field is typed into). */
const SETTLE_MS = 450;

// On the phone: «مشاركة البطاقة» captures the card and opens the system share sheet; «حفظ الصورة» saves it in her photos
// (iOS and Android 11+, cardSaveRoute) or, on older Android, in a folder she picks.
// On the web: the card is captured as soon as it is settled (the photo loaded, her name and number, the price) and again
// after each change, so «مشاركة البطاقة» opens the browser's share sheet straight from the tap (iOS Safari allows it only
// within the tap). The capture never runs while she types her profit (it would hold up the field): it runs when the field
// loses focus, and a tap straight from the field captures then shares. While it is being prepared the button waits; while
// the share sheet is open it is busy («المشاركة مفتوحة») and further taps are ignored; a share the browser no longer allows
// turns the button into «اضغطي للمشاركة»; where pictures cannot be shared, the card opens to be saved (ImageSaveSheet).
// A product photo from a host that refuses CORS cannot be drawn into the capture: the card shows the NatureCare mark in
// its place, and says so. A slow photo host is not a refusal: she is told the photo is still loading, and may send the
// card with the mark instead.
export function ProductShare({ product, photo, profit, remembered, close, back }: {
  product: Product; photo?: string; profit?: string; remembered?: number; close: () => void; back: () => void;
}) {
  const [value, setValue] = useState(profit);
  const [account, setAccount] = useState<Account>();
  const [imageAttempt, setImageAttempt] = useState(0);
  const [imageFailed, setImageFailed] = useState(false);
  const cover = photo ?? coverOf(product);
  const [imageReady, setImageReady] = useState(!cover);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [settingsHint, setSettingsHint] = useState(false);
  const [retry, setRetry] = useState(0);
  const shot = useRef<React.ComponentRef<typeof View>>(null);
  const running = useRef(false);
  // An unpriced card is useful without exposing the internal cost. An
  // explicit zero is a valid selling decision and does include a price.
  const priced = value != null;
  const preview = purchasePreview(product, 1, value ?? "0");
  const offer = offerSentence(product);
  // Web: whether the photo can be drawn into the capture ("checking" until known, "slow" while it still is after a few
  // seconds, "skipped" when she chose to send the mark instead; always "ok" without a photo).
  const [cors, setCors] = useState<"checking" | "slow" | "ok" | "blocked" | "skipped">(web && cover ? "checking" : "ok");
  const share = usePendingShare();
  // The capture the browser refused to share after the tap (NotAllowedError): «اضغطي للمشاركة» until the card changes.
  const [againFor, setAgainFor] = useState("");
  const [save, setSave] = useState<{ file: globalThis.File; reason?: string } | null>(null);
  useEffect(() => {
    let active = true;
    void marketerAccount().then((profile) => { if (active) { setAccount(profile); setError(""); } })
      .catch(() => { if (active) setError("تعذّر تحميل اسمك ورقم التواصل. أعيدي المحاولة."); });
    return () => { active = false; };
  }, [retry]);
  useEffect(() => {
    if (!web || !cover) return;
    let active = true;
    void corsReadable(cover, () => { if (active) setCors((now) => now === "checking" ? "slow" : now); }).then((answer) => {
      if (!active) return;
      setCors((now) => now === "skipped" ? now : answer);
      // The NatureCare mark stands in: nothing to wait for.
      if (answer === "blocked") { setImageReady(true); setImageFailed(false); }
    });
    return () => { active = false; };
  }, [cover]);

  const standIn = !!cover && (cors === "blocked" || cors === "skipped");
  const corsPending = web && !!cover && (cors === "checking" || cors === "slow");
  const slow = web && !!cover && cors === "slow";
  const ready = !!account?.phone && !!preview.line && imageReady;
  const settled = ready && !corsPending;
  const key = `${priced}|${value}|${account?.name ?? ""}|${account?.phone ?? ""}|${imageAttempt}|${cors}`;
  const card = useCardPreparation({ key, settled, settleMs: SETTLE_MS, render: () => {
    if (!shot.current) return Promise.reject(Error("card not ready"));
    return captureFile(shot.current, FILENAME);
  } });
  const webFile = card.file;
  const prepareFailed = card.failed;
  // The button waits for the photo check and the capture (never for the field: a tap from it captures then shares).
  const preparing = web && ready && !webFile && !prepareFailed && (corsPending || card.waiting);
  const again = againFor === key;

  function shareOnWeb(file: globalThis.File) {
    const shared = key;
    setAgainFor("");
    setStatus("");
    setError("");
    // Called inside the tap: navigator.share runs before anything is awaited. A tap while the sheet is open is ignored.
    const started = share.run(() => shareFilesNow(navigator, [file], { title: product.name }));
    void started?.then((result) => {
      if (result === "blocked") setAgainFor(shared);
      else if (result === "unsupported") setSave({ file, reason: "هذا المتصفح لا يرسل الصور إلى التطبيقات مباشرة، فاحفظي البطاقة وأرسليها بنفسك." });
      else if (result === "failed") setSave({ file, reason: "تعذّر فتح المشاركة، فاحفظي البطاقة وأرسليها بنفسك." });
    });
  }
  /** The card captured from the tap (not prepared yet, or a failed capture tried again): shared at once if the browser
   *  still counts the tap, else «اضغطي للمشاركة». */
  async function prepareFromTap() {
    const file = await card.ensure();
    if (!file) return;
    if (activationActive(navigator)) shareOnWeb(file);
    else setAgainFor(key);
  }
  function saveOnWeb(file: globalThis.File) {
    setError("");
    if (saveMode(navigator) === "download") { downloadFile(file); setStatus("حُفظت بطاقة المنتج للتنزيل."); }
    else setSave({ file });
  }

  async function exportCard(share: boolean) {
    if (!shot.current || !preview.line || !account?.phone || !imageReady || running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    setSettingsHint(false);
    setStatus("");
    let uri: string | undefined;
    let handedToShareSheet = false;
    try {
      uri = await captureRef(shot.current, { format: "png", result: "tmpfile" });
      if (share && await Sharing.isAvailableAsync()) {
        handedToShareSheet = true;
        await Sharing.shareAsync(uri, { mimeType: "image/png", dialogTitle: "مشاركة بطاقة البيع" });
      } else if (cardSaveRoute(Platform.OS, Platform.Version) === "gallery") {
        const permission = await requestPermissionsAsync(true);
        if (!permission.granted) {
          const denied = cardSaveDenied(permission.canAskAgain);
          setSettingsHint(denied.settings);
          setError(denied.message);
        } else {
          // A named copy, so the photo shows as NatureCare in the gallery rather than the capture's temporary name.
          const named = new File(Paths.cache, `NatureCare-${Date.now()}.png`);
          try {
            new File(uri).copy(named);
            await Asset.create(named.uri);
          } finally {
            if (named.exists) named.delete();
          }
          setStatus("حُفظت بطاقة البيع في صورك.");
        }
      } else {
        const folder = await Directory.pickDirectoryAsync();
        if (folder) {
          const file = new File(folder, `NatureCare-${Date.now()}.png`);
          new File(uri).copy(file);
          setStatus("حُفظت بطاقة المنتج في المجلد المختار.");
        }
      }
    } catch (problem) {
      if ((problem as Error).name !== "AbortError" && !/cancel/i.test((problem as Error).message)) {
        setError("تعذّر تجهيز الصورة. تأكدي من تحميلها ثم أعيدي المحاولة.");
      }
    } finally {
      if (uri && !handedToShareSheet) releaseCapture(uri);
      running.current = false;
      setBusy(false);
    }
  }

  const onShare = () => {
    if (!web) { void exportCard(true); return; }
    if (share.pending) return;
    if (webFile) shareOnWeb(webFile);
    else if (settled) void prepareFromTap();
  };
  const onSave = () => {
    if (!web) { void exportCard(false); return; }
    if (webFile) saveOnWeb(webFile);
    else if (settled) void card.ensure().then((file) => { if (file) saveOnWeb(file); });
  };
  const shareTitle = web && share.pending ? "المشاركة مفتوحة" : web && again ? "اضغطي للمشاركة" : "مشاركة البطاقة";
  // The actions stay at the sheet's foot, in reach with the keyboard open and on a 320 px screen.
  const footer = (
    <View style={styles.footer}>
      {web && again && <Txt kind="small" tone="soft" accessibilityLiveRegion="polite" testID="product-share-again">
        البطاقة جاهزة. اضغطي الزر مرة أخرى لتفتح قائمة المشاركة.</Txt>}
      {slow && <Txt kind="small" tone="soft" accessibilityLiveRegion="polite" testID="product-share-slow">
        صورة المنتج تتحمّل ببطء، نجهّز البطاقة حين تكتمل.</Txt>}
      <Button title={shareTitle} disabled={!ready} loading={busy || preparing || share.pending} accent={web && again && !share.pending}
        hint={share.pending ? "قائمة المشاركة مفتوحة" : preparing ? "نجهّز صورة البطاقة للمشاركة" : undefined} onPress={onShare} testID="product-share-send" />
      {/* A slow photo: saving waits with the share, so its place offers the card with the mark instead (in reach at 320 px). */}
      {slow
        ? <Button title="المشاركة بشعار NatureCare" variant="ghost" onPress={() => { setCors("skipped"); setImageReady(true); setImageFailed(false); }}
            hint="ترسل البطاقة بشعار NatureCare مكان صورة المنتج" testID="product-share-skip" />
        : <Button title="حفظ الصورة" variant="ghost" disabled={busy || !ready || (web && (!settled || preparing || share.pending))}
            onPress={onSave} testID="product-share-save" />}
    </View>
  );
  return (
    <Sheet title="بطاقة مشاركة المنتج" collectionHeader={{ back }} busy={busy} onClose={close} footer={footer}>
      <View collapsable={false} ref={shot} style={styles.canvas} testID="product-share-card">
          <LinearGradient colors={["#123c33", "#1e5445"]} style={styles.hero}>
            <Txt kind="heading" style={styles.brand}>NatureCare</Txt>
          </LinearGradient>
          {standIn && (
            // The photo's host refuses CORS (or is slow and she chose the mark): the mark takes its place in the card she
            // sees and in the one she sends.
            <View style={[styles.photo, styles.stand]} accessibilityLabel={product.name} testID="product-share-stand-in">
              <RNImage source={mark} style={styles.mark} accessibilityIgnoresInvertColors />
            </View>
          )}
          {cover && !standIn && <Image key={imageAttempt} source={cover} contentFit="contain" style={styles.photo}
            accessibilityLabel={product.name} onLoad={() => { setImageReady(true); setImageFailed(false); }} onError={() => {
              setImageReady(false); setImageFailed(true);
            }} />}
          <View style={styles.copy}>
            <Txt kind="title" style={styles.name}>{product.name}</Txt>
            {priced && <Txt testID="product-share-price" kind="display" style={styles.cost}>{preview.unit == null ? "—" : formatMoney(preview.unit)}</Txt>}
            {!!offer && <View style={styles.offer} testID="product-share-offer"><Txt kind="small" style={styles.offerText}>{offer}</Txt></View>}
            {priced && <Txt kind="caption" style={styles.name}>سعر القطعة لا يشمل التوصيل</Txt>}
            <View style={styles.contact}>
              <Txt kind="caption" style={styles.name}>للطلب والاستفسار</Txt>
              {account?.name && <Txt kind="small" style={styles.name}>{account.name}</Txt>}
              {account?.phone && <Txt kind="heading" style={styles.contactNumber}>{isolateLtr(formatPhone(account.phone))}</Txt>}
            </View>
          </View>
      </View>
      {cors === "blocked" && <Txt kind="small" tone="soft" testID="product-share-cors">
        صورة هذا المنتج محفوظة على موقع لا يسمح بنسخها، فتظهر البطاقة بشعار NatureCare مكانها.</Txt>}
      {cors === "skipped" && <Txt kind="small" tone="soft" testID="product-share-skipped">
        تُرسل البطاقة بشعار NatureCare مكان صورة المنتج.</Txt>}
      {!priced && <Txt kind="small" tone="soft">البطاقة بلا سعر. لإظهار سعر الزبونة، أدخلي ربح القطعة.</Txt>}
      <ProfitInput product={product} value={value ?? ""} onChange={setValue} amount={priced ? preview.line?.profit : undefined}
        remembered={remembered} problem={preview.problem} hideAmounts={false} />
      <Row label="سعر البيع للقطعة" value={!priced || preview.unit == null ? "—" : formatMoney(preview.unit)} strong />
      {!!status && <Banner tone="success" message={status} />}
      {imageFailed && <Banner tone="warning" message="تعذّر تحميل صورة المنتج." action={{
        title: "إعادة تحميل الصورة", onPress: () => { setImageFailed(false); setImageAttempt((value) => value + 1); },
      }} />}
      {!!error && <Banner tone="warning" message={error} action={!account ? {
        title: "إعادة المحاولة", onPress: () => { setError(""); setRetry((value) => value + 1); },
      } : settingsHint ? {
        title: "فتح الإعدادات", onPress: () => { void Linking.openSettings().catch(() => {}); },
      } : undefined} />}
      {prepareFailed && <Banner tone="warning" message="تعذّر تجهيز صورة البطاقة. أعيدي المحاولة." action={{
        title: "إعادة المحاولة", onPress: () => { void card.ensure(); },
      }} />}
      {save && <ImageSaveSheet file={save.file} label={`بطاقة منتج ${product.name}`} reason={save.reason} onClose={() => setSave(null)} />}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  footer: { gap: space.sm },
  canvas: { borderRadius: radius.lg, overflow: "hidden", backgroundColor: "#faf4e5" },
  hero: { padding: space.md },
  brand: { color: "#fff1cf", writingDirection: "ltr", textAlign: "center" },
  photo: { height: 200, width: "100%", backgroundColor: "#fffdfa" },
  stand: { alignItems: "center", justifyContent: "center" },
  mark: { width: 88, height: 88, borderRadius: 20 },
  copy: { padding: space.lg, gap: space.xs },
  contact: { borderTopWidth: 1, borderColor: "#d7dfd4", paddingTop: space.md, gap: space.xs },
  contactNumber: { color: "#20372d", writingDirection: "ltr", textAlign: "center" },
  name: { color: "#20372d", textAlign: "center" },
  cost: { color: color.brandDeep, textAlign: "center" },
  // The offer in one sentence on the gold of the logo's bag: the card's one accent.
  offer: { alignSelf: "center", backgroundColor: color.goldSoft, borderColor: color.gold, borderWidth: 1, borderRadius: radius.pill,
    paddingHorizontal: space.md, paddingVertical: space.xs },
  offerText: { color: color.brandDeep, textAlign: "center", fontWeight: "700" },
});
