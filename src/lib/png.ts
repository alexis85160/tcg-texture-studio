/**
 * Phase 15 : compression intelligente des PNG, sans perte.
 * - Choisit le plus petit format exact : palette (≤ 256 couleurs, avec
 *   transparence), niveaux de gris, RVB sans alpha, ou RVBA.
 * - Choisit le meilleur filtre PNG pour chaque ligne.
 * - Compresse au niveau maximal (deflate 9).
 * Les pixels restent strictement identiques.
 */
import { unzlibSync, zlibSync } from "fflate";

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes: Uint8Array, start: number, end: number) {
  let c = 0xffffffff;
  for (let i = start; i < end; i++) c = CRC[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array) {
  const out = new Uint8Array(12 + data.length);
  const v = new DataView(out.buffer);
  v.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  v.setUint32(8 + data.length, crc32(out, 4, 8 + data.length));
  return out;
}

export type PngKind = "palette" | "gray" | "gray-alpha" | "rgb" | "rgba";

interface Plan {
  kind: PngKind;
  bpp: number;
  colorType: number;
  palette?: Uint32Array;
  index?: Map<number, number>;
}

function plan(d: Uint8ClampedArray): Plan {
  let opaque = true;
  let gray = true;
  const colors = new Map<number, number>();
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2], a = d[i + 3];
    if (a !== 255) opaque = false;
    if (r !== g || g !== b) gray = false;
    if (colors.size <= 256) {
      const key = ((r << 24) | (g << 16) | (b << 8) | a) >>> 0;
      if (!colors.has(key)) colors.set(key, colors.size);
    }
  }
  if (colors.size <= 256) {
    // Couleurs transparentes d'abord : le bloc tRNS est plus court.
    const pal = [...colors.keys()].sort((x, y) => (x & 255) - (y & 255));
    const index = new Map(pal.map((c, i) => [c, i]));
    return { kind: "palette", bpp: 1, colorType: 3, palette: Uint32Array.from(pal), index };
  }
  if (gray && opaque) return { kind: "gray", bpp: 1, colorType: 0 };
  if (gray) return { kind: "gray-alpha", bpp: 2, colorType: 4 };
  if (opaque) return { kind: "rgb", bpp: 3, colorType: 2 };
  return { kind: "rgba", bpp: 4, colorType: 6 };
}

function paeth(a: number, b: number, c: number) {
  const p = a + b - c;
  const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

/** Encode l'image en PNG le plus petit possible, sans perte. */
export function encodePng(img: { width: number; height: number; data: Uint8ClampedArray }): { bytes: Uint8Array; kind: PngKind } {
  const { width: w, height: h, data: d } = img;
  const p = plan(d);
  const stride = w * p.bpp;
  const raw = new Uint8Array(h * stride);
  for (let i = 0, o = 0; i < d.length; i += 4) {
    switch (p.kind) {
      case "palette":
        raw[o++] = p.index!.get(((d[i] << 24) | (d[i + 1] << 16) | (d[i + 2] << 8) | d[i + 3]) >>> 0)!;
        break;
      case "gray":
        raw[o++] = d[i];
        break;
      case "gray-alpha":
        raw[o++] = d[i];
        raw[o++] = d[i + 3];
        break;
      case "rgb":
        raw[o++] = d[i];
        raw[o++] = d[i + 1];
        raw[o++] = d[i + 2];
        break;
      default:
        raw[o++] = d[i];
        raw[o++] = d[i + 1];
        raw[o++] = d[i + 2];
        raw[o++] = d[i + 3];
    }
  }
  // Filtres : pas de filtre pour une palette (recommandé), sinon le meilleur par ligne.
  const out = new Uint8Array(h * (stride + 1));
  const cand = Array.from({ length: 5 }, () => new Uint8Array(stride));
  const bpp = p.bpp;
  for (let y = 0; y < h; y++) {
    const row = y * stride;
    const prev = y > 0 ? row - stride : -1;
    let best = 0;
    if (p.kind === "palette") {
      cand[0].set(raw.subarray(row, row + stride));
    } else {
      let bestSum = Infinity;
      for (let f = 0; f < 5; f++) {
        const c = cand[f];
        let sum = 0;
        for (let x = 0; x < stride; x++) {
          const v = raw[row + x];
          const a = x >= bpp ? raw[row + x - bpp] : 0;
          const b = prev >= 0 ? raw[prev + x] : 0;
          const cc = prev >= 0 && x >= bpp ? raw[prev + x - bpp] : 0;
          const r = f === 0 ? v : f === 1 ? v - a : f === 2 ? v - b : f === 3 ? v - ((a + b) >> 1) : v - paeth(a, b, cc);
          c[x] = r;
          const s = r & 255;
          sum += s < 128 ? s : 256 - s;
          if (sum >= bestSum) break;
        }
        if (sum < bestSum) {
          bestSum = sum;
          best = f;
        }
      }
    }
    out[y * (stride + 1)] = best;
    out.set(cand[best], y * (stride + 1) + 1);
  }
  const idat = zlibSync(out, { level: 9, mem: 12 });
  const ihdr = new Uint8Array(13);
  const v = new DataView(ihdr.buffer);
  v.setUint32(0, w);
  v.setUint32(4, h);
  ihdr[8] = 8;
  ihdr[9] = p.colorType;
  const parts: Uint8Array[] = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr)];
  if (p.kind === "palette") {
    const pal = p.palette!;
    const plte = new Uint8Array(pal.length * 3);
    let lastAlpha = -1;
    for (let i = 0; i < pal.length; i++) {
      plte[i * 3] = pal[i] >>> 24;
      plte[i * 3 + 1] = (pal[i] >>> 16) & 255;
      plte[i * 3 + 2] = (pal[i] >>> 8) & 255;
      if ((pal[i] & 255) !== 255) lastAlpha = i;
    }
    parts.push(chunk("PLTE", plte));
    if (lastAlpha >= 0) parts.push(chunk("tRNS", Uint8Array.from(pal.subarray(0, lastAlpha + 1), (c) => c & 255)));
  }
  parts.push(chunk("IDAT", idat), chunk("IEND", new Uint8Array(0)));
  const total = parts.reduce((n, x) => n + x.length, 0);
  const bytes = new Uint8Array(total);
  let o = 0;
  for (const x of parts) {
    bytes.set(x, o);
    o += x.length;
  }
  return { bytes, kind: p.kind };
}

