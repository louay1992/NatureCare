import React, { useEffect, useEffectEvent, useImperativeHandle, useRef } from "react";
import { Asset } from "expo-asset";
import { downloadFile } from "../share/ImageSaveSheet";
import { shareFilesNow } from "../share/webShare";
import { scene, paint } from "../../../../../packages/naturecare-ui/src/studio/design-art.js";
import type { PosterProps } from "./Poster";

const scenes = Asset.fromModule(require("../../../../../packages/naturecare-ui/src/studio/studio-scenes.webp")).uri;
export function Poster({ art, width, height, output, onError }: PosterProps) {
  const canvas = useRef<HTMLCanvasElement>(null),
    file = useRef<File | null>(null);
  const key = JSON.stringify(art);
  const forExport = !!output;
  const drawScene = useEffectEvent(() => scene(art, height));
  const reportFailure = useEffectEvent(() => onError?.());
  const scale = output ? 1 : Math.min(1, Math.ceil(width * 2.5) / 1080);
  useEffect(() => {
    let active = true;
    file.current = null;
    const work = document.createElement("canvas");
    void paint(work, drawScene(), height, scenes, {}, scale)
      .then(() => {
        if (!active || !canvas.current) return;
        canvas.current.getContext("2d")?.drawImage(work, 0, 0);
        if (forExport)
          work.toBlob((blob) => {
            if (active && blob) file.current = new File([blob], "NatureCare-" + height + ".png", { type: "image/png" });
          }, "image/png");
      })
      .catch(() => {
        if (active) reportFailure();
      });
    return () => {
      active = false;
    };
  }, [key, height, scale, forExport]);
  useImperativeHandle(output, () => ({
    browserFile: () => file.current,
    async save(share: boolean) {
      const f = file.current;
      if (!f) throw Error("لم يكتمل تجهيز الصورة. تحققي من تحميل العبوة والخلفية.");
      if (share) {
        const status = await shareFilesNow(navigator, [f], { title: "NatureCare" });
        if (status === "shared" || status === "cancelled") return;
        if (status !== "unsupported") throw Error("لم يفتح المتصفّح المشاركة. احفظي الصورة وشاركيها من جهازك.");
      }
      downloadFile(f);
    },
  }));
  return (
    <canvas
      aria-label="معاينة التصميم"
      role="img"
      width={Math.round(1080 * scale)}
      height={Math.round(height * scale)}
      ref={canvas}
      style={{ display: "block", width, height: (width * height) / 1080 }}
    />
  );
}
