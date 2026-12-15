// Shared by the console, the marketer's canvas and the native PNG compositor.
// Coordinates are in output pixels. Never accept remote markup, HTML or font URLs.
export const formats = [
  { name: "منشور", height: 1080 },
  { name: "طولي", height: 1350 },
  { name: "ستوري", height: 1920 },
];
export const layouts = ["واجهة", "افتتاحية", "مرآة", "قوس", "بطاقة", "ثنائي", "طابع", "هالة", "منصة", "إطار"];
export const fonts = ["عريض", "ناعم", "متباين", "كلاسيكي", "بارز"];
const palettes = [
  ["ندى", "#e3eedb", "#0e4128", "#b8d3ad"],
  ["جوري", "#fce2df", "#682e40", "#efb1b1"],
  ["مخمل", "#123d2e", "#ffe3a0", "#27583c"],
  ["عسل", "#f6e8c1", "#56371b", "#edce88"],
  ["خزامى", "#ece5f5", "#48325f", "#cfc0e6"],
  ["موج", "#d4eced", "#144853", "#9dcccf"],
  ["ليل", "#142339", "#fff0ca", "#243e60"],
  ["خوخ", "#ffe8d9", "#753924", "#f2baa1"],
  ["رمل", "#ece4d7", "#493924", "#d7c6a9"],
];
export const backgrounds = [
  "صباح الندى",
  "ورد جوري",
  "المخمل",
  ...["قباب", "دوائر", "رواق"].flatMap((style) => palettes.map((p) => style + " · " + p[0])),
];
export const phrases = [
  "لحظة عناية",
  "هدية صغيرة",
  "اختيار اليوم",
  "وقت خاص",
  "لمسة حب",
  "بداية جديدة",
  "مساحة هدوء",
  "تفصيل جميل",
  "موعد مع الجمال",
  "دقيقة راحة",
].flatMap((a) =>
  [
    "إلك",
    "بكل صباح",
    "بين مشاغلك",
    "على ذوقك",
    "بنهاية يومك",
    "بروتينك اليومي",
    "بكل فصل",
    "بعد يوم طويل",
    "للي بتحبيها",
    "قبل مناسبتك",
  ].map((b) => a + " " + b),
);
export const actions = ["اطلبي الآن", "راسليني للتفاصيل", "احجزي طلبك", "اسأليني عنه"];
export function scene(d, height) {
  const nodes = [],
    h = height;
  const panel = (x, y, w, b, r, color, outline = 0) => nodes.push({ kind: "panel", x, y, w, h: b, r, color, outline });
  const text = (value, x, y, w, size, color, font = "ArabicBold", strike = false) => {
    if (value) nodes.push({ kind: "text", x, y, w, h: Math.ceil(size * 1.65), size, color, font, value, strike });
  };
  const image = (src, x, y, w, b, fit = "contain", tile = 0) => nodes.push({ kind: "image", src, x, y, w, h: b, fit, tile });
  const v = d.layout,
    t = d.theme,
    p = palettes[t < 3 ? t : (t - 3) % 9];
  const [, paper, ink, soft] = p,
    light = paper[1] !== "1",
    custom = !!d.background;
  const split = [1, 2, 5].includes(v) && h !== 1920,
    reverse = v === 2;
  const margin = h === 1920 ? 184 : 32,
    footer = h - margin - (h === 1920 ? 368 : 278);
  const center = split ? (reverse ? 788 : 292) : 540,
    top = margin + (h === 1920 ? 28 : 0);
  const photo = t < 3 || custom;
  const edge = custom ? "#fff8e4" : ink;
  panel(0, 0, 1080, h, 0, paper);
  if (photo) {
    if (custom) image(d.background, 0, 0, 1080, h, "cover");
    else image("scenes", 0, Math.round((split ? footer - 32 : footer - 36) - Math.max(1450, h) * 0.69), 1080, Math.max(1450, h), "tile", t);
  } else {
    const kind = Math.floor((t - 3) / 9);
    if (kind === 0) panel(center - 380, top + 135, 760, h, 380, soft);
    if (kind === 1)
      for (let i = 0; i < 5; i++) {
        const r = 530 - i * 53;
        panel(center - r, footer - 310 - r, 2 * r, 2 * r, r, soft, i === 4 ? 0 : 8);
      }
    if (kind === 2) for (let i = 0; i < 7; i++) panel(-65 + i * 187, -30 + (i % 2) * 210, 100, h, 50, soft);
    panel(0, footer - 56, 1080, h, 0, paper);
    panel(center - 345, footer - 117, 690, 130, 65, light ? "#ffffff99" : "#ffffff25");
  }
  const banner = v === 4 || v === 6 || custom;
  const pad = split ? 32 : 68;
  if (v === 9 || v === 6) panel(26, margin - 6, 1028, h - 2 * margin + 12, 42, ink, 4);
  if (v === 3 || v === 7) {
    const radius = Math.min(348, (footer - top - 181) / 2);
    panel(center - radius, footer - 50 - radius * 2, radius * 2, radius * 2, radius, v === 3 ? paper + "d9" : ink, v === 3 ? 0 : 5);
  }
  const tx = split ? (reverse ? 56 : 564) : pad,
    tw = split ? 460 : 1080 - 2 * pad;
  const head = split ? top + (footer - top) / 2 - 175 : top;
  if (split || banner)
    panel(tx - 12, head - (split ? 25 : 0), tw + 24, split ? 372 : 236, v === 6 ? 8 : 52, custom ? "#0c312bdf" : paper + "f2");
  const titleStyle = ["ArabicBold", "Arabic", "ArabicBold", "Arabic", "ArabicBold"][d.font];
  const detailStyle = d.font === 2 || d.font === 1 ? "Arabic" : "ArabicBold";
  text("NatureCare", tx, head + 6, tw, 43, edge, "Wordmark");
  text(d.headline, tx, head + (split ? 97 : 63), tw - 2, [74, 67, 76, 71, 82][d.font], edge, titleStyle);
  text(d.detail, tx + 8, head + (split ? 213 : 176), tw - 16, 40, edge, detailStyle);
  if (split) text(d.badge, tx + 8, head + 276, tw - 16, 36, edge);
  const photos = d.images.slice(0, 4),
    n = photos.length;
  const base = footer - (v === 8 ? 84 : 38),
    available = base - top - (split ? 55 : 245);
  const unit = Math.min(split ? 396 : 640, (split ? 470 : 900) / n);
  const scale = Math.max(0.65, Math.min(1, d.scale ?? 1));
  if (v === 8) panel(142, base - 6, 796, 50, 25, ink);
  if (!n) text("صورة المنتج", center - 220, base - available / 2, 440, 48, ink);
  photos.forEach((src, i) => {
    const w = unit * scale,
      b = available * scale * (i === 0 && n > 1 ? 0.92 : 1),
      x = center + (i - (n - 1) / 2) * unit * 0.78;
    panel(x - w * 0.25, base - 14, w * 0.5, 25, 12, "#14271b20");
    image(src, x - w / 2, base - b, w, b);
  });
  if (d.badge && !split) {
    const bw = 215,
      x = v === 9 ? 56 : 35;
    panel(x, top + 250, bw, 72, 36, "#f4d28d");
    text(d.badge, x + 9, top + 255, bw - 18, 37, "#25351e");
  }
  const bottom = h - margin,
    deep = light ? ink : "#092c24",
    cream = "#fff9ed",
    gold = "#f6d893",
    y = footer + (h === 1920 ? 32 : 9);
  panel(44, footer, 992, bottom - footer, v === 6 ? 8 : v === 5 ? 90 : 48, deep);
  if (d.price) {
    text(d.price, 514, y, 472, 64, cream);
    text(d.previous, 528, y + 87, 446, 42, gold, "Arabic", true);
    text(d.saving, 76, y + 4, 408, 40, gold);
  } else text(d.badge || "NatureCare", 514, y + 22, 472, 52, cream);
  const cy = y + (d.saving ? 78 : 39);
  panel(82, cy, 408, 80, 40, gold);
  text(d.cta, 95, cy + 3, 382, 43, "#1b3729");
  text(d.note, 82, y + 157, 916, 35, cream, "Arabic");
  text(d.signature || d.secondary, 82, y + 208, 916, 35, gold);
  return nodes;
}

