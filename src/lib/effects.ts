/**
 * Phase 7 : effets en 1 clic. Tout est calculé sur place (aucun service).
 *
 * Chaque effet reçoit l'image source et rend un calque : soit une version
 * transformée de l'image (or, pixel…), soit un calque de surface à fondre
 * par-dessus (rayures, poussière, reflets…).
 */

export type ParamValue = number | string | boolean;

export interface Param {
  key: string;
  name: string;
  type?: "range" | "color" | "check";
  min?: number;
  max?: number;
  step?: number;
  def: ParamValue;
  unit?: string;
}

export interface EffectOutput {
  canvas: HTMLCanvasElement;
  blend: GlobalCompositeOperation;
  opacity: number;
}

export type Group = "Brillants" | "Métaux" | "Matières" | "Vieillissement" | "Styles";

export interface Effect {
  id: string;
  name: string;
  group: Group;
  desc: string;
  params: Param[];
  run: (src: HTMLCanvasElement, p: Record<string, ParamValue>, seed: number) => EffectOutput;
}

export const GROUPS: Group[] = ["Brillants", "Métaux", "Matières", "Vieillissement", "Styles"];

// ---------- outils ----------

function canvas(w: number, h: number) {
  // Dans un worker (phase 14), pas de DOM : on dessine sur un OffscreenCanvas.
  const c = (typeof document === "undefined" ? new OffscreenCanvas(1, 1) : document.createElement("canvas")) as HTMLCanvasElement;
  c.width = Math.max(1, w);
  c.height = Math.max(1, h);
  return c;
}
const ctx = (c: HTMLCanvasElement) => c.getContext("2d", { willReadFrequently: true })!;
const pixels = (c: HTMLCanvasElement) => ctx(c).getImageData(0, 0, c.width, c.height);
const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);
const num = (p: Record<string, ParamValue>, k: string) => Number(p[k]);

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

function hex(c: string): [number, number, number] {
  const n = parseInt(c.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Luminance 0–1 de chaque pixel. */
function luminance(d: ImageData) {
  const n = d.width * d.height;
  const L = new Float32Array(n);
  const a = d.data;
  for (let i = 0; i < n; i++) L[i] = (a[i * 4] * 0.299 + a[i * 4 + 1] * 0.587 + a[i * 4 + 2] * 0.114) / 255;
  return L;
}

/** Bruit doux (plusieurs octaves), valeurs 0–1. `scale` = taille des motifs en pixels. */
function noise(w: number, h: number, scale: number, seed: number, octaves = 4): Float32Array {
  const out = canvas(w, h);
  const g = ctx(out);
  g.fillStyle = "#808080";
  g.fillRect(0, 0, w, h);
  const r = rng(seed);
  let amp = 0.5;
  for (let o = 0; o < octaves; o++) {
    const s = Math.max(1, scale / 2 ** o);
    const cw = Math.max(2, Math.ceil(w / s) + 1);
    const ch = Math.max(2, Math.ceil(h / s) + 1);
    const small = canvas(cw, ch);
    const sd = ctx(small).createImageData(cw, ch);
    for (let i = 0; i < cw * ch; i++) {
      const v = Math.round(r() * 255);
      sd.data[i * 4] = sd.data[i * 4 + 1] = sd.data[i * 4 + 2] = v;
      sd.data[i * 4 + 3] = 255;
    }
    ctx(small).putImageData(sd, 0, 0);
    g.globalAlpha = amp;
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = "high";
    g.drawImage(small, 0, 0, cw * s, ch * s);
    amp *= 0.55;
  }
  g.globalAlpha = 1;
  const d = pixels(out).data;
  const N = new Float32Array(w * h);
  let lo = 1, hi = 0;
  for (let i = 0; i < w * h; i++) {
    const v = d[i * 4] / 255;
    N[i] = v;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const k = hi > lo ? 1 / (hi - lo) : 1;
  for (let i = 0; i < N.length; i++) N[i] = (N[i] - lo) * k;
  return N;
}

/** Contours (Sobel) 0–1. */
function edges(L: Float32Array, w: number, h: number) {
  const E = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gx = -L[i - w - 1] - 2 * L[i - 1] - L[i + w - 1] + L[i - w + 1] + 2 * L[i + 1] + L[i + w + 1];
      const gy = -L[i - w - 1] - 2 * L[i - w] - L[i - w + 1] + L[i + w - 1] + 2 * L[i + w] + L[i + w + 1];
      E[i] = Math.min(1, Math.hypot(gx, gy));
    }
  return E;
}

/** Copie floutée. */
function blurred(src: HTMLCanvasElement, r: number) {
  const c = canvas(src.width, src.height);
  const g = ctx(c);
  g.filter = `blur(${r}px)`;
  g.drawImage(src, 0, 0);
  return c;
}

/** Remplace les couleurs selon la luminance (dégradé de couleurs). */
function gradientMap(src: HTMLCanvasElement, stops: [number, string][], amount = 1, shade?: (L: Float32Array, i: number, x: number, y: number) => number) {
  const d = pixels(src);
  const L = luminance(d);
  const cols = stops.map(([t, c]) => [t, ...hex(c)] as [number, number, number, number]);
  const lut = new Uint8ClampedArray(256 * 3);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let k = 0;
    while (k < cols.length - 2 && t > cols[k + 1][0]) k++;
    const a = cols[k], b = cols[k + 1];
    const f = b[0] > a[0] ? Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0]))) : 0;
    for (let j = 0; j < 3; j++) lut[i * 3 + j] = a[j + 1] + (b[j + 1] - a[j + 1]) * f;
  }
  const w = src.width;
  const p = d.data;
  for (let i = 0; i < L.length; i++) {
    let l = L[i];
    if (shade) l = Math.min(1, Math.max(0, shade(L, i, i % w, (i / w) | 0)));
    const q = Math.round(l * 255) * 3;
    p[i * 4] = p[i * 4] + (lut[q] - p[i * 4]) * amount;
    p[i * 4 + 1] = p[i * 4 + 1] + (lut[q + 1] - p[i * 4 + 1]) * amount;
    p[i * 4 + 2] = p[i * 4 + 2] + (lut[q + 2] - p[i * 4 + 2]) * amount;
  }
  const out = canvas(src.width, src.height);
  ctx(out).putImageData(d, 0, 0);
  return out;
}

