import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, Pressable, View } from "react-native";
import { ImagePlus } from "lucide-react-native";
import { Button, Txt } from "../../design/kit";
import { usePalette } from "../../design/Theme";
import { IconButton, Sheet } from "../storefront/controls";
import { previewPhoto } from "../imageCache/engine";
import { server } from "../api";
import type { PhotoLookupProps } from "./PhotoLookup";
import { imagePrint, currentCover, safePhotoHeader, similarCovers, type PhotoChoice } from "./photoMatch";

async function sample(file: File) {
  if (
    file.size > 8 * 1024 * 1024 ||
    !safePhotoHeader(file.type, new Uint8Array(await file.slice(0, 256 * 1024).arrayBuffer()))
  )
    throw Error("invalid_image");
  const bitmap = await createImageBitmap(file, { resizeWidth: 24, resizeHeight: 24, resizeQuality: "high" });
  try {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 24;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("no_canvas");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, 24, 24);
    ctx.drawImage(bitmap, 0, 0, 24, 24);
    return imagePrint(ctx.getImageData(0, 0, 24, 24).data);
  } finally {
    bitmap.close();
  }
}

function LookupSheet({ env, disabled, onPick, close }: PhotoLookupProps & { close: () => void }) {
  const c = usePalette();
  const [results, setResults] = useState<PhotoChoice[]>([]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const request = useRef<AbortController | null>(null);
  const dismiss = useRef<(() => void) | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const matches = results.flatMap((m) => {
    const row = env.index.get(m.id);
    const media = row && currentCover(row, server.url);
    return row && media?.url === m.url ? [{ row, media }] : [];
  });
  async function search(file: File) {
    if (request.current || disabled) return;
    const job = new AbortController();
    request.current = job;
    setResults([]);
    setNote("");
    setBusy(true);
    let reading = true;
    const timer = setTimeout(() => job.abort(), 15000);
    try {
      const print = await sample(file);
      if (!print) {
        setNote("ما وضحت العبوة. جرّبي صورة تانية أو اكتبي اسمها.");
        return;
      }
      reading = false;
      // The only request is the same public index for every photo. No file,
      // metadata, fingerprint or account key is sent to any service.
      const res = await fetch("/marketer/cover-prints-v1.json", {
        signal: job.signal,
        credentials: "omit",
        redirect: "error",
        referrerPolicy: "no-referrer",
      });
      if (!res.ok) throw Error("index_missing");
      const data = await res.json();
      const found = await similarCovers(print, data, env.index.values(), server.url, job.signal);
      if (!job.signal.aborted) setResults(found);
      if (!found.length)
        setNote("ما لقيت غلاف قريب كفاية بين الصور المفهرسة. جرّبي صورة من المعرض أو اكتبي اسم المنتج.");
    } catch {
      setNote(
        reading
          ? "تعذّرت قراءة الصورة. اختاري JPG أو PNG أو WebP واضحة بحجم حتى ٨ ميغا و٢٠ ميغابكسل."
          : "تعذّر فتح فهرس الصور. تأكدي من الاتصال أو اكتبي اسم المنتج.",
      );
    } finally {
      clearTimeout(timer);
      if (job.signal.aborted) setNote("توقّف البحث. جرّبي من جديد.");
      request.current = null;
      setBusy(false);
    }
  }
  return (
    <Sheet title="البحث بصورة المنتج" onClose={close} closeRef={dismiss}>
      <View style={{ gap: 12 }}>
        <Txt>
          اختاري صورة الغلاف من المعرض أو نسخة قريبة منها. المقارنة على جهازك، والصورة ما بتنحفظ ولا بتنرسل.
        </Txt>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          hidden
          ref={input}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void search(file);
          }}
        />
        {busy ? (
          <View accessibilityLiveRegion="polite" style={{ flexDirection: "row-reverse", gap: 8 }}>
            <ActivityIndicator color={c.brand} />
            <Txt>عم قارن الأغلفة…</Txt>
          </View>
        ) : (
          <>
            {!!note && (
              <Txt tone="soft" accessibilityLiveRegion="polite">
                {note}
              </Txt>
            )}
            {!!results.length && (
              <Txt tone="brand" accessibilityLiveRegion="polite">
                {matches.length
                  ? "راجعي التشابه والقياس. اختاري العبوة لإضافة اسمها لرسالتك قبل الإرسال."
                  : "تغيّر المعرض. أعيدي البحث."}
              </Txt>
            )}
            {matches.map(({ row, media }) => (
              <Pressable
                key={row.id}
                accessibilityLabel={"اختاري " + row.name}
                accessibilityRole="button"
                disabled={disabled}
                style={({ pressed }) => ({
                  flexDirection: "row-reverse",
                  alignItems: "center",
                  gap: 12,
                  minHeight: 72,
                  padding: 8,
                  borderRadius: 16,
                  backgroundColor: pressed ? c.brandSoft : c.surfaceAlt,
                })}
                onPress={() => {
                  const current = env.index.get(row.id);
                  if (!current || currentCover(current, server.url)?.url !== media.url) {
                    setResults([]);
                    setNote("تغيّر المعرض. أعيدي البحث.");
                    return;
                  }
                  onPick(current.name);
                  dismiss.current?.();
                }}
              >
                <Image
                  accessible={false}
                  style={{ width: 56, height: 64, borderRadius: 8 }}
                  resizeMode="contain"
                  source={{ uri: previewPhoto(server.url, media.url, media.thumb ?? undefined) }}
                />
                <Txt style={{ flex: 1 }}>{row.name}</Txt>
              </Pressable>
            ))}
            <Button
              title={results.length || note ? "جرّبي صورة تانية" : "اختاري صورة"}
              disabled={disabled}
              onPress={() => input.current?.click()}
              variant={matches.length ? "secondary" : "primary"}
            />
          </>
        )}
      </View>
    </Sheet>
  );
}

export function PhotoLookup(props: PhotoLookupProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <IconButton
        icon={ImagePlus}
        label="البحث بصورة المنتج"
        disabled={props.disabled}
        onPress={() => setOpen(true)}
      />
      {open && <LookupSheet {...props} close={() => setOpen(false)} />}
    </>
  );
}
