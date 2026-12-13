/**
 * Phase 14 : filtres lourds, calculés sur la carte graphique (WebGPU) quand
 * c'est possible, sinon sur le processeur dans un Web Worker.
 *
 * Chaque filtre a deux versions qui donnent le même résultat :
 * - `passes` : petits programmes WGSL lancés l'un après l'autre sur le GPU ;
 * - `cpu` : la même chose en JavaScript, sans DOM (utilisable dans un worker).
 */

export type FilterParams = Record<string, number>;

export interface FilterParam {
  key: string;
  name: string;
  min: number;
  max: number;
  step?: number;
  def: number;
  unit?: string;
}

/** Une passe GPU : corps du programme et ses 6 réglages (p.a … p.f). */
export interface GpuPass {
  body: string;
  params: number[];
}

export interface FilterDef {
  id: string;
  name: string;
  desc: string;
  group: "Filtres" | "Cartes PBR";
  params: FilterParam[];
  passes: (p: FilterParams) => GpuPass[];
  cpu: (img: ImageData, p: FilterParams) => ImageData;
  /** Sortie en niveaux de gris / données (cartes PBR) : pas de mélange avec l'original. */
  data?: boolean;
}

// ---------- outils processeur ----------

function make(w: number, h: number): ImageData {
  return typeof ImageData !== "undefined" ? new ImageData(w, h) : ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4), colorSpace: "srgb" } as ImageData);
}

/** Flou gaussien séparable, alpha prémultiplié (pas de franges sombres). */
export function cpuBlur(img: ImageData, sigma: number): ImageData {
  const { width: w, height: h } = img;
  const R = Math.max(1, Math.ceil(sigma * 3));
  const k = new Float32Array(2 * R + 1);
  for (let i = -R; i <= R; i++) k[i + R] = Math.exp(-(i * i) / (2 * sigma * sigma));
  const src = img.data;
  const tmp = new Float32Array(w * h * 4);
  // Horizontal (prémultiplié).
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0, a = 0, ws = 0;
      for (let i = -R; i <= R; i++) {
        const xx = x + i < 0 ? 0 : x + i >= w ? w - 1 : x + i;
        const o = (row + xx) * 4;
        const wt = k[i + R];
        const al = src[o + 3] / 255;
        r += src[o] * al * wt;
        g += src[o + 1] * al * wt;
        b += src[o + 2] * al * wt;
        a += al * wt;
        ws += wt;
      }
      const o = (row + x) * 4;
      tmp[o] = r / ws;
      tmp[o + 1] = g / ws;
      tmp[o + 2] = b / ws;
      tmp[o + 3] = a / ws;
    }
  }
  const out = make(w, h);
  const d = out.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0, a = 0, ws = 0;
      for (let i = -R; i <= R; i++) {
        const yy = y + i < 0 ? 0 : y + i >= h ? h - 1 : y + i;
        const o = (yy * w + x) * 4;
        const wt = k[i + R];
        r += tmp[o] * wt;
        g += tmp[o + 1] * wt;
        b += tmp[o + 2] * wt;
        a += tmp[o + 3] * wt;
        ws += wt;
      }
      const o = (y * w + x) * 4;
      a /= ws;
      if (a > 0) {
        d[o] = r / ws / a;
        d[o + 1] = g / ws / a;
        d[o + 2] = b / ws / a;
      }
      d[o + 3] = a * 255;
    }
  }
  return out;
}

function luma(d: Uint8ClampedArray, o: number) {
  return (d[o] * 0.299 + d[o + 1] * 0.587 + d[o + 2] * 0.114) / 255;
}

/** Hauteur 0–1 de chaque pixel (luminance, ou l'inverse). */
export function heightOf(img: ImageData, invert = false): Float32Array {
  const n = img.width * img.height;
  const H = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const v = luma(img.data, i * 4);
    H[i] = invert ? 1 - v : v;
  }
  return H;
}

// ---------- en-tête commun des programmes GPU ----------

