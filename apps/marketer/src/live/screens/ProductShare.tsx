import React, { useEffect, useRef, useState } from "react";
import { Image as RNImage, Platform, StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import * as Sharing from "expo-sharing";
import { Directory, File } from "expo-file-system";
import { captureRef, releaseCapture } from "react-native-view-shot";
import { Banner, Button, Row, Txt } from "../../design/kit";
import { formatMoney, formatPhone, isolateLtr } from "../../design/format";
import { color, radius, space } from "../../design/tokens";
import { marketerAccount, type Account } from "../account";
import { coverOf } from "../parts";
import { type Product } from "../model";
import { purchasePreview } from "../storefront/pricing";
import { ProfitInput } from "../storefront/ProfitInput";
import { Sheet } from "../storefront/controls";
import { corsReadable } from "../media/webImage";
import { captureFile, usePreparedImage } from "../share/preparedImage";
import { activationActive, saveMode, shareFilesNow } from "../share/webShare";
import { downloadFile, ImageSaveSheet } from "../share/ImageSaveSheet";

const web = Platform.OS === "web";
const mark = require("../../../assets/marketer-mark.png");
const FILENAME = "NatureCare-product.png";
/** The card is captured once its content has been still this long (the profit field is typed into). */
const SETTLE_MS = 450;

// On the phone: «مشاركة البطاقة» captures the card and opens the system share sheet; «حفظ الصورة» saves it in a folder.
// On the web: the card is captured as soon as it is settled (the photo loaded, her name and number, the price) and again
// after each change, so «مشاركة البطاقة» opens the browser's share sheet straight from the tap (iOS Safari allows it only
// within the tap). While it is being prepared the button waits; a share the browser no longer allows turns the button into
// «اضغطي للمشاركة»; where pictures cannot be shared, the card opens to be saved (ImageSaveSheet). A product photo from a
// host that refuses CORS cannot be drawn into the capture: the card shows the NatureCare mark in its place, and says so.
export function ProductShare({ product, profit, remembered, close }: {
  product: Product; profit: string; remembered?: number; close: () => void;
}) {
  const [value, setValue] = useState(profit);
  const [account, setAccount] = useState<Account>();
  const [imageAttempt, setImageAttempt] = useState(0);
  const [imageFailed, setImageFailed] = useState(false);
  const [imageReady, setImageReady] = useState(!coverOf(product));
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const shot = useRef<React.ComponentRef<typeof View>>(null);
  const running = useRef(false);
  const cover = coverOf(product);
  const preview = purchasePreview(product, 1, value);
  // Web: whether the photo can be drawn into the capture ("checking" until known; always true without a photo).
  const [cors, setCors] = useState<"checking" | "ok" | "blocked">(web && cover ? "checking" : "ok");
  const prepared = usePreparedImage();
  // The capture the browser refused to share after the tap (NotAllowedError): «اضغطي للمشاركة» until the card changes.
  const [againFor, setAgainFor] = useState("");
  const [rendered, setRendered] = useState(0);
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
    void corsReadable(cover).then((ok) => {
      if (!active) return;
      setCors(ok ? "ok" : "blocked");
      // The NatureCare mark stands in: nothing to wait for.
      if (!ok) { setImageReady(true); setImageFailed(false); }
    });
    return () => { active = false; };
  }, [cover]);

  const settled = !!preview.line && !!account?.phone && imageReady && cors !== "checking";
  const key = `${value}|${account?.name ?? ""}|${account?.phone ?? ""}|${imageAttempt}|${cors}|${rendered}`;
  const webFile = web ? prepared.fileFor(key) : null;
  const preparing = web && settled && !webFile && !(prepared.phase === "failed" && prepared.key === key);
  const prepareFailed = web && settled && prepared.phase === "failed" && prepared.key === key;
  const again = againFor === key;
  useEffect(() => {
    if (!web || !settled) return;
    const t = setTimeout(() => { if (shot.current) void prepared.prepare(key, () => captureFile(shot.current!, FILENAME)); }, SETTLE_MS);
    return () => clearTimeout(t);
  }, [key, settled]); // eslint-disable-line react-hooks/exhaustive-deps

  function shareOnWeb(file: globalThis.File) {
    const shared = key;
    setAgainFor("");
    setStatus("");
    setError("");
    // Called inside the tap: navigator.share runs before anything is awaited.
    void shareFilesNow(navigator, [file], { title: product.name }).then((result) => {
      if (result === "blocked") setAgainFor(shared);
      else if (result === "unsupported") setSave({ file, reason: "هذا المتصفح لا يرسل الصور إلى التطبيقات مباشرة، فاحفظي البطاقة وأرسليها بنفسك." });
      else if (result === "failed") setSave({ file, reason: "تعذّر فتح المشاركة، فاحفظي البطاقة وأرسليها بنفسك." });
    });
  }
  /** A failed capture tried again from the tap: shared at once if the browser still counts the tap, else «اضغطي للمشاركة». */
  async function prepareFromTap() {
    if (!shot.current) return;
    const file = await prepared.prepare(key, () => captureFile(shot.current!, FILENAME));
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
    setStatus("");
    let uri: string | undefined;
    let handedToShareSheet = false;
    try {
      uri = await captureRef(shot.current, { format: "png", result: "tmpfile" });
      if (share && await Sharing.isAvailableAsync()) {
        handedToShareSheet = true;
        await Sharing.shareAsync(uri, { mimeType: "image/png", dialogTitle: "مشاركة بطاقة البيع" });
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

  const ready = !!account?.phone && !!preview.line && imageReady;
  const onShare = () => {
    if (!web) { void exportCard(true); return; }
    if (webFile) shareOnWeb(webFile);
    else if (prepareFailed) void prepareFromTap();
  };
  const shareTitle = web && again ? "اضغطي للمشاركة" : "مشاركة البطاقة";
  // The actions stay at the sheet's foot, in reach with the keyboard open and on a 320 px screen.
  const footer = (
    <View style={styles.footer}>
      {web && again && <Txt kind="small" tone="soft" accessibilityLiveRegion="polite" testID="product-share-again">
        البطاقة جاهزة. اضغطي الزر مرة أخرى لتفتح قائمة المشاركة.</Txt>}
      <Button title={shareTitle} disabled={!ready} loading={busy || preparing} accent={web && again}
        hint={preparing ? "نجهّز صورة البطاقة للمشاركة" : undefined} onPress={onShare} testID="product-share-send" />
      <Button title="حفظ الصورة" variant="ghost" disabled={busy || !ready || (web && !webFile)}
        onPress={() => { if (!web) void exportCard(false); else if (webFile) saveOnWeb(webFile); }} />
    </View>
  );
  return (
    <Sheet title="بطاقة مشاركة المنتج" busy={busy} onClose={close} footer={footer}>
      <View collapsable={false} ref={shot} style={styles.canvas} testID="product-share-card">
          <LinearGradient colors={["#123c33", "#1e5445"]} style={styles.hero}>
            <Txt kind="heading" style={styles.brand}>NatureCare</Txt>
          </LinearGradient>
          {cover && cors === "blocked" && (
            // The photo's host refuses CORS: the mark takes its place in the card she sees and in the one she sends.
            <View style={[styles.photo, styles.stand]} accessibilityLabel={product.name} testID="product-share-stand-in">
              <RNImage source={mark} style={styles.mark} accessibilityIgnoresInvertColors />
            </View>
          )}
          {cover && cors !== "blocked" && <Image key={imageAttempt} source={cover} contentFit="contain" style={styles.photo}
            accessibilityLabel={product.name} onLoad={() => { setImageReady(true); setImageFailed(false); }} onError={() => {
              setImageReady(false); setImageFailed(true);
            }} />}
          <View style={styles.copy}>
            <Txt kind="title" style={styles.name}>{product.name}</Txt>
            <Txt kind="display" style={styles.cost}>{preview.unit == null ? "—" : formatMoney(preview.unit)}</Txt>
            <View style={styles.contact}>
              <Txt kind="caption" style={styles.name}>للطلب والاستفسار</Txt>
              {account?.name && <Txt kind="small" style={styles.name}>{account.name}</Txt>}
              {account?.phone && <Txt kind="heading" style={styles.contactNumber}>{isolateLtr(formatPhone(account.phone))}</Txt>}
            </View>
          </View>
      </View>
      {cors === "blocked" && <Txt kind="small" tone="soft" testID="product-share-cors">
        صورة هذا المنتج محفوظة على موقع لا يسمح بنسخها، فتظهر البطاقة بشعار NatureCare مكانها.</Txt>}
      <ProfitInput product={product} value={value} onChange={setValue} amount={preview.line?.profit}
        remembered={remembered} problem={preview.problem} hideAmounts={false} />
      <Row label="سعر البيع للقطعة" value={preview.unit == null ? "—" : formatMoney(preview.unit)} strong />
      {!!status && <Banner tone="success" message={status} />}
      {imageFailed && <Banner tone="warning" message="تعذّر تحميل صورة المنتج." action={{
        title: "إعادة تحميل الصورة", onPress: () => { setImageFailed(false); setImageAttempt((value) => value + 1); },
      }} />}
      {!!error && <Banner tone="warning" message={error} action={!account ? {
        title: "إعادة المحاولة", onPress: () => { setError(""); setRetry((value) => value + 1); },
      } : undefined} />}
      {prepareFailed && <Banner tone="warning" message="تعذّر تجهيز صورة البطاقة. أعيدي المحاولة." action={{
        title: "إعادة المحاولة", onPress: () => setRendered((n) => n + 1),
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
});
