// PNGs are already compressed. STORE them in a standard ZIP so mobile
// browsers need a single download permission for the three sizes and copy.
export async function designPackage(files: File[], caption: string) {
  let te = new TextEncoder(),
    inputs = [...files, new File([te.encode("\ufeff" + caption)], "NatureCare-caption.txt")],
    parts = [],
    index = [],
    total = 0,
    totalIndex = 0;
  let crc = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let z = n;
    for (let j = 0; j < 8; j++) z = (z >>> 1) ^ (z & 1 ? 0xedb88320 : 0);
    crc[n] = z;
  }
  const bytes = (...arr: [number, number?][]) => {
    const a = [];
    for (let [n, len = 2] of arr) for (let k = 0; k < len; k++) a.push((n >>> (k * 8)) & 255);
    return new Uint8Array(a);
  };
  const day = new Date(),
    date = (day.getFullYear() - 1980) * 512 + (day.getMonth() + 1) * 32 + day.getDate(),
    time = day.getHours() * 2048 + day.getMinutes() * 32 + Math.floor(day.getSeconds() / 2);
  for (let f of inputs) {
    let bin = new Uint8Array(await f.arrayBuffer()),
      name = te.encode(f.name),
      z = 0xffffffff;
    for (let v of bin) z = crc[(z ^ v) & 255] ^ (z >>> 8);
    let common = bytes([20], [0], [0], [time], [date], [z ^ 0xffffffff, 4], [bin.length, 4], [bin.length, 4], [name.length], [0]);
    let local = bytes([0x04034b50, 4]),
      central = bytes([0x02014b50, 4], [20]),
      end = bytes([0], [0], [0], [0, 4], [total, 4]);
    parts.push(local, common, name, bin);
    index.push(central, common, end, name);
    total += 30 + name.length + bin.length;
    totalIndex += 46 + name.length;
  }
  let last = bytes([0x06054b50, 4], [0], [0], [inputs.length], [inputs.length], [totalIndex, 4], [total, 4], [0]);
  return new File([...parts, ...index, last], "NatureCare-Plus.zip", { type: "application/zip" });
}
