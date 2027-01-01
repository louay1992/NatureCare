// PDF 1.7 writer restricted to A4 statements. Text operators receive only hex
// glyph strings (never the unescaped content of a reference, name or filter).
type Bytes = Uint8Array<ArrayBuffer>;
const ascii = (s: string) => new TextEncoder().encode(s);
const hex = (n: number, len = 4) => n.toString(16).padStart(len, "0");
const join = (chunks: Uint8Array[]) => {
  const result = new Uint8Array(chunks.reduce((s, b) => s + b.length, 0));
  let start = 0;
  for (const chunk of chunks) { result.set(chunk, start); start += chunk.length; }
  return result;
};

export class StatementFile {
  private objects: Bytes[] = [];
  readonly pages = this.register("");
  readonly children: string[] = [];
  register(value: string | Bytes) {
    return this.objects.push(typeof value === "string" ? ascii(value) : value) + " 0 R";
  }
  async stream(input: string | Uint8Array, font = false) {
    const raw = typeof input === "string" ? ascii(input) : new Uint8Array(input);
    let data = raw;
    if (typeof CompressionStream !== "undefined") {
      const compressed = new Blob([raw]).stream().pipeThrough(new CompressionStream("deflate"));
      data = new Uint8Array(await new Response(compressed).arrayBuffer());
    }
    const details = (font ? " /Length1 " + raw.length : "") + (data === raw ? "" : " /Filter /FlateDecode");
    return this.register(join([
      ascii("<< /Length " + data.length + details + " >>\nstream\n"), data, ascii("\nendstream"),
    ]));
  }
  serialize() {
    this.objects[0] = ascii("<< /Type /Pages /Kids [" + this.children.join(" ") + "] /Count " + this.children.length + " >>");
    const root = this.register("<< /Type /Catalog /Lang (ar-SY) /Pages " + this.pages + " >>");
    const header = ascii("%PDF-1.7\n%âãÏÓ\n");
    const parts = [header];
    let offset = header.length;
    let table = "xref\n0 " + (this.objects.length + 1) + "\n0000000000 65535 f \n";
    this.objects.forEach((body, i) => {
      table += String(offset).padStart(10, "0") + " 00000 n \n";
      const open = ascii((i + 1) + " 0 obj\n"), close = ascii("\nendobj\n");
      parts.push(open, body, close);
      offset += open.length + body.length + close.length;
    });
    const trailer = "trailer\n<< /Size " + (this.objects.length + 1) + " /Root " + root + " >>\n";
    parts.push(ascii(table + trailer + "startxref\n" + offset + "\n%%EOF\n"));
    return join(parts);
  }
}