/** Calque de la taille de l'image, rempli pixel par pixel. */
function paint(w: number, h: number, f: (x: number, y: number, i: number, o: Uint8ClampedArray) => void) {
  const c = canvas(w, h);
  const d = ctx(c).createImageData(w, h);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) f(x, y, i, d.data);
  ctx(c).putImageData(d, 0, 0);
  return c;
}

/** Garde la transparence de la source sur le résultat. */
function keepAlpha(out: HTMLCanvasElement, src: HTMLCanvasElement) {
  const g = ctx(out);
  g.globalCompositeOperation = "destination-in";
  g.drawImage(src, 0, 0);
  g.globalCompositeOperation = "source-over";
  return out;
}

function hsl2rgb(h: number, s: number, l: number): [number, number, number] {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h * 12) % 12;
    return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
  };
  return [f(0), f(8), f(4)];
}

/** Relief (lumière en haut à gauche) à partir de la luminance, -1 à 1. */
function relief(L: Float32Array, w: number, h: number, depth = 4) {
  const R = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      R[i] = Math.max(-1, Math.min(1, (L[i - w - 1] - L[i + w + 1]) * depth));
    }
  return R;
}

const out = (canvas: HTMLCanvasElement, blend: GlobalCompositeOperation = "source-over", opacity = 1): EffectOutput => ({ canvas, blend, opacity });
const amountParam: Param = { key: "amount", name: "Intensité", min: 0, max: 100, def: 80, unit: " %" };

// ---------- effets ----------

