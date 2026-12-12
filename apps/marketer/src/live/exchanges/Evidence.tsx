import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, View } from "react-native";
import { Camera, ImagePlus, Trash2 } from "lucide-react-native";
import { Image } from "expo-image";
import * as Picker from "expo-image-picker";
import { Button, Banner, Txt } from "../../design/kit";
import { problem, proofUrl, uploadProof } from "./api";
import { Reveal, useExchangeStyles } from "./ExchangeParts";

export function Proof({ path }: { path: string }) {
  const s = useExchangeStyles();
  const [attempt, retry] = useState(0);
  const [uri, setUri] = useState<string>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    void proofUrl(path).then(url => { if (alive) setUri(url); }, () => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [path, attempt]);
  if (failed) return <Banner tone="warning" message="الصورة مرفوعة. تعذّرت المعاينة."
    action={{ title: "إعادة العرض", onPress: () => { setUri(undefined); setFailed(false); retry(v => v + 1); } }} />;
  return uri ? <Image source={{ uri }} cachePolicy="none" contentFit="contain" accessibilityLabel="صورة المنتج المرفقة" style={s.proof}
    onError={() => setFailed(true)} /> : <ActivityIndicator accessibilityLabel="تحميل المعاينة" />;
}

export function Evidence({ owner, request, photos, change, setBusy, required = true }: {
  owner: string; request: string; photos: string[]; change: (next: string[]) => void; setBusy: (busy: boolean) => void; required?: boolean;
}) {
  const styles = useExchangeStyles();
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState<Picker.ImagePickerAsset>();
  const lock = useRef(false);
  async function pick(from: "camera" | "gallery" | "retry") {
    if (lock.current || photos.length >= 5) return;
    lock.current = true;
    setError("");
    try {
      let asset = pending;
      if (from !== "retry") {
        if (from === "camera" && Platform.OS !== "web" && !(await Picker.requestCameraPermissionsAsync()).granted)
          throw Error("اسمحي بالتصوير من إعدادات الهاتف أو اختاري صورة من المعرض.");
        const launch = from === "camera" ? Picker.launchCameraAsync : Picker.launchImageLibraryAsync;
        const result = await launch({ mediaTypes: ["images"], quality: 0.82 });
        if (result.canceled) return;
        asset = result.assets[0];
      }
      if (!asset) return;
      setWorking(true);
      setBusy(true);
      setPending(asset);
      const path = await uploadProof(owner, request, asset);
      change([...photos, path]);
      setPending(undefined);
    } catch (e) {
      setError(problem(e));
    } finally {
      lock.current = false;
      setWorking(false);
      setBusy(false);
    }
  }
  return <Reveal style={styles.section}>
    <Txt style={styles.bold}>{required ? "صورة المنتج *" : "صور إضافية"} · {photos.length} من 5</Txt>
    <Txt kind="small" tone="soft">أظهري المنتج وموضع المشكلة بوضوح، دون بيانات الزبون. حتى 6 ميغابايت للصورة.</Txt>
    {photos.map((path, index) => <View key={path} style={styles.section}>
      <Proof path={path} />
      <Button title={"حذف الصورة " + (index + 1)} icon={Trash2} variant="ghost" disabled={working} onPress={() => change(photos.filter(p => p !== path))} />
    </View>)}
    {photos.length < 5 && <View style={styles.line}>
      <Button icon={Camera} variant="secondary" title="تصوير" style={styles.grow} disabled={working} onPress={() => void pick("camera")} />
      <Button icon={ImagePlus} variant="secondary" title="المعرض" style={styles.grow} disabled={working} onPress={() => void pick("gallery")} />
    </View>}
    {working && <Txt tone="brand" accessibilityLiveRegion="polite">جارٍ رفع الصورة…</Txt>}
    {!!error && <Banner tone="danger" message={error} action={pending ? { title: "إعادة الرفع", onPress: () => void pick("retry") } : undefined} />}
  </Reveal>;
}
