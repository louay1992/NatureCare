// A QR code drawn as one SVG path (QrCode): every dark module is a square, merged along its row so the path stays short.
// The matrix comes from the app (the marketer app encodes with qrcode-generator), so the kit itself needs no library.

/** The path of the dark modules of `matrix` (rows of booleans), one unit per module, offset by `quiet` modules. */
export function qrPath(matrix: readonly (readonly boolean[])[], quiet = 0) {
  let d = "";
  matrix.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      if (!row[x]) { x += 1; continue; }
      const start = x;
      while (x < row.length && row[x]) x += 1;
      d += `M${start + quiet} ${y + quiet}h${x - start}v1h${start - x}z`;
    }
  });
  return d;
}