export const EFFECTS: Effect[] = [
  // Brillants
  {
    id: "holo",
    name: "Holographique",
    group: "Brillants",
    desc: "Arc-en-ciel qui suit les reliefs, comme une carte holo.",
    params: [{ ...amountParam, def: 55 }, { key: "scale", name: "Largeur des bandes", min: 10, max: 200, def: 60, unit: " %" }, { key: "angle", name: "Angle", min: 0, max: 180, def: 35, unit: "°" }],
    run(src, p, seed) {
      const { width: w, height: h } = src;
      const L = luminance(pixels(src));
      const N = noise(w, h, Math.max(w, h) / 6, seed, 3);
      const a = (num(p, "angle") * Math.PI) / 180;
      const per = (Math.max(w, h) * num(p, "scale")) / 100 / 2;
      const c = paint(w, h, (x, y, i, o) => {
        const t = (x * Math.cos(a) + y * Math.sin(a)) / per + N[i] * 0.6 + L[i] * 0.5;
        const [r, g, b] = hsl2rgb(t - Math.floor(t), 0.75, 0.62);
        o[i * 4] = r;
        o[i * 4 + 1] = g;
        o[i * 4 + 2] = b;
        o[i * 4 + 3] = 255;
      });
      return out(keepAlpha(c, src), "overlay", num(p, "amount") / 100);
    },
  },
  {
    id: "foil",
    name: "Foil",
    group: "Brillants",
    desc: "Reflet métallisé argent, rose et bleu, qui accroche la lumière.",
    params: [amountParam, { key: "angle", name: "Angle", min: 0, max: 180, def: 120, unit: "°" }],
    run(src, p) {
      const { width: w, height: h } = src;
      const c = canvas(w, h);
      const g = ctx(c);
      const a = (num(p, "angle") * Math.PI) / 180;
      const R = Math.hypot(w, h) / 2;
      const gr = g.createLinearGradient(w / 2 - Math.cos(a) * R, h / 2 - Math.sin(a) * R, w / 2 + Math.cos(a) * R, h / 2 + Math.sin(a) * R);
      ["#202030", "#f0f4ff", "#ff9ee6", "#304060", "#a0f0ff", "#ffffff", "#3a2850", "#ffe9a8", "#202030"].forEach((col, i, arr) => gr.addColorStop(i / (arr.length - 1), col));
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
      return out(keepAlpha(c, src), "soft-light", num(p, "amount") / 100);
    },
  },
  {
    id: "glitter",
    name: "Paillettes",
    group: "Brillants",
    desc: "Petites paillettes et étoiles scintillantes.",
    params: [{ key: "density", name: "Densité", min: 5, max: 100, def: 45, unit: " %" }, { key: "size", name: "Taille", min: 1, max: 20, def: 9 }, { key: "color", name: "Couleur", type: "color", def: "#fff6d0" }],
    run(src, p, seed) {
      const { width: w, height: h } = src;
      const c = canvas(w, h);
      const g = ctx(c);
      const r = rng(seed);
      const k = Math.max(w, h) / 1024;
      const count = Math.round(((w * h) / 2500) * (num(p, "density") / 100) * 3);
      const col = String(p.color);
      for (let i = 0; i < count; i++) {
        const x = r() * w, y = r() * h;
        const s = (0.4 + r() * r() * 1.6) * num(p, "size") * k;
        g.globalAlpha = 0.35 + r() * 0.65;
        g.fillStyle = col;
        g.beginPath();
        g.arc(x, y, s * 0.35, 0, Math.PI * 2);
        g.fill();
        if (r() < 0.18) {
          g.strokeStyle = col;
          g.lineWidth = Math.max(1, s * 0.12);
          g.beginPath();
          g.moveTo(x - s * 1.6, y);
          g.lineTo(x + s * 1.6, y);
          g.moveTo(x, y - s * 1.6);
          g.lineTo(x, y + s * 1.6);
          g.stroke();
        }
      }
      g.globalAlpha = 1;
      return out(keepAlpha(c, src), "screen", 1);
    },
  },
  // Métaux
  ...(
    [
      ["gold", "Or", "Doré brillant, avec reflets chauds.", ["#2b1600", "#7a4a06", "#c8901a", "#ffe08a", "#fff8e0"]],
      ["silver", "Argent", "Argent poli, froid et lumineux.", ["#15171c", "#4c525e", "#a3abb8", "#e6ebf2", "#ffffff"]],
      ["bronze", "Bronze", "Bronze patiné aux reflets cuivrés.", ["#1a0b03", "#5a2a0e", "#a8622c", "#e0a370", "#fff0dc"]],
      ["rosegold", "Or rose", "Or rose doux et élégant.", ["#2a1012", "#7d3f42", "#c98478", "#f3c3b2", "#fff3ee"]],
    ] as const
  ).map(
    ([id, name, desc, stops]): Effect => ({
      id,
      name,
      group: "Métaux",
      desc,
      params: [amountParam, { key: "shine", name: "Brillance", min: 0, max: 100, def: 60, unit: " %" }],
      run(src, p) {
        const { width: w, height: h } = src;
        const L = luminance(pixels(src));
        const Rl = relief(L, w, h, 6);
        const shine = num(p, "shine") / 100;
        const c = gradientMap(src, stops.map((col, i) => [i / (stops.length - 1), col] as [number, string]), num(p, "amount") / 100, (l, i, x, y) => {
          const band = 0.5 + 0.5 * Math.sin(((x + y) / Math.max(w, h)) * Math.PI * 3);
          return l[i] * (1 - shine * 0.35) + band * shine * 0.35 + Rl[i] * 0.25;
        });
        return out(keepAlpha(c, src));
      },
    }),
  ),
  {
    id: "chrome",
    name: "Chrome",
    group: "Métaux",
    desc: "Miroir chromé qui reflète un ciel et un sol.",
    params: [amountParam, { key: "bands", name: "Reflets", min: 1, max: 6, def: 2 }],
    run(src, p) {
      const { width: w, height: h } = src;
      const L = luminance(pixels(src));
      const Rl = relief(L, w, h, 8);
      const bands = num(p, "bands");
      const c = gradientMap(
        src,
        [
          [0, "#0b0e14"],
          [0.3, "#3d4656"],
          [0.55, "#b9c6da"],
          [0.62, "#f6f9ff"],
          [0.7, "#6b6458"],
          [1, "#ffffff"],
        ],
        num(p, "amount") / 100,
        (l, i, _x, y) => {
          const v = y / h + l[i] * 0.25 + Rl[i] * 0.2;
          return 0.5 + 0.5 * Math.sin(v * bands * Math.PI * 2 - Math.PI / 2);
        },
      );
      return out(keepAlpha(c, src));
    },
  },
  {
    id: "brushed",
    name: "Métal brossé",
    group: "Métaux",
    desc: "Fines stries horizontales de métal brossé.",
    params: [amountParam, { key: "length", name: "Longueur des stries", min: 10, max: 300, def: 120 }],
    run(src, p, seed) {
      const { width: w, height: h } = src;
      const r = rng(seed);
      const len = num(p, "length") * (Math.max(w, h) / 1024);
      const rows = new Float32Array(h).map(() => r());
      const c = paint(w, h, (x, y, i, o) => {
        const v = rows[y] * 0.7 + 0.3 * Math.sin((x / len + rows[(y * 7) % h] * 10) * Math.PI);
        const g = 110 + v * 120;
        o[i * 4] = o[i * 4 + 1] = o[i * 4 + 2] = g;
        o[i * 4 + 3] = 255;
      });
      const b = canvas(w, h);
      const bg = ctx(b);
      bg.filter = `blur(${Math.max(0.5, len / 60)}px)`;
      bg.drawImage(c, 0, 0);
      return out(keepAlpha(b, src), "overlay", num(p, "amount") / 100);
    },
  },
  // Matières
  {
    id: "plastic",
    name: "Plastique brillant",
    group: "Matières",
    desc: "Reflets lisses et bombés, comme un emballage plastique.",
    params: [amountParam, { key: "depth", name: "Relief", min: 1, max: 20, def: 8 }],
    run(src, p) {
      const { width: w, height: h } = src;
      const soft = blurred(src, Math.max(2, Math.max(w, h) / 200));
      const L = luminance(pixels(soft));
      const Rl = relief(L, w, h, num(p, "depth"));
      const c = paint(w, h, (x, y, i, o) => {
        const spec = Math.pow(Math.max(0, Rl[i]), 2) * 255;
        const sheen = Math.max(0, 1 - Math.abs((x / w - y / h) * 3 - 0.6)) * 70;
        const v = clamp(spec + sheen);
        o[i * 4] = o[i * 4 + 1] = o[i * 4 + 2] = 255;
        o[i * 4 + 3] = v;
      });
      return out(keepAlpha(c, src), "screen", num(p, "amount") / 100);
    },
  },
  {
    id: "cardboard",
    name: "Carton",
    group: "Matières",
    desc: "Carton brun avec fibres, encre légèrement absorbée.",
    params: [amountParam, { key: "fibers", name: "Fibres", min: 0, max: 100, def: 60, unit: " %" }],
    run(src, p, seed) {
      const { width: w, height: h } = src;
      const N = noise(w, h, 3, seed, 2);
      const M = noise(w, h, Math.max(w, h) / 8, seed + 1, 3);
      const fib = num(p, "fibers") / 100;
      const c = paint(w, h, (_x, _y, i, o) => {
        const v = 0.75 + (N[i] - 0.5) * 0.35 * fib + (M[i] - 0.5) * 0.15;
        o[i * 4] = clamp(196 * v);
        o[i * 4 + 1] = clamp(158 * v);
        o[i * 4 + 2] = clamp(112 * v);
        o[i * 4 + 3] = 255;
      });
      return out(keepAlpha(c, src), "multiply", num(p, "amount") / 100);
    },
  },
  {
    id: "paper",
    name: "Papier",
    group: "Matières",
    desc: "Grain de papier et couleurs un peu passées.",
    params: [amountParam],
    run(src, p, seed) {
      const { width: w, height: h } = src;
      const N = noise(w, h, 2, seed, 2);
      const M = noise(w, h, Math.max(w, h) / 5, seed + 3, 3);
      const c = paint(w, h, (_x, _y, i, o) => {
        const v = 128 + (N[i] - 0.5) * 70 + (M[i] - 0.5) * 30;
        o[i * 4] = clamp(v + 6);
        o[i * 4 + 1] = clamp(v + 3);
        o[i * 4 + 2] = clamp(v - 6);
        o[i * 4 + 3] = 255;
      });
      return out(keepAlpha(c, src), "overlay", num(p, "amount") / 100);
    },
  },
  {
    id: "fabric",
    name: "Tissu",
    group: "Matières",
    desc: "Trame tissée, comme un tapis de jeu.",
    params: [amountParam, { key: "size", name: "Taille de la trame", min: 2, max: 20, def: 5 }],
    run(src, p, seed) {
      const { width: w, height: h } = src;
      const s = num(p, "size") * (Math.max(w, h) / 1024);
      const N = noise(w, h, 2, seed, 1);
      const c = paint(w, h, (x, y, i, o) => {
        const a = Math.sin((x / s) * Math.PI), b = Math.sin((y / s) * Math.PI);
        const v = 128 + (((Math.floor(x / s) + Math.floor(y / s)) & 1 ? a : b) * 45) + (N[i] - 0.5) * 30;
        o[i * 4] = o[i * 4 + 1] = o[i * 4 + 2] = clamp(v);
        o[i * 4 + 3] = 255;
      });
      return out(keepAlpha(c, src), "overlay", num(p, "amount") / 100);
    },
  },
  // Vieillissement
  {
    id: "worn",
    name: "Usé",
    group: "Vieillissement",
    desc: "Peinture écaillée sur les bords et par endroits, couleurs passées.",
    params: [{ ...amountParam, def: 45 }, { key: "edges", name: "Usure des bords", min: 0, max: 100, def: 60, unit: " %" }, { key: "under", name: "Dessous", type: "color", def: "#e8dcc4" }],
    run(src, p, seed) {
      const { width: w, height: h } = src;
      const N = noise(w, h, Math.max(w, h) / 30, seed, 5);
      const a = num(p, "amount") / 100;
      const ed = num(p, "edges") / 100;
      const [ur, ug, ub] = hex(String(p.under));
      const m = Math.min(w, h);
      const c = paint(w, h, (x, y, i, o) => {
        const edge = 1 - Math.min(x, y, w - 1 - x, h - 1 - y) / (m * 0.12);
        const t = N[i] + Math.max(0, edge) * ed * 0.6;
        const chip = t > 1 - a * 0.45 ? 1 : 0;
        o[i * 4] = ur;
        o[i * 4 + 1] = ug;
        o[i * 4 + 2] = ub;
        o[i * 4 + 3] = chip ? 255 : clamp((N[i] - 0.4) * a * 120);
      });
      return out(keepAlpha(c, src));
    },
  },
  {
    id: "scratches",
    name: "Rayures",
    group: "Vieillissement",
    desc: "Fines rayures claires dans tous les sens.",
    params: [{ key: "count", name: "Nombre", min: 5, max: 400, def: 90 }, { key: "amount", name: "Visibilité", min: 0, max: 100, def: 70, unit: " %" }],
    run(src, p, seed) {
      const { width: w, height: h } = src;
      const c = canvas(w, h);
      const g = ctx(c);
      const r = rng(seed);
      const k = Math.max(w, h) / 1024;
      g.lineCap = "round";
      for (let i = 0; i < num(p, "count"); i++) {
        const x = r() * w, y = r() * h;
        const len = (20 + r() * r() * 260) * k;
        const a = r() * Math.PI;
        g.strokeStyle = `rgba(255,255,255,${0.25 + r() * 0.6})`;
        g.lineWidth = (0.4 + r() * 1.4) * k;
        g.beginPath();
        g.moveTo(x, y);
        g.quadraticCurveTo(x + Math.cos(a) * len * 0.5 + (r() - 0.5) * 12 * k, y + Math.sin(a) * len * 0.5 + (r() - 0.5) * 12 * k, x + Math.cos(a) * len, y + Math.sin(a) * len);
        g.stroke();
      }
      return out(keepAlpha(c, src), "screen", num(p, "amount") / 100);
    },
  },
  {
    id: "dust",
    name: "Poussière",
    group: "Vieillissement",
    desc: "Voile de poussière et petits grains.",
    params: [amountParam, { key: "specks", name: "Grains", min: 0, max: 100, def: 50, unit: " %" }],
    run(src, p, seed) {
      const { width: w, height: h } = src;
      const N = noise(w, h, Math.max(w, h) / 6, seed, 4);
      const r = rng(seed + 9);
      const sp = num(p, "specks") / 100;
      const c = paint(w, h, (_x, _y, i, o) => {
        const speck = r() < 0.004 * sp ? 160 : 0;
        o[i * 4] = 205;
        o[i * 4 + 1] = 198;
        o[i * 4 + 2] = 185;
        o[i * 4 + 3] = clamp(Math.pow(N[i], 1.6) * 190 + speck);
      });
      return out(keepAlpha(c, src), "source-over", num(p, "amount") / 100);
    },
  },
  {
    id: "burnt",
    name: "Brûlé",
    group: "Vieillissement",
    desc: "Bords carbonisés avec une lueur orangée.",
    params: [amountParam, { key: "size", name: "Étendue", min: 5, max: 60, def: 22, unit: " %" }],
    run(src, p, seed) {
      const { width: w, height: h } = src;
      const N = noise(w, h, Math.max(w, h) / 12, seed, 5);
      const m = Math.min(w, h) * (num(p, "size") / 100);
      const a = num(p, "amount") / 100;
      const c = paint(w, h, (x, y, i, o) => {
        const d = Math.min(x, y, w - 1 - x, h - 1 - y) / m + (N[i] - 0.5) * 0.9;
        const t = 1 - Math.min(1, Math.max(0, d));
        // Noir au bord, puis brun, puis une lisière orange.
        const glow = Math.max(0, 1 - Math.abs(t - 0.55) * 7);
        o[i * 4] = clamp(20 + glow * 230);
        o[i * 4 + 1] = clamp(12 + glow * 110);
        o[i * 4 + 2] = clamp(8 + glow * 10);
        o[i * 4 + 3] = clamp(Math.max(t > 0.6 ? 255 : t * 255 * 0.9, glow * 200) * a);
      });
      return out(keepAlpha(c, src));
    },
  },
  {
    id: "stains",
    name: "Taches",
    group: "Vieillissement",
    desc: "Auréoles et taches brunes.",
    params: [amountParam, { key: "count", name: "Nombre", min: 1, max: 30, def: 6 }],
    run(src, p, seed) {
      const { width: w, height: h } = src;
      const c = canvas(w, h);
      const g = ctx(c);
      const r = rng(seed);
      const k = Math.max(w, h);
      for (let i = 0; i < num(p, "count"); i++) {
        const x = r() * w, y = r() * h, rad = (0.03 + r() * 0.1) * k;
        const gr = g.createRadialGradient(x, y, rad * 0.2, x, y, rad);
        gr.addColorStop(0, "rgba(120,80,30,0.10)");
        gr.addColorStop(0.85, "rgba(110,70,25,0.22)");
        gr.addColorStop(0.95, "rgba(90,55,20,0.55)");
        gr.addColorStop(1, "rgba(90,55,20,0)");
        g.fillStyle = gr;
        g.beginPath();
        g.ellipse(x, y, rad, rad * (0.7 + r() * 0.3), r() * Math.PI, 0, Math.PI * 2);
        g.fill();
      }
      return out(keepAlpha(c, src), "multiply", num(p, "amount") / 100);
    },
  },
  // Styles
  {
    id: "magic",
    name: "Magique",
    group: "Styles",
    desc: "Halo lumineux, couleurs éclatantes et étincelles.",
    params: [amountParam, { key: "color", name: "Couleur", type: "color", def: "#b18cff" }],
    run(src, p, seed) {
      const { width: w, height: h } = src;
      const k = Math.max(w, h);
      const c = blurred(src, k / 60);
      const g = ctx(c);
      g.globalCompositeOperation = "color";
      g.fillStyle = String(p.color);
      g.globalAlpha = 0.6;
      g.fillRect(0, 0, w, h);
      g.globalAlpha = 1;
      g.globalCompositeOperation = "lighter";
      const r = rng(seed);
      for (let i = 0; i < 70; i++) {
        const x = r() * w, y = r() * h, s = (2 + r() * 8) * (k / 1024);
        const gr = g.createRadialGradient(x, y, 0, x, y, s * 3);
        gr.addColorStop(0, "rgba(255,255,255,0.95)");
        gr.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = gr;
        g.fillRect(x - s * 3, y - s * 3, s * 6, s * 6);
      }
      g.globalCompositeOperation = "source-over";
      return out(keepAlpha(c, src), "screen", num(p, "amount") / 100);
    },
  },
  {
    id: "anime",
    name: "Anime",
    group: "Styles",
    desc: "Aplats de couleurs, traits sombres et couleurs vives.",
    params: [{ key: "levels", name: "Niveaux de couleur", min: 2, max: 8, def: 4 }, { key: "lines", name: "Traits", min: 0, max: 100, def: 60, unit: " %" }],
    run(src, p) {
      const { width: w, height: h } = src;
      const soft = blurred(src, Math.max(1, Math.max(w, h) / 500));
      const d = pixels(soft);
      const L = luminance(d);
      const E = edges(L, w, h);
      const lv = num(p, "levels");
      const ln = num(p, "lines") / 100;
      const a = d.data;
      for (let i = 0; i < L.length; i++) {
        for (let j = 0; j < 3; j++) {
          let v = a[i * 4 + j] / 255;
          v = Math.round(v * (lv - 1)) / (lv - 1);
          a[i * 4 + j] = clamp(v * 255 * 1.08);
        }
        const e = E[i] > 0.35 ? 1 - Math.min(1, (E[i] - 0.35) * 3) * ln : 1;
        a[i * 4] *= e;
        a[i * 4 + 1] *= e;
        a[i * 4 + 2] *= e;
      }
      const c = canvas(w, h);
      ctx(c).putImageData(d, 0, 0);
      const g = ctx(c);
      g.globalCompositeOperation = "saturation";
      g.fillStyle = "hsl(0 100% 50%)";
      g.globalAlpha = 0.25;
      g.fillRect(0, 0, w, h);
      return out(keepAlpha(c, src));
    },
  },
  {
    id: "manga",
    name: "Manga",
    group: "Styles",
    desc: "Noir et blanc, trames de points et contours encrés.",
    params: [{ key: "dot", name: "Taille des points", min: 2, max: 16, def: 6 }, { key: "lines", name: "Encrage", min: 0, max: 100, def: 70, unit: " %" }],
    run(src, p) {
      const { width: w, height: h } = src;
      const d = pixels(blurred(src, Math.max(1, Math.max(w, h) / 700)));
      const L = luminance(d);
      const E = edges(L, w, h);
      const s = num(p, "dot") * (Math.max(w, h) / 1024);
      const ln = num(p, "lines") / 100;
      const ca = Math.cos(Math.PI / 4), sa = Math.sin(Math.PI / 4);
      const c = paint(w, h, (x, y, i, o) => {
        const l = L[i];
        let v = 255;
        if (l < 0.18) v = 0;
        else if (l < 0.8) {
          const u = (x * ca + y * sa) / s, q = (-x * sa + y * ca) / s;
          const dx = u - Math.round(u), dy = q - Math.round(q);
          const r = Math.sqrt((1 - l) * 0.5);
          v = Math.hypot(dx, dy) < r ? 0 : 255;
        }
        if (E[i] > 0.3 * (1.2 - ln)) v = Math.min(v, 255 * (1 - ln));
        o[i * 4] = o[i * 4 + 1] = o[i * 4 + 2] = v;
        o[i * 4 + 3] = 255;
      });
      return out(keepAlpha(c, src));
    },
  },
  {
    id: "pixel",
    name: "Pixel art",
    group: "Styles",
    desc: "Gros pixels et palette réduite, style rétro.",
    params: [{ key: "size", name: "Taille des pixels", min: 2, max: 64, def: 12 }, { key: "colors", name: "Niveaux par couleur", min: 2, max: 16, def: 5 }, { key: "outline", name: "Contour", type: "check", def: false }],
    run(src, p) {
      const { width: w, height: h } = src;
      const s = num(p, "size") * Math.max(1, Math.max(w, h) / 1024);
      const sw = Math.max(1, Math.round(w / s)), sh = Math.max(1, Math.round(h / s));
      const small = canvas(sw, sh);
      const sg = ctx(small);
      sg.imageSmoothingQuality = "high";
      sg.drawImage(src, 0, 0, sw, sh);
      const d = sg.getImageData(0, 0, sw, sh);
      const lv = num(p, "colors") - 1;
      for (let i = 0; i < sw * sh; i++) {
        for (let j = 0; j < 3; j++) d.data[i * 4 + j] = Math.round((d.data[i * 4 + j] / 255) * lv) * (255 / lv);
        d.data[i * 4 + 3] = d.data[i * 4 + 3] > 127 ? 255 : 0;
      }
      if (p.outline) {
        const a = new Uint8Array(sw * sh).map((_, i) => d.data[i * 4 + 3]);
        for (let y = 0; y < sh; y++)
          for (let x = 0; x < sw; x++) {
            const i = y * sw + x;
            if (a[i]) continue;
            if ((x > 0 && a[i - 1]) || (x < sw - 1 && a[i + 1]) || (y > 0 && a[i - sw]) || (y < sh - 1 && a[i + sw])) {
              d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = 20;
              d.data[i * 4 + 3] = 255;
            }
          }
      }
      sg.putImageData(d, 0, 0);
      const c = canvas(w, h);
      const g = ctx(c);
      g.imageSmoothingEnabled = false;
      g.drawImage(small, 0, 0, w, h);
      return out(c);
    },
  },
  {
    id: "neon",
    name: "Néon",
    group: "Styles",
    desc: "Contours lumineux sur fond sombre.",
    params: [{ key: "color", name: "Couleur", type: "color", def: "#22d3ee" }, { key: "glow", name: "Lueur", min: 0, max: 100, def: 60, unit: " %" }, { key: "dark", name: "Assombrir le fond", min: 0, max: 100, def: 70, unit: " %" }],
    run(src, p) {
      const { width: w, height: h } = src;
      const L = luminance(pixels(blurred(src, Math.max(1, Math.max(w, h) / 600))));
      const E = edges(L, w, h);
      const [r, g, b] = hex(String(p.color));
      const lines = paint(w, h, (_x, _y, i, o) => {
        const e = Math.min(1, E[i] * 2.5);
        o[i * 4] = clamp(r + (255 - r) * e * 0.5);
        o[i * 4 + 1] = clamp(g + (255 - g) * e * 0.5);
        o[i * 4 + 2] = clamp(b + (255 - b) * e * 0.5);
        o[i * 4 + 3] = clamp(e * 255);
      });
      const c = canvas(w, h);
      const cg = ctx(c);
      cg.drawImage(src, 0, 0);
      cg.fillStyle = `rgba(5,5,15,${num(p, "dark") / 100})`;
      cg.fillRect(0, 0, w, h);
      cg.globalCompositeOperation = "lighter";
      cg.filter = `blur(${(Math.max(w, h) / 120) * (num(p, "glow") / 100)}px)`;
      cg.drawImage(lines, 0, 0);
      cg.filter = "none";
      cg.drawImage(lines, 0, 0);
      cg.globalCompositeOperation = "source-over";
      return out(keepAlpha(c, src));
    },
  },
  {
    id: "vintage",
    name: "Rétro",
    group: "Styles",
    desc: "Couleurs chaudes et délavées, vignette, comme une vieille carte.",
    params: [amountParam],
    run(src, p) {
      const { width: w, height: h } = src;
      const c = canvas(w, h);
      const g = ctx(c);
      g.filter = "sepia(0.55) saturate(0.8) contrast(0.92) brightness(1.04)";
      g.drawImage(src, 0, 0);
      g.filter = "none";
      const v = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.hypot(w, h) / 2);
      v.addColorStop(0, "rgba(60,30,10,0)");
      v.addColorStop(1, "rgba(60,30,10,0.45)");
      g.fillStyle = v;
      g.fillRect(0, 0, w, h);
      return out(keepAlpha(c, src), "source-over", num(p, "amount") / 100);
    },
  },
];

