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
// Plate, editorial ink, paper and optical contact point of the empty podium.
// Each scene is bundled separately so opening a design only decodes its backdrop.
export const sets = [
  ["ورق الزيتون", "#173c2a", "#f6f7ec", 0.757, 559],
  ["شمس الصيف", "#582c10", "#fffaee", 0.754, 508],
  ["بتلات الورد", "#5f1d35", "#fff6f5", 0.742, 607],
  ["صفاء الماء", "#093945", "#f1fbfb", 0.745, 540],
  ["حرير الليلك", "#392545", "#faf5ff", 0.778, 535],
  ["زمرد", "#07362c", "#fff5db", 0.769, 540],
  ["شريط الهدية", "#70192c", "#fff9f1", 0.72, 540],
  ["ضوء المساء", "#482713", "#fff7ed", 0.726, 540],
];
export const collections = [
  ["العناية بالفم والأسنان", 3, "ابتسامتك أوّلاً", "بداية يومك بابتسامة"],
  ["الوقاية من الشمس", 1, "قبل ما تطلعي", "لأيامك تحت الشمس"],
  ["تنظيف البشرة وتقشيرها", 0, "أوّل خطوة لبشرتك", "بداية روتين العناية"],
  ["سيرومات البشرة", 4, "العناية قطرة قطرة", "وقت السيروم"],
  ["كريمات الوجه ومحيط العين", 3, "لحظة لبشرتك", "خطوة في روتينك"],
  ["مجموعات البشرة", 5, "روتينك بمجموعة", "اختيارات لبشرتك"],
  ["الشعر وفروة الرأس", 0, "وقت العناية بشعرك", "من الجذور للأطراف"],
  ["المكياج والأظافر", 2, "لمستك الأخيرة", "لون على ذوقك"],
  ["العناية بالجسم", 7, "لحظة عناية إلك", "طقوس العناية بالجسم"],
  ["المكمّلات الغذائية", 1, "ضمن اختياراتك", "تعرّفي على المجموعة"],
  ["إدارة الوزن", 0, "على إيقاع يومك", "اكتشفي المجموعة"],
  ["العناية الخاصة", 4, "تفاصيل بتخصّك", "اختياراتك الخاصة"],
  ["الصحة والعافية", 3, "للعناية اليومية", "وقت إلك"],
];
const cleanCategory = (s) => (s ?? "").replace(/[\u064b-\u065fـ]/g, "").trim();
export function direction(category, kind = "product") {
  const row = collections.find(([name]) => cleanCategory(name) === cleanCategory(category));
  const base = row ? row[1] : 0;
  const [plate, titles] =
    kind === "gift"
      ? [6, ["مفاجأة مع طلبك", "هديّة إلك"]]
      : kind === "bundle"
        ? [5, ["اختيارات بتكمّل بعض", "مع بعض أحلى"]]
        : kind === "offer"
          ? [base, ["اختيارك بسعر أوفر", "فرصة للتوفير"]]
          : [base, row ? row.slice(2) : ["اختيار اليوم", "تفصيل على ذوقك"]];
  return { plate, titles, kind };
}

// Keep product names intact. Prefer breaking between products on a long bundle.
function detailRows(detail, limit = 42) {
  if (detail.length <= limit) return [detail];
  const words = detail.split(/\s+/);
  let best = 1;
  for (let i = 2; i < words.length; i++)
    if (
      Math.abs(words.slice(0, i).join(" ").length - detail.length / 2) <
      Math.abs(words.slice(0, best).join(" ").length - detail.length / 2)
    )
      best = i;
  return [words.slice(0, best).join(" "), words.slice(best).join(" ")].filter(Boolean);
}

