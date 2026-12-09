import "server-only";

type ImageKind = "png" | "jpeg" | "gif" | "webp" | "ico";
export const MIME: Record<ImageKind, string> = { png: "image/png", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", ico: "image/x-icon" };

export function sniff(b: Uint8Array): { kind: ImageKind; width: number; height: number } | null {
  const u16 = (i: number) => b[i] | (b[i + 1] << 8), be16 = (i: number) => (b[i] << 8) | b[i + 1];
  const be32 = (i: number) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
  const ascii = (i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n));
  if (b.length < 26) return null;
  if (b[0] === 0x89 && ascii(1, 3) === "PNG" && ascii(12, 4) === "IHDR") return { kind: "png", width: be32(16), height: be32(20) };
  if (ascii(0, 4) === "GIF8") return { kind: "gif", width: u16(6), height: u16(8) };
  if (ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP") {
    const f = ascii(12, 4);
    if (f === "VP8 " && b.length >= 30) return { kind: "webp", width: u16(26) & 0x3fff, height: u16(28) & 0x3fff };
    if (f === "VP8L" && b.length >= 25) { const v = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24); return { kind: "webp", width: (v & 0x3fff) + 1, height: ((v >> 14) & 0x3fff) + 1 }; }
    if (f === "VP8X" && b.length >= 30) return { kind: "webp", width: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)), height: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)) };
    return null;
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { kind: "jpeg", width: be16(i + 7), height: be16(i + 5) };
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
      i += 2 + be16(i + 2);
    }
    return null;
  }
  if (b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0) {
    const n = u16(4); let w = 0, h = 0;
    for (let k = 0; k < Math.min(n, 32) && 6 + k * 16 + 1 < b.length; k++) { const ww = b[6 + k * 16] || 256, hh = b[7 + k * 16] || 256; if (ww * hh > w * h) { w = ww; h = hh; } }
    return n ? { kind: "ico", width: w, height: h } : null;
  }
  return null;
}
