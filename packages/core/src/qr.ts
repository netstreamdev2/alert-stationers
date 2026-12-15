/**
 * QR codes drawn the same way on the website (SVG), in the app (react-native-svg) and in PDFs:
 * one SVG path of the dark modules, on a square grid `size` modules wide. Pure JavaScript, no
 * canvas, so it runs on servers and phones alike (@alert/core/qr).
 */
import QRCode from "qrcode";

export interface QrPath {
  /** Modules per side, without the quiet zone. */
  size: number;
  /** The dark modules as one path, one unit per module. */
  d: string;
  /** Each dark module, for renderers that draw rectangles (PDFs). */
  cells: [x: number, y: number][];
}

/** Medium error correction: still reads with a scuffed screen or a crease in the paper. */
export function qrPath(text: string): QrPath {
  const { modules } = QRCode.create(text, { errorCorrectionLevel: "M" });
  const size = modules.size;
  const cells: [number, number][] = [];
  let d = "";
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (modules.get(y, x)) {
        cells.push([x, y]);
        d += `M${x} ${y}h1v1h-1z`;
      }
    }
  }
  return { size, d, cells };
}