function libraryScene(d, h, { panel, text, image }) {
  const { plate, kind } = d.direction;
  const [, ink, paper, base, center] = sets[plate];
  const dark = plate === 5,
    topInk = dark ? paper : ink;
  const story = h === 1920,
    square = h === 1080;
  const safeTop = story ? 169 : square ? 14 : 33;
  const signed = !!(d.signature || d.logo);
  const sales = !!d.saving && !!d.price;
  const footer = story ? 1330 : h - (square ? 300 : 330) + (signed ? 0 : 55) + (sales ? 0 : 36);
  const photos = d.images.slice(0, 4),
    n = photos.length;
  const split = square && n === 1 && [1, 7].includes(plate);
  const side = split ? 1550 : story ? 1380 : square ? 1080 : 1170;
  const offset = split ? Math.round(footer - 114 - side * base) : story ? 0 : Math.min(0, Math.round(footer - 114 - side * base));
  const floor = Math.round(offset + side * base),
    cx = split ? 780 : 540 + ((center - 540) * side) / 1080;
  const badge = d.badge || (kind === "bundle" ? "باقة" : "");
  const lines = detailRows(d.detail);
  const compact = lines.length === 2;
  const brand = dark ? "#f6d58e" : ink;
  panel(0, 0, 1080, h, 0, paper);
  image("plate", split ? 0 : (1080 - side) / 2, offset, side, side, "cover", plate);
  if ([1, 7].includes(plate)) panel(0, 0, 1080, footer, 0, split ? "#fff5dc36" : "#fff5dc65");
  let clearance = safeTop + 108;
  if (split) {
    // Keep the type to the left of the product, out of the palm and grass.
    const cy = Math.round(footer * 0.43);
    text("NatureCare", 88, cy - 229, 336, 49, brand, "Wordmark");
    panel(209, cy - 115, 94, 4, 2, ink);
    const title = detailRows(d.headline, 10);
    title.forEach((line, i) => text(line, 52, cy - 92 + (2 - title.length) * 45 + i * 90, 408, 84, ink));
    detailRows(d.detail, 22).forEach((line, i) => text(line, 38, cy + 135 + i * 55, 436, 40, ink, "Arabic"));
  } else {
    const left = badge ? 82 : 392;
    text("NatureCare", left, safeTop, 296, 44, brand, "Wordmark");
    if (badge) {
      panel(649, safeTop + 4, 355, 69, 35, dark ? paper : ink);
      text(badge, 663, safeTop + 7, 327, 35, dark ? ink : paper);
    }
    const heading = safeTop + (square ? 65 : 86);
    text(d.headline, 65, heading, 950, square ? 74 : 88, topInk, d.font === 1 ? "Arabic" : "ArabicBold");
    const first = heading + (square ? 103 : 130);
    lines.forEach((s, i) => text(s, 69, first + i * 49, 942, compact ? 36 : 41, topInk, "Arabic"));
    clearance = first + (compact ? 116 : 68);
  }
  if (split && badge) {
    panel(602, 46, 356, 72, 36, ink);
    text(badge, 617, 49, 326, 37, paper);
  }
  const max = Math.max(0.65, Math.min(1, d.scale ?? 1));
  if (!n) text("صورة المنتج", 230, floor - 185, 620, 48, topInk);
  const gap = n === 2 ? (story ? 448 : 380) : n === 3 ? 304 : 222;
  photos.forEach((src, i) => {
    const distance = i - (n - 1) / 2;
    const x = (n === 1 ? cx : 540) + distance * gap;
    const framed = d.framed?.[i];
    const gift = kind === "gift" && i > 0;
    const y = floor + (n > 1 ? 21 - Math.abs(distance) * 14 : 0);
    const limit = split ? 536 : n === 1 ? 856 : n === 2 ? (story ? 512 : 449) : n === 3 ? 330 : 235;
    const size = Math.min(limit, (y - clearance) / (framed ? 1 : 0.85)) * max * (gift ? 0.8 : 1);
    const w = framed ? Math.min(size, n === 1 ? 555 : gap * 0.93) : size;
    const padding = framed ? 10 : 0;
    if (framed) {
      panel(x - w / 2 - 3, y - w - 3, w + 6, w + 6, 20, ink + "35");
      panel(x - w / 2, y - w, w, w, 18, "#ffffff");
    } else {
      for (const fraction of [0.31, 0.26, 0.2]) panel(x - w * fraction, y - 4, w * 2 * fraction, 9, 5, "#29180b10");
    }
    image(src, x - w / 2 + padding, y - (framed ? w : w * 0.874) + padding, w - 2 * padding, w - 2 * padding);
    if (gift && i === 1) {
      panel(x - 84, y + 19, 168, 54, 24, ink);
      text("هديّة", x - 77, y + 18, 154, 32, paper);
    }
  });
  panel(0, footer, 1080, h - footer, 0, paper);
  const y = footer + (square ? 11 : story ? 42 : 22);
  text(d.price || d.cta, 520, y, 502, 66, ink);
  if (sales) {
    text(d.previous, 546, y + 99, 450, 39, ink, "Arabic", true);
    text(d.saving, 54, y + 99, 407, 37, ink);
  }
  if (d.price) {
    panel(58, y + 15, 393, 74, 37, ink);
    text(d.cta, 69, y + 16, 371, 41, paper);
  } else text(d.badge || "NatureCare", 48, y + 17, 405, 41, ink, d.badge ? "ArabicBold" : "Wordmark");
  const info = y + (sales ? 155 : 117);
  text(d.note || d.secondary, 53, info, 974, 32, ink, "Arabic");
  const signY = info + 51;
  if (d.signature || d.logo) {
    if (d.logo) {
      const x = d.signature ? 881 : 509;
      panel(x - 5, signY - 4, 72, 72, 16, "#ffffff");
      image(d.logo, x, signY + 1, 62, 62);
    }
    text(d.signature, 100, signY + 3, d.logo ? 756 : 880, 34, ink);
  }
}