// Read the bundled Noto Sans Arabic TrueType format-4 cmap and horizontal
// advances. Identity-H preserves the glyph IDs. ToUnicode restores searchable
// base letters instead of exposing isolated/initial/medial presentation forms.
export function statementTypeface(raw: Uint8Array, bold: boolean) {
  const data = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const u = (n: number) => data.getUint16(n), s = (n: number) => data.getInt16(n);
  const tables: Record<string, number> = {};
  for (let i = 0; i < u(4); i++) {
    const at = 12 + i * 16;
    tables[String.fromCharCode(...raw.subarray(at, at + 4))] = data.getUint32(at + 8);
  }
  const { head, hhea, hmtx, cmap } = tables;
  let p = 0;
  for (let i = 0; i < u(cmap + 2); i++) {
    const candidate = cmap + data.getUint32(cmap + 8 + 8 * i);
    if (u(candidate) === 4) { p = candidate; break; }
  }
  if (!p || !head || !hhea || !hmtx) throw Error("تعذّر قراءة الخط العربي");
  const units = (n: number) => Math.round(1000 * n / u(head + 18));
  const count = u(p + 6), end = p + 14, start = end + count + 2, offset = start + count, index = offset + count;
  type Glyph = { id: number; width: number; text: string };
  const known = new Map<string, Glyph>();
  const used = new Map<number, Glyph>();
  function glyph(ch: string): Glyph {
    const cached = known.get(ch);
    if (cached) return cached;
    const code = ch.charCodeAt(0);
    let id = 0;
    for (let i = 0; i < count; i += 2) {
      if (code > u(end + i)) continue;
      if (code >= u(start + i)) {
        const range = u(index + i);
        id = range ? u(index + i + range + 2 * (code - u(start + i))) : code;
        if (id) id = (id + s(offset + i)) & 65535;
      }
      break;
    }
    if (id === 0 && ch !== " ") return glyph(" ");
    const width = units(u(hmtx + 4 * Math.min(id, u(hhea + 34) - 1)));
    const record = { id, width, text: [...ch.normalize("NFKC")].reverse().join("") };
    known.set(ch, record);
    used.set(id, record);
    return record;
  }
  async function embed(file: StatementFile) {
    const font = bold ? "/NotoSansArabic-Bold" : "/NotoSansArabic-Regular";
    const sorted = [...used.values()].sort((a,b) => a.id - b.id);
    const widths = sorted.map(g => g.id + " [" + g.width + "]").join(" ");
    const mapping = sorted.map(g => "<" + hex(g.id) + "> <" + [...g.text].map(c => hex(c.charCodeAt(0))).join("") + ">");
    let text = "/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n" +
      "/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n" +
      "/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n";
    for (let i = 0; i < mapping.length; i += 96) {
      const group = mapping.slice(i, i + 96);
      text += group.length + " beginbfchar\n" + group.join("\n") + "\nendbfchar\n";
    }
    text += "endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend";
    const box = [36,38,40,42].map(n => units(s(head + n))).join(" ");
    const descriptor = file.register("<< /Type /FontDescriptor /FontName " + font + " /Flags 4 /FontBBox [" + box +
      "] /ItalicAngle 0 /Ascent " + units(s(hhea + 4)) + " /Descent " + units(s(hhea + 6)) +
      " /CapHeight 700 /StemV " + (bold ? 142 : 92) + " /FontFile2 " + await file.stream(raw,true) + " >>");
    const child = file.register("<< /Type /Font /Subtype /CIDFontType2 /BaseFont " + font +
      " /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor " +
      descriptor + " /CIDToGIDMap /Identity /DW 1000 /W [" + widths + "] >>");
    return file.register("<< /Type /Font /Subtype /Type0 /BaseFont " + font +
      " /Encoding /Identity-H /DescendantFonts [" + child + "] /ToUnicode " + await file.stream(text) + " >>");
  }
  return { glyph, embed };
}

export function cleanLabel(value: string) {
  return value.normalize("NFC").replace(/[\u0640\u064b-\u065f\u0670\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g,"")
    .replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0) & 15)).replace(/٬/g,",").replace(/٪/g,"%")
    .replace(/[−–—]/g,"-").replace(/[•·]/g," · ").replace(/\s+/g," ").trim();
}

const forms = new Map<string,string[]>();
for (let code = 0xfe80; code <= 0xfefc; code++) {
  const c = String.fromCharCode(code), base = c.normalize("NFKC");
  const shapes = forms.get(base) || [];
  shapes.push(c);
  forms.set(base, shapes);
}

// Standard Helvetica and Helvetica-Bold advances (characters 32 through 126),
// in thousandths of an em. Latin identifiers and all numbers stay LTR.
const advances = [
  [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584],
  [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584],
];

const isArabic = /[\u0621-\u064a\u066e-\u06d3]/;
export function textRuns(text: string, bold: number, face: ReturnType<typeof statementTypeface>) {
  const words = cleanLabel(text).match(/[\u0621-\u064a\u066e-\u06d3]+|[^\s\u0621-\u064a\u066e-\u06d3]+/gu) || [];
  if (isArabic.test(text)) words.reverse();
  return words.map(word => {
    if (isArabic.test(word)) {
      const chars: string[] = word.match(/ل[آأإا]|./gu) ?? [];
      const glyphs = chars.map((c,i) => {
        const shapes = forms.get(c) || [c];
        const right = shapes.length >= 2 && forms.get(chars[i-1])?.length === 4;
        const left = shapes.length === 4 && (forms.get(chars[i+1])?.length ?? 0) >= 2;
        return face.glyph(shapes[(left ? 2 : 0) + (right ? 1 : 0)] || c);
      }).reverse();
      return { font: "A" + bold, text: glyphs.map(g => hex(g.id)).join(""), width: glyphs.reduce((n,g) => n + g.width,0) / 1000 };
    }
    const codes = [...word.replace(/[^\x20-\x7e·]/gu,"-")].map(c => c.charCodeAt(0));
    return { font: "L" + bold, text: codes.map(n => hex(n,2)).join(""), width: codes.reduce((n,c) => n + (advances[bold][c-32] || 278),0) / 1000 };
  });
}
