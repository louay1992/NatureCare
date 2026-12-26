import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useReduceMotion } from "@naturecare/ui/src/theme";
import { Zoom } from "../Gallery";
import { smallOf, type Media, type StoreProduct } from "../model";
import { arrivePicture } from "../sharedPicture";
import { n, Picture } from "./Catalog";
import { I } from "./I";
import { framesFor, frameIndex } from "./variants";

const shade = (v: string) => /^(?:أسود|بني|أحمر|وردي|أشقر|أبيض)$/.test(v) ? "ال" + v : v;
const thumb = (m?: Media) => m?.kind === "video" ? m.thumb ?? undefined : m?.kind === "spin360" ? m.frames?.[0] : m && smallOf(m);
export function Photos({ product, selected, pick, frame, name }: {
  product: StoreProduct; selected?: string; pick: (id: string) => void; frame: React.RefObject<HTMLDivElement | null>; name: string;
}) {
  const frames = framesFor(product);
  const target = frameIndex(frames, selected);
  const [at, setAt] = useState(target);
  const [playing, setPlaying] = useState<number>();
  const [zoom, setZoom] = useState(false);
  const rail = useRef<HTMLDivElement>(null);
  const thumbs = useRef<HTMLDivElement>(null);
  const reduced = useReduceMotion();
  const current = frames[at] ?? frames[target];
  const photoOption = product.options.find((o) => o.id === current?.option);
  const confirmed = product.options.find((o) => o.id === selected);
  const id = product.id, uri = thumb(current?.media);
  useLayoutEffect(() => { arrivePicture(id, frame.current, uri, reduced); }, [id, frame, uri, reduced]);
  const move = (index: number) => {
    const node = rail.current;
    if (node) node.scrollTo({ left: -(node.clientWidth + 12) * index, behavior: reduced ? "instant" : "smooth" });
  };
  useLayoutEffect(() => {
    const node = rail.current;
    if (!node) return;
    node.scrollTo({ left: -(node.clientWidth + 12) * target, behavior: "instant" });
    setAt(target);
    setPlaying(undefined);
  }, [target, selected]);
  useEffect(() => {
    const row = thumbs.current, chosen = row?.children[at];
    if (!row || !chosen) return;
    const a = chosen.getBoundingClientRect(), b = row.getBoundingClientRect();
    if (a.right > b.right || a.left < b.left) row.scrollBy({ left: a.left + a.width / 2 - b.left - b.width / 2 });
  }, [at]);
  return <div className="galleryBox" data-testid="product-media">
    <div className="gallery" ref={rail} onScroll={(event) => {
      const row = event.currentTarget;
      const i = Math.round(Math.abs(row.scrollLeft) / (row.clientWidth + 12));
      if (i !== at && i < frames.length) { setAt(i); setPlaying(undefined); }
    }}>
      {!frames.length && <div className="frame" ref={frame}><Picture /></div>}
      {frames.map(({ media, option }, i) => {
        const video = media.kind === "video";
        const alt = media.alt || [name, product.options.find((o) => o.id === option)?.value, "صورة " + n(i + 1)].filter(Boolean).join("، ");
        return <div key={media.url || i} className="frame" ref={at === i ? frame : undefined} style={{ position: "relative" }}>
          {video && playing === i ? <video src={media.url} controls autoPlay playsInline poster={thumb(media)} style={{ width: "100%", height: "100%", objectFit: "contain" }} aria-label={"فيديو " + name} />
            : <button className="wide" style={{ height: "100%" }} data-testid={video ? "media-play" : undefined}
              onClick={() => video ? setPlaying(i) : setZoom(true)} aria-label={video ? "تشغيل فيديو " + name : alt}>
              <Picture uri={thumb(media)} alt={alt} eager={i === at} />
              {video && <span className="primary" style={{ position: "absolute" }}>تشغيل الفيديو</span>}
            </button>}
        </div>;
      })}
    </div>
    {current && current.media.kind !== "video" && <button className="ico zoomBtn light" aria-label="تكبير الصورة" data-testid="media-zoom" onClick={() => setZoom(true)}><I name="zoom" size={19} /></button>}
    {frames.length > 1 && <div className="thumbs" ref={thumbs} style={{ justifyContent: "safe center" }}>
      {frames.map(({ media }, i) => <button key={media.url || i} className={"thumb" + (i === at ? " chosen" : "")} data-testid={"media-" + i}
        aria-label={media.kind === "video" ? "فيديو" : "الصورة " + n(i + 1)} aria-pressed={i === at} onClick={() => move(i)}><Picture uri={thumb(media)} /></button>)}
    </div>}
    {photoOption && <div className="split" aria-live="polite" data-testid="photo-label">
      <small>أنت تشاهد {shade(photoOption.value)}{!photoOption.available && " · نفد"}{confirmed && confirmed !== photoOption && "، اختيارك " + shade(confirmed.value)}</small>
      {photoOption.available && selected !== photoOption.id && <button className="textlink" data-testid="choose-photo" onClick={() => pick(photoOption.id)}>اختيار {photoOption.value}</button>}
    </div>}
    {current && <Zoom open={zoom} close={() => setZoom(false)} media={current.media} name={name} />}
  </div>;
}
