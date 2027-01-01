// Her own photo and cover photo for «معرض الزبائن» (phase 2 of its rebuild). The phone's picker crops (a square for her
// photo, 16:9 for the cover) and compresses; the browser's returns the original file, so the web build crops the middle
// and re-encodes it as a JPEG itself (media/webImage.ts). The file is uploaded as soon as she picks it, under a new name,
// and only its path goes in the draft: customers see it after she publishes.
//
// Motion: the new picture fades in over the old one in 180ms (none under reduced motion); while it uploads, the preview
// dims to 0.5 and the button says «يُرفع…».
import { photoScope } from "../referenceReads";
import React, { useEffect, useState, useSyncExternalStore } from "react";
import { Image, Platform, View } from "react-native";
import { Landing } from "@naturecare/ui";
import { Buffer } from "buffer";
import * as ImagePicker from "expo-image-picker";
import { Camera, ImageMinus } from "lucide-react-native";
import { Button, Txt } from "../../design/kit";
import { radius, space } from "../../design/tokens";
import { usePalette } from "../../design/Theme";
import { rtlRow } from "../storefront/controls";
import { encodeJpeg, openPhoto, PhotoError } from "../media/webImage";
import { showcasePhotoUrl, uploadShowcasePhoto, type ShowcasePhotoKind } from "./api";

/** The link to draw one of her photos with, once signed (undefined while it loads or when there is none). */
export function useShowcasePhoto(path: string | null | undefined) {
  const epoch = useSyncExternalStore(photoScope.subscribe, photoScope.current, photoScope.current);
  const [signed, setSigned] = useState<{ path: string; url?: string; epoch: number }>();
  useEffect(() => {
    let live = true;
    if (path) void showcasePhotoUrl(path).then((url) => { if (live) setSigned({ path, url, epoch }); }).catch(() => {});
    return () => { live = false; };
  }, [path, epoch]);
  return path && signed?.path === path && signed.epoch === epoch ? signed.url : undefined;
}

const SHAPES: Record<ShowcasePhotoKind, { aspect: [number, number]; out: { width: number; height: number }; quality: number }> = {
  photo: { aspect: [1, 1], out: { width: 512, height: 512 }, quality: 0.85 },
  cover: { aspect: [16, 9], out: { width: 1280, height: 720 }, quality: 0.8 },
};

/** Opens the picker straight from the tap (a browser allows its file picker only within it). Null when she cancels. */
async function pick(kind: ShowcasePhotoKind): Promise<Uint8Array | null> {
  const shape = SHAPES[kind];
  if (Platform.OS !== "web") {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: shape.aspect,
      quality: kind === "photo" ? 0.7 : 0.6, base64: true });
    if (result.canceled) return null;
    const base64 = result.assets[0]?.base64;
    if (!base64) throw new PhotoError("تعذّرت قراءة الصورة. اختاري صورة أخرى.");
    return Uint8Array.from(Buffer.from(base64, "base64"));
  }
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], base64: false });
  if (result.canceled) return null;
  const file = result.assets[0]?.file;
  if (!file) throw new PhotoError("تعذّرت قراءة الصورة. اختاري صورة أخرى.");
  const picked = await openPhoto(file);
  try {
    // The middle of the picture in the shape it is shown in.
    const { width, height } = picked.size;
    const ratio = shape.aspect[0] / shape.aspect[1];
    const sw = Math.min(width, height * ratio), sh = sw / ratio;
    const scale = Math.min(1, shape.out.width / sw);
    return await encodeJpeg(picked, { sx: (width - sw) / 2, sy: (height - sh) / 2, sw, sh },
      { width: Math.round(sw * scale), height: Math.round(sh * scale) }, shape.quality);
  } finally {
    URL.revokeObjectURL(picked.url);
  }
}

/** One of her two photos on the identity page: its preview, «اختيار» or «تغيير», and «إزالة». */
export function PhotoField({ kind, path, onChange, onBusy, testID }: {
  kind: ShowcasePhotoKind; /** While a photo goes up: saving then would leave it out. */ onBusy?: (busy: boolean) => void; path: string | null | undefined; onChange: (path: string | null) => void; testID?: string;
}) {
  const colors = usePalette();
  const url = useShowcasePhoto(path);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const title = kind === "photo" ? "الشعار أو صورتكِ" : "صورة الغلاف";
  const choose = async () => {
    if (busy) return;
    setProblem("");
    let sending = false;
    try {
      const bytes = await pick(kind);
      if (!bytes) return;
      sending = true;
      setBusy(true); onBusy?.(true);
      onChange(await uploadShowcasePhoto(kind, bytes));
    } catch (error) {
      setProblem(error instanceof Error && error.message ? error.message : "تعذّر رفع الصورة. أعيدي المحاولة.");
    } finally {
      if (sending) { setBusy(false); onBusy?.(false); }
    }
  };
  const round = kind === "photo";
  const frame = round
    ? { width: 72, height: 72, borderRadius: 36 }
    : { width: "100%" as const, ...(path ? { aspectRatio: 16 / 9 } : { height: 88 }), borderRadius: radius.md };
  return (
    <View style={{ gap: space.sm }} testID={testID}>
      <Txt kind="small" tone="soft">{title}</Txt>
      <View style={[round ? rtlRow : null, { gap: space.md }]}>
        <View style={[frame, { overflow: "hidden", backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.line,
          alignItems: "center", justifyContent: "center", opacity: busy ? 0.5 : 1 }]}
          accessible accessibilityRole="image" accessibilityLabel={path ? title : `${title}: لا صورة بعد`}>
          {url ? <Landing key={url} style={{ width: "100%", height: "100%" }}>
            <Image source={{ uri: url }} resizeMode="cover" style={{ width: "100%", height: "100%" }} accessibilityIgnoresInvertColors />
          </Landing> : <Camera size={round ? 24 : 28} color={colors.inkSoft} />}
        </View>
        <View style={[rtlRow, { gap: space.sm, flexWrap: "wrap", flexShrink: 1 }]}>
          <Button small variant="secondary" icon={Camera} title={busy ? "يُرفع…" : path ? "تغيير" : "اختيار صورة"} loading={busy}
            onPress={() => void choose()} testID={testID ? `${testID}-pick` : undefined}
            hint={kind === "photo" ? "صورة مربّعة تظهر بجانب اسمكِ" : "صورة عريضة تحلّ محلّ لون الغلاف"} />
          {!!path && !busy && <Button small variant="ghost" icon={ImageMinus} title="إزالة" onPress={() => onChange(null)}
            testID={testID ? `${testID}-remove` : undefined} />}
        </View>
      </View>
      {!!problem && <Txt kind="small" tone="danger" accessibilityLiveRegion="polite">{problem}</Txt>}
      {!round && <Txt kind="caption" tone="soft">بلا أشخاص آخرين وبلا وعود علاجية. تُنشر كما هي.</Txt>}
    </View>
  );
}