export const WGSL_HEADER = /* wgsl */ `
struct P { w: u32, h: u32, a: f32, b: f32, c: f32, d: f32, e: f32, f: f32 };
@group(0) @binding(0) var<storage, read> src: array<u32>;
@group(0) @binding(1) var<storage, read> orig: array<u32>;
@group(0) @binding(2) var<storage, read_write> dst: array<u32>;
@group(0) @binding(3) var<uniform> p: P;
fn px(x: i32, y: i32) -> vec4f {
  let cx = clamp(x, 0, i32(p.w) - 1);
  let cy = clamp(y, 0, i32(p.h) - 1);
  return unpack4x8unorm(src[u32(cy) * p.w + u32(cx)]);
}
fn opx(x: i32, y: i32) -> vec4f {
  let cx = clamp(x, 0, i32(p.w) - 1);
  let cy = clamp(y, 0, i32(p.h) - 1);
  return unpack4x8unorm(orig[u32(cy) * p.w + u32(cx)]);
}
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.299, 0.587, 0.114)); }
`;

export function wgslProgram(body: string) {
  return `${WGSL_HEADER}
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= p.w || id.y >= p.h) { return; }
  let x = i32(id.x);
  let y = i32(id.y);
  var o = vec4f(0.0);
  ${body}
  dst[id.y * p.w + id.x] = pack4x8unorm(clamp(o, vec4f(0.0), vec4f(1.0)));
}`;
}

const BLUR_PASS = /* wgsl */ `
  let sigma = max(p.a, 0.3);
  let R = i32(ceil(sigma * 3.0));
  var acc = vec4f(0.0);
  var ws = 0.0;
  for (var k = -R; k <= R; k++) {
    let w = exp(-f32(k * k) / (2.0 * sigma * sigma));
    let c = px(x + k * i32(p.c), y + k * i32(p.d));
    acc += vec4f(c.rgb * c.a, c.a) * w;
    ws += w;
  }
  let al = acc.a / ws;
  if (acc.a > 0.0) { o = vec4f(acc.rgb / acc.a, al); } else { o = vec4f(0.0, 0.0, 0.0, al); }
`;

const blurPasses = (sigma: number): GpuPass[] => [
  { body: BLUR_PASS, params: [sigma, 0, 1, 0, 0, 0] },
  { body: BLUR_PASS, params: [sigma, 0, 0, 1, 0, 0] },
];

const sigmaOf = (radius: number) => Math.max(0.4, radius / 2);

// ---------- filtres ----------