export function defaults(e: Effect): Record<string, ParamValue> {
  return Object.fromEntries(e.params.map((p) => [p.key, p.def]));
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Calcule l'effet sur une zone seulement (sélection, face) : les effets de bord
 * (usure, brûlure, vignette) suivent alors les bords de la zone.
 */
export function runIn(src: HTMLCanvasElement, box: Box | null, e: Effect, p: Record<string, ParamValue>, seed: number): EffectOutput & { box: Box } {
  const b = box ?? { x: 0, y: 0, w: src.width, h: src.height };
  let part = src;
  if (box) {
    part = canvas(b.w, b.h);
    ctx(part).drawImage(src, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h);
  }
  return { ...e.run(part, p, seed), box: b };
}

/** Applique l'effet et compose le résultat sur l'image (aperçu). */
export function preview(src: HTMLCanvasElement, e: Effect, p: Record<string, ParamValue>, seed: number, target: HTMLCanvasElement, box: Box | null = null) {
  const o = runIn(src, box, e, p, seed);
  target.width = src.width;
  target.height = src.height;
  const g = target.getContext("2d")!;
  g.clearRect(0, 0, target.width, target.height);
  g.drawImage(src, 0, 0);
  g.globalAlpha = o.opacity;
  g.globalCompositeOperation = o.blend;
  g.drawImage(o.canvas, o.box.x, o.box.y);
  g.globalAlpha = 1;
  g.globalCompositeOperation = "source-over";
  return o;
}
