// A picture or a paper of the handing over: optional, kept in private storage, seen by the two captains and the administration. It never
// approves a transfer and never releases what is reserved.
import React, { useEffect, useRef, useState } from "react";
import { Image, Linking, Platform, View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import { Buffer } from "buffer";
import { randomUUID } from "expo-crypto";
import { LeafButton, Note, Row, Rows, leaf, useLeaf, useToast } from "@naturecare/ui";
import { api, client } from "../services/api";
import { config } from "../services/config";
import { when } from "../domain/operations34";
import { peerProofTypes, validatePeerProof, type PeerProofRecord } from "../domain/peer-proofs";
import { dealSaid } from "./dealParts";
import { LinesSkeleton, NotLoaded } from "./goodsParts";
import { Win } from "./InnerPage";
import { Empty } from "./primitives";

type Chosen = { request: string; uri: string; file?: File; name: string; mimeType: string; size: number };
const weight = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.ceil(bytes / 1024))} KB`);

/** Its place on the operation's page. */
export function PeerProof({ transferId, readonly }: { transferId: string; readonly: boolean }) {
  const [open, show] = useState(false);
  return (
    <>
      <Row testID="peer-proof-section" icon="camera" title="صورة التسليم" note="اختيارية، تراها أنتما والإدارة" onPress={() => show(true)} />
      {open && <ProofWindow transferId={transferId} readonly={readonly} onClose={() => show(false)} />}
    </>
  );
}

function ProofWindow({ transferId, readonly, onClose }: { transferId: string; readonly: boolean; onClose: () => void }) {
  const c = useLeaf(), toast = useToast();
  const [rows, setRows] = useState<PeerProofRecord[]>(), [unread, setUnread] = useState(""), [turn, again] = useState(0), [error, setError] = useState(""), [chosen, setChosen] = useState<Chosen>(), [busy, setBusy] = useState(false);
  const flight = useRef(false), active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  useEffect(() => {
    if (readonly) return;
    let live = true;
    api.peerProofs(transferId).then((data) => { if (live) setRows(data); }).catch((e) => { if (live) setUnread(dealSaid(e)); });
    return () => { live = false; };
  }, [transferId, readonly, turn]);
  async function choose() {
    if (flight.current || readonly) return;
    setError("");
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: peerProofTypes, multiple: false, copyToCacheDirectory: true });
      if (result.canceled) return;
      const asset = result.assets[0], file = validatePeerProof(asset);
      setChosen({ ...file, uri: asset.uri, file: asset.file, request: randomUUID() });
    } catch (e) { setError(dealSaid(e)); }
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
        if (bytes.byteLength !== chosen.size) throw Error("تغيّر حجم الملف. اختره من جديد.");
        const uploaded = await client.storage.from(intent.bucket).upload(intent.path, bytes, { contentType: chosen.mimeType, upsert: false });
        if (uploaded.error && !["409", "Duplicate"].includes(String(uploaded.error.statusCode)) && !/already exists|duplicate/i.test(uploaded.error.message)) throw uploaded.error;
      }
      await api.peerProofConfirm(intent.id);
      const next = await api.peerProofs(transferId);
      if (active.current) { setRows(next); setChosen(undefined); toast.show({ title: "حُفظت مع العملية", meaning: "done" }); }
    } catch (e) { if (active.current) setError(dealSaid(e)); }
    finally { flight.current = false; if (active.current) setBusy(false); }
  }
  async function open(row: PeerProofRecord) {
    if (readonly || flight.current) return;
    flight.current = true; setError("");
    try {
      const result = await client.storage.from(row.bucket).createSignedUrl(row.path, 60);
      if (result.error || !result.data?.signedUrl) throw result.error || Error("تعذّر فتح الملف.");
      const target = new URL(result.data.signedUrl), expected = new URL(config.supabaseUrl);
      if (target.origin !== expected.origin) throw Error("رابط الملف غير صالح.");
      await Linking.openURL(target.href);
    } catch (e) { if (active.current) setError(dealSaid(e)); }
    finally { flight.current = false; }
  }
  return (
    <Win testID="peer-proof" title="صورة التسليم" detail="تراها أنتما والإدارة" closeDisabled={busy} onClose={onClose} footer={chosen ? <>
      <LeafButton testID="peer-proof-upload" icon="check" busy={busy} disabled={readonly} label={busy ? "تُحفظ مع العملية" : error ? "أعد الحفظ" : "احفظها مع العملية"} onPress={() => void upload()} />
      {!busy && <LeafButton testID="peer-proof-pick" kind="text" disabled={readonly} label="اختر ملفاً آخر" onPress={() => void choose()} />}
    </> : <LeafButton testID="peer-proof-pick" icon="plus" disabled={readonly} label="اختر صورة أو ملف PDF" onPress={() => void choose()} />}>
      <View style={{ gap: 12 }}>
        {readonly && <Note icon="info">أعد الاتصال لترى الملفات أو تضيف إليها.</Note>}
        {!!error && <Note testID="peer-error" alert icon="unavailable" tone="bad">{error}</Note>}
        {!!chosen && <View style={{ gap: 10 }}>
          {chosen.mimeType.startsWith("image/") && <Image source={{ uri: chosen.uri }} accessibilityLabel="معاينة صورة التسليم" resizeMode="contain" style={[{ width: "100%", height: 200, backgroundColor: c.wash }, leaf("tile")]} />}
          <Row icon={chosen.mimeType.startsWith("image/") ? "camera" : "note"} title={chosen.name} note={`${weight(chosen.size)}، لم تُحفظ بعد`} />
        </View>}
        {!readonly && !rows && (unread ? <NotLoaded what="الملفات" why={unread} onRetry={() => { setUnread(""); again(turn + 1); }} /> : <LinesSkeleton count={2} label="نحمّل ملفات العملية" />)}
        {!!rows?.length && <Rows label="ما حُفظ مع العملية">{rows.map((row) => <Row key={row.id} icon={row.mime_type.startsWith("image/") ? "camera" : "note"} title={row.name} label={`افتح ${row.name}`} note={`${weight(row.size_bytes)}، ${when(row.created_at)}`} disabled={readonly || busy} onPress={() => void open(row)} />)}</Rows>}
        {!!rows && !rows.length && !chosen && <Empty icon="camera" title="لا صور بعد" detail="تفيدكما إن اختلف العدد لاحقاً." />}
        <Note icon="info">الصورة لا تؤكد الاستلام. يؤكده من يعدّ بيده.</Note>
      </View>
    </Win>
  );
}