export const FILTERS: FilterDef[] = [
  {
    id: "blur",
    name: "Flou gaussien",
    desc: "Adoucit l'image. Le grand rayon sert de fond flou ou de lissage.",
    group: "Filtres",
    params: [{ key: "radius", name: "Rayon", min: 0.5, max: 60, step: 0.5, def: 4, unit: "px" }],
    passes: (p) => blurPasses(sigmaOf(p.radius)),
    cpu: (img, p) => cpuBlur(img, sigmaOf(p.radius)),
  },
  {
    id: "sharpen",
    name: "Netteté (masque flou)",
    desc: "Rend les détails plus nets, utile après un agrandissement.",
    group: "Filtres",
    params: [
      { key: "amount", name: "Force", min: 0, max: 300, def: 80, unit: "%" },
      { key: "radius", name: "Rayon", min: 0.5, max: 10, step: 0.5, def: 1.5, unit: "px" },
      { key: "threshold", name: "Seuil", min: 0, max: 50, def: 2 },
    ],
    passes: (p) => [
      ...blurPasses(sigmaOf(p.radius)),
      {
        body: /* wgsl */ `
          let O = opx(x, y);
          let B = px(x, y);
          let d = O.rgb - B.rgb;
          let m = select(0.0, 1.0, max(abs(d.r), max(abs(d.g), abs(d.b))) * 255.0 >= p.b);
          o = vec4f(O.rgb + d * p.a * m, O.a);`,
        params: [p.amount / 100, p.threshold, 0, 0, 0, 0],
      },
    ],
    cpu: (img, p) => {
      const B = cpuBlur(img, sigmaOf(p.radius)).data;
      const s = img.data;
      const out = make(img.width, img.height);
      const d = out.data;
      const k = p.amount / 100;
      for (let o = 0; o < s.length; o += 4) {
        const dr = s[o] - B[o], dg = s[o + 1] - B[o + 1], db = s[o + 2] - B[o + 2];
        const m = Math.max(Math.abs(dr), Math.abs(dg), Math.abs(db)) >= p.threshold ? k : 0;
        d[o] = s[o] + dr * m;
        d[o + 1] = s[o + 1] + dg * m;
        d[o + 2] = s[o + 2] + db * m;
        d[o + 3] = s[o + 3];
      }
      return out;
    },
  },
  {
    id: "denoise",
    name: "Réduction du bruit",
    desc: "Filtre médian : retire le grain et les petits défauts en gardant les bords nets.",
    group: "Filtres",
    params: [{ key: "radius", name: "Rayon", min: 1, max: 3, step: 1, def: 1, unit: "px" }],
    passes: (p) => [
      {
        body: /* wgsl */ `
          let R = i32(p.a);
          var v: array<vec4f, 49>;
          var n = 0;
          for (var j = -R; j <= R; j++) {
            for (var i = -R; i <= R; i++) { v[n] = px(x + i, y + j); n++; }
          }
          let mid = n / 2;
          for (var i = 0; i <= mid; i++) {
            for (var j = i + 1; j < n; j++) {
              let a = v[i];
              let b = v[j];
              v[i] = min(a, b);
              v[j] = max(a, b);
            }
          }
          o = vec4f(v[mid].rgb, px(x, y).a);`,
        params: [Math.round(p.radius), 0, 0, 0, 0, 0],
      },
    ],
    cpu: (img, p) => {
      const R = Math.round(p.radius);
      const { width: w, height: h, data: s } = img;
      const out = make(w, h);
      const d = out.data;
      const n = (2 * R + 1) ** 2;
      const mid = n >> 1;
      const buf = new Uint8Array(n);
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const o = (y * w + x) * 4;
          for (let c = 0; c < 3; c++) {
            let k = 0;
            for (let j = -R; j <= R; j++) {
              const yy = y + j < 0 ? 0 : y + j >= h ? h - 1 : y + j;
              for (let i = -R; i <= R; i++) {
                const xx = x + i < 0 ? 0 : x + i >= w ? w - 1 : x + i;
                buf[k++] = s[(yy * w + xx) * 4 + c];
              }
            }
            // Tri par insertion (au plus 49 valeurs).
            for (let i = 1; i < n; i++) {
              const v = buf[i];
              let j = i - 1;
              while (j >= 0 && buf[j] > v) buf[j + 1] = buf[j--];
              buf[j + 1] = v;
            }
            d[o + c] = buf[mid];
          }
          d[o + 3] = s[o + 3];
        }
      return out;
    },
  },
  {
    id: "flatten-light",
    name: "Égaliser l'éclairage",
    desc: "Retire les ombres et dégradés d'une photo pour en faire une texture uniforme.",
    group: "Filtres",
    params: [
      { key: "amount", name: "Force", min: 0, max: 100, def: 85, unit: "%" },
      { key: "radius", name: "Taille des ombres", min: 8, max: 120, def: 40, unit: "px" },
      { key: "level", name: "Luminosité visée", min: 10, max: 90, def: 50, unit: "%" },
    ],
    passes: (p) => [
      ...blurPasses(sigmaOf(p.radius)),
      {
        body: /* wgsl */ `
          let O = opx(x, y);
          let B = px(x, y);
          let l = max(lum(B.rgb), 0.02);
          o = vec4f(mix(O.rgb, O.rgb * (p.b / l), p.a), O.a);`,
        params: [p.amount / 100, p.level / 100, 0, 0, 0, 0],
      },
    ],
    cpu: (img, p) => {
      const B = cpuBlur(img, sigmaOf(p.radius)).data;
      const s = img.data;
      const out = make(img.width, img.height);
      const d = out.data;
      const k = p.amount / 100;
      const t = p.level / 100;
      for (let o = 0; o < s.length; o += 4) {
        const f = t / Math.max(luma(B, o), 0.02);
        for (let c = 0; c < 3; c++) d[o + c] = s[o + c] + (s[o + c] * f - s[o + c]) * k;
        d[o + 3] = s[o + 3];
      }
      return out;
    },
  },
];

export function filterDefaults(f: FilterDef): FilterParams {
  return Object.fromEntries(f.params.map((p) => [p.key, p.def]));
}

export function findFilter(id: string) {
  return FILTERS.find((f) => f.id === id);
}
