// The matrix of a QR code for the share cards (QrCode in the kit draws it). Medium error correction: a link of her store
// stays small (version 3 or 4) and still reads with a smudge or a crease on a printed card.
import makeQr from "qrcode-generator";

export function qrMatrix(text: string): boolean[][] {
  const code = makeQr(0, "M");
  code.addData(text, "Byte");
  code.make();
  const n = code.getModuleCount();
  return Array.from({ length: n }, (_, y) => Array.from({ length: n }, (_, x) => code.isDark(y, x)));
}