export function scene(d, height) {
  const nodes = [],
    h = height;
  const panel = (x, y, w, b, r, color, outline = 0) => nodes.push({ kind: "panel", x, y, w, h: b, r, color, outline });
  const text = (value, x, y, w, size, color, font = "ArabicBold", strike = false) => {
    if (value) nodes.push({ kind: "text", x, y, w, h: Math.ceil(size * 1.65), size, color, font, value, strike });
  };
  const image = (src, x, y, w, b, fit = "contain", tile = 0) => nodes.push({ kind: "image", src, x, y, w, h: b, fit, tile });
  if (d.direction && !d.background) {
    libraryScene(d, h, { panel, text, image });
    return nodes;
  }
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
    else
      image(
        "scenes",
        0,
        Math.round((split ? footer - 32 : footer - 36) - Math.max(1450, h) * 0.69),
        1080,
        Math.max(1450, h),
        "tile",
        t,
      );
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
  text(d.signature || d.secondary, 82, y + 208, d.logo ? 825 : 916, 35, gold);
  if (d.logo) {
    panel(929, y + 193, 70, 70, 12, cream);
    image(d.logo, 934, y + 198, 60, 60);
  }
  return nodes;
}

// Used for both browser surfaces. Draw only when every image has decoded,
// otherwise an incomplete canvas could look like a valid shareable ad.
export async function paint(canvas, nodes, height, scenes, family = {}, ratio = 1, plates = []) {
  const images = new Map();
  const source = (n) =>
    n.src === "scenes"
      ? scenes
      : n.src === "plate"
        ? plates[n.tile] || "/packages/naturecare-ui/src/studio/plate-" + n.tile + ".webp"
        : n.src;
  await Promise.all([
    document.fonts?.ready,
    ...nodes
      .filter((n) => n.kind === "image")
      .map(async (n) => {
        const url = source(n);
        if (images.has(url)) return;
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.src = url;
        images.set(url, img);
        await img.decode();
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
      const url = source(n);
      const img = images.get(url),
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
        ctx.font =
          (family[n.font] && n.font === "ArabicBold" ? "700 " : "") + size + "px " + (family[n.font] || n.font) + ", sans-serif";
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
