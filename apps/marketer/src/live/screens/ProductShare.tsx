import React, { useEffect, useRef, useState } from "react";
import { Linking, Platform, StyleSheet, View } from "react-native";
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
import { ProfitInput } from "../storefront/ProfitInput";
import { Sheet } from "../storefront/controls";
import { cardSaveDenied, cardSaveRoute } from "../storefront/cardSave";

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
  const [settingsHint, setSettingsHint] = useState(false);
  const [retry, setRetry] = useState(0);
  const shot = useRef<React.ComponentRef<typeof View>>(null);
  const running = useRef(false);
  const cover = coverOf(product);
  const preview = purchasePreview(product, 1, value);
  useEffect(() => {
    let active = true;
    void marketerAccount().then((profile) => { if (active) { setAccount(profile); setError(""); } })
      .catch(() => { if (active) setError("تعذّر تحميل اسمك ورقم التواصل. أعيدي المحاولة."); });
    return () => { active = false; };
  }, [retry]);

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
      const filename = "NatureCare-product.png";
      uri = await captureRef(shot.current, { format: "png", result: Platform.OS === "web" ? "data-uri" : "tmpfile" });
      if (Platform.OS === "web") {
        const blob = await fetch(uri).then((response) => response.blob());
        const file = new globalThis.File([blob], filename, { type: "image/png" });
        if (share && navigator.canShare?.({ files: [file] })) {
          await navigator.share({ files: [file], title: product.name });
        } else {
          const url = URL.createObjectURL(file);
          const link = document.createElement("a");
          link.href = url;
          link.download = filename;
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          setStatus("حُفظت بطاقة المنتج للتنزيل.");
        }
      } else if (share && await Sharing.isAvailableAsync()) {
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
      if (uri && Platform.OS !== "web" && !handedToShareSheet) releaseCapture(uri);
      running.current = false;
      setBusy(false);
    }
  }

  return (
    <Sheet title="بطاقة مشاركة المنتج" busy={busy} onClose={close}>
      <View collapsable={false} ref={shot} style={styles.canvas}>
          <LinearGradient colors={["#123c33", "#1e5445"]} style={styles.hero}>
            <Txt kind="heading" style={styles.brand}>NatureCare</Txt>
          </LinearGradient>
          {cover && <Image key={imageAttempt} source={cover} contentFit="contain" style={styles.photo}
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
      <ProfitInput product={product} value={value} onChange={setValue} amount={preview.line?.profit}
        remembered={remembered} problem={preview.problem} hideAmounts={false} />
      <Row label="سعر البيع للقطعة" value={preview.unit == null ? "—" : formatMoney(preview.unit)} strong />
      {!!status && <Banner tone="success" message={status} />}
      {imageFailed && <Banner tone="warning" message="تعذّر تحميل صورة المنتج." action={{
        title: "إعادة تحميل الصورة", onPress: () => { setImageFailed(false); setImageAttempt((value) => value + 1); },
      }} />}
      {!!error && <Banner tone="warning" message={error} action={!account ? {
        title: "إعادة المحاولة", onPress: () => { setError(""); setRetry((value) => value + 1); },
      } : settingsHint ? {
        title: "فتح الإعدادات", onPress: () => { void Linking.openSettings().catch(() => {}); },
      } : undefined} />}
      <Button title="مشاركة البطاقة" disabled={!account?.phone || !preview.line || !imageReady} loading={busy} onPress={() => void exportCard(true)} />
      <Button title="حفظ الصورة" variant="ghost" disabled={busy || !account?.phone || !preview.line || !imageReady} onPress={() => void exportCard(false)} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  canvas: { borderRadius: radius.lg, overflow: "hidden", backgroundColor: "#faf4e5" },
  hero: { padding: space.md },
  brand: { color: "#fff1cf", writingDirection: "ltr", textAlign: "center" },
  photo: { height: 200, width: "100%", backgroundColor: "#fffdfa" },
  copy: { padding: space.lg, gap: space.xs },
  contact: { borderTopWidth: 1, borderColor: "#d7dfd4", paddingTop: space.md, gap: space.xs },
  contactNumber: { color: "#20372d", writingDirection: "ltr", textAlign: "center" },
  name: { color: "#20372d", textAlign: "center" },
  cost: { color: color.brandDeep, textAlign: "center" },
});
