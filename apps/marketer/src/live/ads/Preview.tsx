import React, { useEffect, useState } from "react";
import { Image, Linking, StyleSheet, View } from "react-native";
import { Link2, Megaphone } from "lucide-react-native";
import { VideoView, useVideoPlayer } from "expo-video";
import { Button, Card, Txt } from "../../design/kit";
import { continuous, space } from "../../design/tokens";
import { themedStyles, usePalette } from "../../design/Theme";
import { rtlRow } from "../storefront/controls";
import { creativePreview } from "./api";
import { metaLink, platformName, type AdPage, type AdPost, type CreativeType } from "./model";

/** How the ad will look: the identity it runs from, its text, and the post or uploaded file. A simulated post says so. */
export function AdCreativePreview({ type, reference, page, title, body, post }: {
  type: CreativeType; reference: string; page: AdPage | undefined; title: string; body?: string; post?: AdPost | null;
}) {
  const [preview, setPreview] = useState<{ reference: string; uri: string }>();
  const [failed, setFailed] = useState<string>();
  const color = usePalette();
  const previewStyles = usePreviewStyles();
  const privateFile = reference.startsWith("ads-creatives/");
  useEffect(() => {
    if (!privateFile) return;
    let current = true;
    void creativePreview(reference).then((uri) => {
      if (!current) return;
      if (uri) setPreview({ reference, uri });
      else setFailed(reference);
    }).catch(() => { if (current) setFailed(reference); });
    return () => { current = false; };
  }, [privateFile, reference]);
  const uri = preview?.reference === reference ? preview.uri : null;
  const postUrl = type === "post" && !post?.simulated ? metaLink(reference, page?.platform) : null;
  return <Card style={styles.group}>
    <View style={styles.row}>
      <View style={previewStyles.iconTile} aria-hidden>
        <Megaphone size={21} strokeWidth={1.8} color={color.brand} />
      </View>
      <View style={styles.flex}>
        <Txt kind="caption" tone="soft">معاينة الإعلان</Txt>
        <Txt kind="heading">{page?.label || "اختاري الهوية"}</Txt>
        {page && <Txt kind="small" tone="soft">{platformName[page.platform]} · إعلان ممول</Txt>}
      </View>
    </View>
    {title.length > 0 && <Txt kind="body">{title}</Txt>}
    {type === "post" && post?.caption ? <Txt kind="small" tone="soft" numberOfLines={4}>{post.caption}</Txt> : null}
    {type !== "post" && !!body && <Txt kind="small" tone="soft">{body}</Txt>}
    {type === "post" && post?.thumbnail_url ? <Image accessibilityLabel="صورة المنشور" source={{ uri: post.thumbnail_url }} resizeMode="cover"
      style={[styles.preview, previewStyles.media]} /> : null}
    {uri && type === "image" && <Image accessibilityLabel="صورة الإعلان" source={{ uri }} resizeMode="contain"
      style={[styles.preview, previewStyles.media]} onError={() => setFailed(reference)} />}
    {uri && type === "video" && <CreativeVideo uri={uri} />}
    {post?.simulated && <Txt kind="caption" tone="soft">منشور تجريبي من مزوّد المحاكاة. لا يُنشر شيء على Meta.</Txt>}
    {failed === reference && <Txt kind="small" tone="danger">تعذّرت معاينة الملف حالياً.</Txt>}
    {postUrl && <Button title="افتحي المنشور الأصلي" small variant="ghost" icon={Link2} onPress={() => void Linking.openURL(postUrl).catch(() => setFailed(reference))} />}
  </Card>;
}

function CreativeVideo({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (instance) => { instance.loop = false; });
  const previewStyles = usePreviewStyles();
  return <VideoView style={[styles.preview, previewStyles.media]} player={player} nativeControls accessibilityLabel="معاينة فيديو الإعلان" />;
}

const styles = StyleSheet.create({
  group: { gap: space.md },
  row: { ...rtlRow, gap: space.md },
  flex: { flex: 1, minWidth: 0 },
  preview: { width: "100%", aspectRatio: 1.4 },
});

const usePreviewStyles = themedStyles((color, corners) => StyleSheet.create({
  iconTile: { width: 44, height: 44, borderRadius: corners.md, borderCurve: "continuous", backgroundColor: color.brandSoft,
    alignItems: "center", justifyContent: "center", flexShrink: 0 },
  media: { borderRadius: corners.md, ...continuous, backgroundColor: color.surfaceAlt, overflow: "hidden" },
}));