// Used for both browser surfaces. Draw only when every image has decoded,
// otherwise an incomplete canvas could look like a valid shareable ad.
export async function paint(canvas, nodes, height, scenes, family = {}, ratio = 1) {
  const images = new Map();
  await Promise.all([
    document.fonts?.ready,
    ...nodes
      .filter((n) => n.kind === "image")
      .map(async (n) => {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.src = n.src === "scenes" ? scenes : n.src;
        await img.decode();
        images.set(n, img);
      }),
  ]);
  canvas.width = Math.round(1080 * ratio);
  canvas.height = Math.round(height * ratio);
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.scale(ratio, ratio);
  for (const n of nodes) {
    const { x, y, w, h } = n;
    if (n.kind === "image") {
      const img = images.get(n),
        iw = img.naturalWidth,
        ih = img.naturalHeight;
      if (n.fit === "tile") ctx.drawImage(img, (n.tile * iw) / 3 + 2, 1, iw / 3 - 4, ih - 2, x, y, w, h);
      else {
        const ratio = Math[n.fit === "cover" ? "max" : "min"](w / iw, h / ih);
        ctx.drawImage(img, x + (w - iw * ratio) / 2, y + (h - ih * ratio) / 2, iw * ratio, ih * ratio);
      }
    } else if (n.kind === "panel") {
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, n.r);
      if (n.outline) {
        ctx.strokeStyle = n.color;
        ctx.lineWidth = n.outline;
        ctx.stroke();
      } else {
        ctx.fillStyle = n.color;
        ctx.fill();
      }
    } else {
      ctx.fillStyle = n.color;
      ctx.direction = n.font === "Wordmark" ? "ltr" : "rtl";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const setFont = (size) => {
        ctx.font = (family[n.font] && n.font === "ArabicBold" ? "700 " : "") + size + "px " + (family[n.font] || n.font) + ", sans-serif";
      };
      setFont(n.size);
      const size = n.size * Math.min(1, w / Math.max(1, ctx.measureText(n.value).width));
      setFont(size);
      ctx.fillText(n.value, x + w / 2, y + h / 2, w);
      if (n.strike) {
        const width = Math.min(w, ctx.measureText(n.value).width);
        ctx.fillRect(x + (w - width) / 2, y + h / 2, width, 3);
      }
    }
  }
}