let smart = true;
export function setSmartPng(on: boolean) {
  smart = on;
}
export function smartPngEnabled() {
  return smart;
}

export const PNG_KIND_LABEL: Record<PngKind, string> = {
  palette: "palette",
  gray: "niveaux de gris",
  "gray-alpha": "gris + transparence",
  rgb: "RVB sans transparence",
  rgba: "RVBA",
};

// ---------- lecture exacte (sans passer par un canvas, qui arrondit les pixels semi-transparents) ----------


/** Décode un PNG 8 bits non entrelacé. Renvoie null pour les autres formats (laissés tels quels). */
export function decodePng(bytes: Uint8Array): { width: number; height: number; data: Uint8ClampedArray } | null {
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  if (bytes.length < 33 || sig.some((b, i) => bytes[i] !== b)) return null;
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let o = 8;
  let w = 0, h = 0, depth = 0, ct = 0, interlace = 0;
  let plte: Uint8Array | null = null;
  let trns: Uint8Array | null = null;
  const idat: Uint8Array[] = [];
  while (o + 8 <= bytes.length) {
    const len = v.getUint32(o);
    const type = String.fromCharCode(bytes[o + 4], bytes[o + 5], bytes[o + 6], bytes[o + 7]);
    const data = bytes.subarray(o + 8, o + 8 + len);
    if (type === "IHDR") {
      w = v.getUint32(o + 8);
      h = v.getUint32(o + 12);
      depth = data[8];
      ct = data[9];
      interlace = data[12];
    } else if (type === "PLTE") plte = data;
    else if (type === "tRNS") trns = data;
    else if (type === "IDAT") idat.push(data);
    else if (type === "IEND") break;
    o += 12 + len;
  }
  if (depth !== 8 || interlace !== 0 || ![0, 2, 3, 4, 6].includes(ct)) return null;
  if (ct === 3 && !plte) return null;
  if (trns && ct !== 3) return null; // couleur transparente unique : rare, on laisse le fichier tel quel
  const total = idat.reduce((n, x) => n + x.length, 0);
  const z = new Uint8Array(total);
  let p = 0;
  for (const x of idat) {
    z.set(x, p);
    p += x.length;
  }
  const raw = unzlibSync(z);
  const bpp = ct === 0 || ct === 3 ? 1 : ct === 4 ? 2 : ct === 2 ? 3 : 4;
  const stride = w * bpp;
  if (raw.length < h * (stride + 1)) return null;
  const rows = new Uint8Array(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    const src = y * (stride + 1) + 1;
    const row = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? rows[row + x - bpp] : 0;
      const b = y > 0 ? rows[row - stride + x] : 0;
      const c = y > 0 && x >= bpp ? rows[row - stride + x - bpp] : 0;
      const r = raw[src + x];
      rows[row + x] = (f === 0 ? r : f === 1 ? r + a : f === 2 ? r + b : f === 3 ? r + ((a + b) >> 1) : r + paeth(a, b, c)) & 255;
    }
  }
  const out = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const q = i * 4;
    if (ct === 6) out.set(rows.subarray(q, q + 4), q);
    else if (ct === 2) {
      out[q] = rows[i * 3];
      out[q + 1] = rows[i * 3 + 1];
      out[q + 2] = rows[i * 3 + 2];
      out[q + 3] = 255;
    } else if (ct === 0) {
      out[q] = out[q + 1] = out[q + 2] = rows[i];
      out[q + 3] = 255;
    } else if (ct === 4) {
      out[q] = out[q + 1] = out[q + 2] = rows[i * 2];
      out[q + 3] = rows[i * 2 + 1];
    } else {
      const k = rows[i];
      out[q] = plte![k * 3];
      out[q + 1] = plte![k * 3 + 1];
      out[q + 2] = plte![k * 3 + 2];
      out[q + 3] = trns && k < trns.length ? trns[k] : 255;
    }
  }
  return { width: w, height: h, data: out };
}

export interface OptimizeResult {
  /** Nouveau fichier, ou null s'il n'est pas plus petit (ou format non pris en charge). */
  bytes: Uint8Array | null;
  before: number;
  after: number;
  kind?: PngKind;
  skipped?: "format" | "bigger";
}

/** Recompresse un PNG et vérifie pixel par pixel que l'image est identique. */
export function optimizePng(bytes: Uint8Array): OptimizeResult {
  const img = decodePng(bytes);
  if (!img) return { bytes: null, before: bytes.length, after: bytes.length, skipped: "format" };
  const r = encodePng(img);
  if (r.bytes.length >= bytes.length * 0.98) return { bytes: null, before: bytes.length, after: bytes.length, skipped: "bigger" };
  const check = decodePng(r.bytes);
  if (!check || check.data.length !== img.data.length) throw new Error("vérification");
  for (let i = 0; i < img.data.length; i++) if (check.data[i] !== img.data[i]) throw new Error("vérification");
  return { bytes: r.bytes, before: bytes.length, after: r.bytes.length, kind: r.kind };
}
