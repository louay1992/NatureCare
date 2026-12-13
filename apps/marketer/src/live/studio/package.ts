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
    const name = te.encode(f.name);
    let z = 0xffffffff;
    // Keep at most one slice in JS memory. Let input and painting run during larger exports.
    const block = 256 * 1024;
    let deadline = performance.now() + 8;
    for (let start = 0; start < f.size; start += block) {
      const chunk = new Uint8Array(await f.slice(start, start + block).arrayBuffer());
      for (let i = 0; i < chunk.length; i++) z = crc[(z ^ chunk[i]) & 255] ^ (z >>> 8);
      if (start + block < f.size && performance.now() >= deadline) {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        deadline = performance.now() + 8;
      }
    }
    let common = bytes([20], [0], [0], [time], [date], [z ^ 0xffffffff, 4], [f.size, 4], [f.size, 4], [name.length], [0]);
    let local = bytes([0x04034b50, 4]),
      central = bytes([0x02014b50, 4], [20]),
      end = bytes([0], [0], [0], [0, 4], [total, 4]);
    parts.push(local, common, name, f);
    index.push(central, common, end, name);
    total += 30 + name.length + f.size;
    totalIndex += 46 + name.length;
  }
  let last = bytes([0x06054b50, 4], [0], [0], [inputs.length], [inputs.length], [totalIndex, 4], [total, 4], [0]);
  return new File([...parts, ...index, last], "NatureCare-Plus.zip", { type: "application/zip" });
}
