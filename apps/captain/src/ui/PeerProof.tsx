import React, { useEffect, useRef, useState } from "react";
import { Image, Linking, Platform, View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import { Buffer } from "buffer";
import { randomUUID } from "expo-crypto";
import { api, client } from "../services/api";
import { config } from "../services/config";
import { validatePeerProof, peerProofTypes, type PeerProofRecord } from "../domain/peer-proofs";
import { Button, Card, Icon, Text, useTheme } from "./primitives";
import { PeerFailure, PeerWaiting } from "./PeerMotion";

type Chosen = { request: string; uri: string; file?: File; name: string; mimeType: string; size: number };
const message = (e: unknown) => e instanceof Error ? e.message : "تعذّر حفظ المرفق؛ أعد المحاولة.";

/** Optional evidence uses private storage; choosing a document cannot approve a transfer or release any hold. */
export function PeerProof({ transferId, readonly }: { transferId: string; readonly: boolean }) {
  const { s, colors } = useTheme();
  const [rows, setRows] = useState<PeerProofRecord[]>([]), [error, setError] = useState("");
  const [chosen, setChosen] = useState<Chosen>(), [busy, setBusy] = useState(false), [expanded, setExpanded] = useState(false);
  const flight = useRef(false), active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  useEffect(() => {
    let alive = true;
    if (expanded && !readonly) void api.peerProofs(transferId).then(data => { if (alive) setRows(data); }).catch(e => { if (alive) setError(message(e)); });
    return () => { alive = false; };
  }, [transferId, expanded, readonly]);
  async function choose() {
    if (flight.current || readonly) return;
    setError("");
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: peerProofTypes, multiple: false, copyToCacheDirectory: true });
      if (result.canceled) return;
      const asset = result.assets[0], file = validatePeerProof(asset);
      setChosen({ ...file, uri: asset.uri, file: asset.file, request: randomUUID() });
    } catch (e) { setError(message(e)); }
  }
  async function upload() {
    if (!chosen || flight.current || readonly) return;
    flight.current = true; setBusy(true); setError("");
    try {
      const intent = await api.peerProofIntent(transferId, chosen.request, chosen);
      if (!intent.confirmed) {
        let bytes: ArrayBuffer;
        if (Platform.OS === "web") bytes = chosen.file ? await chosen.file.arrayBuffer() : await (await fetch(chosen.uri)).arrayBuffer();
        else {
          const encoded = await FileSystem.readAsStringAsync(chosen.uri, { encoding: FileSystem.EncodingType.Base64 });
          // Copy exactly the decoded bytes; Buffer.buffer alone may include an unrelated pooled allocation.
          bytes = Uint8Array.from(Buffer.from(encoded, "base64")).buffer;
        }
        if (bytes.byteLength !== chosen.size) throw Error("تغيّر حجم المرفق؛ اختر الملف من جديد.");
        const uploaded = await client.storage.from(intent.bucket).upload(intent.path, bytes, { contentType: chosen.mimeType, upsert: false });
        if (uploaded.error && !["409", "Duplicate"].includes(String(uploaded.error.statusCode)) && !/already exists|duplicate/i.test(uploaded.error.message)) throw uploaded.error;
      }
      await api.peerProofConfirm(intent.id);
      const next = await api.peerProofs(transferId);
      if (active.current) { setRows(next); setChosen(undefined); }
    } catch (e) { if (active.current) setError(message(e)); }
    finally { flight.current = false; if (active.current) setBusy(false); }
  }
  async function open(row: PeerProofRecord) {
    if (readonly || flight.current) return;
    flight.current = true; setError("");
    try {
      const result = await client.storage.from(row.bucket).createSignedUrl(row.path, 60);
      if (result.error || !result.data?.signedUrl) throw result.error || Error("تعذّر فتح المرفق.");
      const target = new URL(result.data.signedUrl), expected = new URL(config.supabaseUrl);
      if (target.origin !== expected.origin) throw Error("رابط المرفق غير صالح.");
      await Linking.openURL(target.href);
    } catch (e) { if (active.current) setError(message(e)); }
    finally { flight.current = false; }
  }
  return <Card style={{ gap: 8 }} testID="peer-proof-section">
    <Button label={expanded ? "إخفاء مرفقات التسليم" : "مرفقات التسليم الاختيارية"} icon="receipt" outline onPress={() => setExpanded(v => !v)} disabled={busy} />
    {expanded && <>
      <Text style={[s.muted, { fontSize: 13 }]}>صور أو مستند تسليم، للطرفين والإدارة. المرفق لا يعتمد الاستلام.</Text>
      {readonly && <Text style={s.muted}>اتصل بالإنترنت لعرض المرفقات أو رفعها.</Text>}
      {busy ? <PeerWaiting label="نرفع المرفق ونحفظه" detail="يبقى الإجراء المالي مستقلاً" /> : <>
        {rows.map(row => <View key={row.id} style={[s.row, { gap: 8, alignItems: "flex-start" }]}>
          <Icon name="receipt" size={18} /><View style={{ flex: 1 }}><Text>{row.name}</Text><Text style={[s.muted, { fontSize: 12 }]}>{Math.ceil(row.size_bytes / 1024)} KB</Text></View>
          <Button label="فتح المرفق" outline onPress={() => void open(row)} disabled={readonly} />
        </View>)}
        {!rows.length && <Text style={s.muted}>لا توجد مرفقات محفوظة.</Text>}
        {chosen && <Card style={{ gap: 8, backgroundColor: colors.soft }}><Text style={{ fontWeight: "700" }}>{chosen.name}</Text>
          {chosen.mimeType.startsWith("image/") && <Image source={{ uri: chosen.uri }} accessibilityLabel="معاينة صورة الإثبات المحددة" resizeMode="contain"
            style={{ width: "100%", height: 128, borderRadius: 12 }} />}
          <Text style={s.muted}>{Math.ceil(chosen.size / 1024)} KB · سيُحفظ مع هذه العملية</Text>
          <Button testID="peer-proof-upload" label="رفع وحفظ المرفق" onPress={() => void upload()} disabled={readonly} />
        </Card>}
        <Button testID="peer-proof-pick" label={chosen ? "اختيار ملف آخر" : "إرفاق صورة أو PDF"} icon="plus" outline onPress={() => void choose()} disabled={readonly} />
        <Text style={[s.muted, { fontSize: 12 }]}>JPEG / PNG / PDF · حتى10MB</Text>
      </>}
      {!!error && <PeerFailure message={error} onRetry={chosen ? () => void upload() : undefined} busy={busy} />}
    </>}
  </Card>;
}
