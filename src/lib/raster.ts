// Fonctions de traitement d'image utilisées par l'éditeur : canvas, remplissage,
// sélection, modes de fusion calculés, effets de calque, filtres locaux.

export function makeCanvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

export function ctx2d(c: HTMLCanvasElement) {
  return c.getContext("2d", { willReadFrequently: true })!;
}

export function cloneCanvas(src: HTMLCanvasElement) {
  const c = makeCanvas(src.width, src.height);
  ctx2d(c).drawImage(src, 0, 0);
  return c;
}

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((x) => x + x).join("") : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex(r: number, g: number, b: number) {
  return "#" + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
}

export function luminance(hex: string) {
  const [r, g, b] = hexToRgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

// ---------- pool de canvas temporaires (évite d'en recréer à chaque image) ----------

const pool: HTMLCanvasElement[] = [];
export function borrow(w: number, h: number) {
  const c = pool.pop() ?? makeCanvas(w, h);
  if (c.width !== w || c.height !== h) {
    c.width = w;
    c.height = h;
  } else {
    const x = ctx2d(c);
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.globalAlpha = 1;
    x.globalCompositeOperation = "source-over";
    x.filter = "none";
    x.clearRect(0, 0, w, h);
  }
  return c;
}
export function giveBack(c: HTMLCanvasElement) {
  if (pool.length < 12) pool.push(c);
}

// ---------- modes de fusion ----------

/** Modes que le navigateur ne sait pas faire : on les calcule pixel par pixel. */
export const CUSTOM_BLENDS = ["subtract", "divide", "linear-burn", "linear-light", "vivid-light", "pin-light", "hard-mix"] as const;
export type CustomBlend = (typeof CUSTOM_BLENDS)[number];
export type BlendMode = GlobalCompositeOperation | CustomBlend;

export function isCustomBlend(m: BlendMode): m is CustomBlend {
  return (CUSTOM_BLENDS as readonly string[]).includes(m);
}

const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);

function blendChannel(mode: CustomBlend, b: number, s: number) {
  switch (mode) {
    case "subtract":
      return clamp(b - s);
    case "divide":
      return s === 0 ? 255 : clamp((b * 255) / s);
    case "linear-burn":
      return clamp(b + s - 255);
    case "linear-light":
      return clamp(b + 2 * s - 255);
    case "vivid-light":
      if (s < 128) return s === 0 ? 0 : clamp(255 - ((255 - b) * 255) / (2 * s));
      return s === 255 ? 255 : clamp((b * 255) / (2 * (255 - s)));
    case "pin-light":
      return s < 128 ? Math.min(b, 2 * s) : Math.max(b, 2 * s - 255);
    case "hard-mix": {
      const v = s < 128 ? (s === 0 ? 0 : 255 - ((255 - b) * 255) / (2 * s)) : s === 255 ? 255 : (b * 255) / (2 * (255 - s));
      return v < 128 ? 0 : 255;
    }
  }
}

/** Fusionne `src` sur `dst` avec un mode calculé et une opacité. */
export function customBlend(dst: HTMLCanvasElement, src: HTMLCanvasElement, mode: CustomBlend, opacity: number) {
  const w = dst.width;
  const h = dst.height;
  const dc = ctx2d(dst);
  const d = dc.getImageData(0, 0, w, h);
  const s = ctx2d(src).getImageData(0, 0, w, h).data;
  const dd = d.data;
  for (let i = 0; i < dd.length; i += 4) {
    const sa = (s[i + 3] / 255) * opacity;
    if (sa === 0) continue;
    const ba = dd[i + 3] / 255;
    for (let c = 0; c < 3; c++) {
      const mixed = ba > 0 ? blendChannel(mode, dd[i + c], s[i + c]) : s[i + c];
      // Formule de composition W3C : le résultat dépend du recouvrement des alphas.
      const outA = sa + ba * (1 - sa);
      const v = (sa * (1 - ba) * s[i + c] + sa * ba * mixed + (1 - sa) * ba * dd[i + c]) / (outA || 1);
      dd[i + c] = v;
    }
    dd[i + 3] = (sa + ba * (1 - sa)) * 255;
  }
  dc.putImageData(d, 0, 0);
}

// ---------- effets de calque ----------

export interface LayerEffects {
  shadow?: { enabled: boolean; color: string; opacity: number; dx: number; dy: number; blur: number };
  stroke?: { enabled: boolean; color: string; size: number; opacity: number };
  glow?: { enabled: boolean; color: string; size: number; opacity: number };
}

export function hasEffects(fx?: LayerEffects) {
  return !!fx && (!!fx.shadow?.enabled || !!fx.stroke?.enabled || !!fx.glow?.enabled);
}

/** Silhouette colorée d'un canvas (même alpha, couleur unie). */
function silhouette(src: HTMLCanvasElement, color: string) {
  const c = borrow(src.width, src.height);
  const x = ctx2d(c);
  x.drawImage(src, 0, 0);
  x.globalCompositeOperation = "source-in";
  x.fillStyle = color;
  x.fillRect(0, 0, c.width, c.height);
  x.globalCompositeOperation = "source-over";
  return c;
}

/** Dessine `content` avec ses effets dans `out` (vide, même taille). */
export function renderWithEffects(out: HTMLCanvasElement, content: HTMLCanvasElement, fx: LayerEffects) {
  const x = ctx2d(out);
  if (fx.glow?.enabled && fx.glow.size > 0) {
    const sil = silhouette(content, fx.glow.color);
    x.save();
    x.globalAlpha = fx.glow.opacity;
    x.filter = `blur(${fx.glow.size}px)`;
    x.drawImage(sil, 0, 0);
    x.drawImage(sil, 0, 0);
    x.restore();
    giveBack(sil);
  }
  if (fx.shadow?.enabled) {
    const sil = silhouette(content, fx.shadow.color);
    x.save();
    x.globalAlpha = fx.shadow.opacity;
    if (fx.shadow.blur > 0) x.filter = `blur(${fx.shadow.blur}px)`;
    x.drawImage(sil, fx.shadow.dx, fx.shadow.dy);
    x.restore();
    giveBack(sil);
  }
  if (fx.stroke?.enabled && fx.stroke.size > 0) {
    const sil = silhouette(content, fx.stroke.color);
    const ring = borrow(out.width, out.height);
    const r = ctx2d(ring);
    const steps = Math.max(12, Math.ceil(fx.stroke.size * 3));
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      r.drawImage(sil, Math.cos(a) * fx.stroke.size, Math.sin(a) * fx.stroke.size);
    }
    r.drawImage(sil, 0, 0);
    x.save();
    x.globalAlpha = fx.stroke.opacity;
    x.drawImage(ring, 0, 0);
    x.restore();
    giveBack(ring);
    giveBack(sil);
  }
  x.drawImage(content, 0, 0);
}

// ---------- sélection ----------

/** Contour "fourmis" d'un masque de sélection : pixels de bord en noir et blanc alternés. */
export function selectionEdges(mask: HTMLCanvasElement): HTMLCanvasElement {
  const w = mask.width;
  const h = mask.height;
  const a = ctx2d(mask).getImageData(0, 0, w, h).data;
  const out = makeCanvas(w, h);
  const oc = ctx2d(out);
  const img = oc.createImageData(w, h);
  const o = img.data;
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && a[(y * w + x) * 4 + 3] >= 128;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!inside(x, y)) continue;
      if (inside(x - 1, y) && inside(x + 1, y) && inside(x, y - 1) && inside(x, y + 1)) continue;
      const i = (y * w + x) * 4;
      const v = ((x + y) >> 2) & 1 ? 255 : 0;
      o[i] = o[i + 1] = o[i + 2] = v;
      o[i + 3] = 255;
    }
  }
  oc.putImageData(img, 0, 0);
  return out;
}

export function isMaskEmpty(mask: HTMLCanvasElement) {
  const a = ctx2d(mask).getImageData(0, 0, mask.width, mask.height).data;
  for (let i = 3; i < a.length; i += 4) if (a[i] > 0) return false;
  return true;
}

/** Remplissage par diffusion : renvoie un masque des pixels proches de la couleur de départ. */
export function floodMask(
  source: ImageData,
  sx: number,
  sy: number,
  tolerance: number,
  contiguous: boolean,
): HTMLCanvasElement {
  const { width: w, height: h, data: d } = source;
  const out = makeCanvas(w, h);
  const oc = ctx2d(out);
  const img = oc.createImageData(w, h);
  const o = img.data;
  const start = (sy * w + sx) * 4;
  const t = [d[start], d[start + 1], d[start + 2], d[start + 3]];
  const tol = tolerance * 4;
  const matches = (i: number) =>
    Math.abs(d[i] - t[0]) + Math.abs(d[i + 1] - t[1]) + Math.abs(d[i + 2] - t[2]) + Math.abs(d[i + 3] - t[3]) <= tol;

  if (!contiguous) {
    for (let p = 0; p < w * h; p++) if (matches(p * 4)) o[p * 4 + 3] = 255;
  } else {
    const seen = new Uint8Array(w * h);
    const stack = [sx, sy];
    while (stack.length) {
      const y = stack.pop()!;
      const x = stack.pop()!;
      let lx = x;
      while (lx >= 0 && !seen[y * w + lx] && matches((y * w + lx) * 4)) lx--;
      lx++;
      let rx = x;
      while (rx < w && !seen[y * w + rx] && matches((y * w + rx) * 4)) rx++;
      for (let px = lx; px < rx; px++) {
        const p = y * w + px;
        seen[p] = 1;
        o[p * 4 + 3] = 255;
        if (y > 0 && !seen[p - w] && matches((p - w) * 4)) stack.push(px, y - 1);
        if (y < h - 1 && !seen[p + w] && matches((p + w) * 4)) stack.push(px, y + 1);
      }
    }
  }
  for (let i = 0; i < o.length; i += 4) if (o[i + 3]) o[i] = o[i + 1] = o[i + 2] = 255;
  oc.putImageData(img, 0, 0);
  return out;
}

// ---------- baguette magique ----------

export type WandMode = "rgb" | "lab" | "hue" | "luma" | "alpha";

export interface WandOptions {
  tolerance: number;
  mode: WandMode;
  /** Taille de l'échantillon autour du clic (1, 3, 5, 11…). */
  sample: number;
  contiguous: boolean;
  /** Propagation aussi en diagonale (8 voisins). */
  diagonal: boolean;
  /** Bords adoucis (pixels partiellement sélectionnés). */
  antialias: boolean;
  /** Bouche les trous à l'intérieur de la zone. */
  fillHoles: boolean;
}

/** Cache par image : conversions coûteuses (Lab, teinte) calculées une seule fois. */
export class WandSource {
  readonly w: number;
  readonly h: number;
  readonly d: Uint8ClampedArray;
  private lab: Float32Array | null = null;
  private hsl: Float32Array | null = null;
  constructor(img: ImageData) {
    this.w = img.width;
    this.h = img.height;
    this.d = img.data;
  }

  labData() {
    if (this.lab) return this.lab;
    const n = this.w * this.h;
    const out = new Float32Array(n * 3);
    const lin = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const c = i / 255;
      lin[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    }
    const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    for (let p = 0; p < n; p++) {
      const r = lin[this.d[p * 4]], g = lin[this.d[p * 4 + 1]], b = lin[this.d[p * 4 + 2]];
      const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
      const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
      const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
      out[p * 3] = 116 * y - 16;
      out[p * 3 + 1] = 500 * (x - y);
      out[p * 3 + 2] = 200 * (y - z);
    }
    return (this.lab = out);
  }

  hslData() {
    if (this.hsl) return this.hsl;
    const n = this.w * this.h;
    const out = new Float32Array(n * 3);
    for (let p = 0; p < n; p++) {
      const r = this.d[p * 4] / 255, g = this.d[p * 4 + 1] / 255, b = this.d[p * 4 + 2] / 255;
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      const l = (mx + mn) / 2;
      const c = mx - mn;
      let hue = 0;
      if (c > 0) {
        if (mx === r) hue = ((g - b) / c) % 6;
        else if (mx === g) hue = (b - r) / c + 2;
        else hue = (r - g) / c + 4;
        hue *= 60;
        if (hue < 0) hue += 360;
      }
      const sat = c === 0 ? 0 : c / (1 - Math.abs(2 * l - 1) || 1);
      out[p * 3] = hue;
      out[p * 3 + 1] = Math.min(1, sat);
      out[p * 3 + 2] = l;
    }
    return (this.hsl = out);
  }
}

/** Distance (0 à ~255) entre chaque pixel et la couleur de référence. */
function wandDistances(src: WandSource, sx: number, sy: number, o: WandOptions): Float32Array {
  const { w, h, d } = src;
  const n = w * h;
  const r = Math.floor(Math.max(1, o.sample) / 2);
  const ids: number[] = [];
  for (let y = sy - r; y <= sy + r; y++) for (let x = sx - r; x <= sx + r; x++) if (x >= 0 && y >= 0 && x < w && y < h) ids.push(y * w + x);
  const avg = (arr: ArrayLike<number>, stride: number, k: number) => ids.reduce((s, p) => s + arr[p * stride + k], 0) / ids.length;
  const ref = [avg(d, 4, 0), avg(d, 4, 1), avg(d, 4, 2), avg(d, 4, 3)];
  const dist = new Float32Array(n);

  if (o.mode === "lab") {
    const lab = src.labData();
    const L = avg(lab, 3, 0), A = avg(lab, 3, 1), B = avg(lab, 3, 2);
    for (let p = 0; p < n; p++) {
      const de = Math.hypot(lab[p * 3] - L, lab[p * 3 + 1] - A, lab[p * 3 + 2] - B) * 2.2;
      dist[p] = Math.max(de, Math.abs(d[p * 4 + 3] - ref[3]));
    }
  } else if (o.mode === "hue") {
    const hsl = src.hslData();
    // Moyenne circulaire de la teinte de l'échantillon.
    let cx = 0, cy = 0;
    for (const p of ids) {
      cx += Math.cos((hsl[p * 3] * Math.PI) / 180) * hsl[p * 3 + 1];
      cy += Math.sin((hsl[p * 3] * Math.PI) / 180) * hsl[p * 3 + 1];
    }
    const H = ((Math.atan2(cy, cx) * 180) / Math.PI + 360) % 360;
    const S = avg(hsl, 3, 1), Lr = avg(hsl, 3, 2);
    for (let p = 0; p < n; p++) {
      let dh = Math.abs(hsl[p * 3] - H);
      if (dh > 180) dh = 360 - dh;
      const sat = Math.min(S, hsl[p * 3 + 1]);
      // Couleurs ternes : la teinte n'a pas de sens, on compare la clarté.
      const v = (dh / 180) * 255 * sat + Math.abs(hsl[p * 3 + 2] - Lr) * 255 * (1 - sat);
      dist[p] = Math.max(v, Math.abs(d[p * 4 + 3] - ref[3]));
    }
  } else if (o.mode === "luma") {
    const Y = 0.299 * ref[0] + 0.587 * ref[1] + 0.114 * ref[2];
    for (let p = 0; p < n; p++) {
      const y = 0.299 * d[p * 4] + 0.587 * d[p * 4 + 1] + 0.114 * d[p * 4 + 2];
      dist[p] = Math.max(Math.abs(y - Y), Math.abs(d[p * 4 + 3] - ref[3]));
    }
  } else if (o.mode === "alpha") {
    for (let p = 0; p < n; p++) dist[p] = Math.abs(d[p * 4 + 3] - ref[3]);
  } else {
    for (let p = 0; p < n; p++) {
      const i = p * 4;
      dist[p] = Math.max(Math.abs(d[i] - ref[0]), Math.abs(d[i + 1] - ref[1]), Math.abs(d[i + 2] - ref[2]), Math.abs(d[i + 3] - ref[3]));
    }
  }
  return dist;
}

/** Calcule le masque de la baguette magique (alpha = degré de sélection). */
export function wandMask(src: WandSource, sx: number, sy: number, o: WandOptions): HTMLCanvasElement {
  const { w, h } = src;
  const n = w * h;
  const dist = wandDistances(src, sx, sy, o);
  const tol = Math.max(0, o.tolerance);
  const soft = o.antialias ? Math.max(6, tol * 0.3) : 0;
  const a = new Uint8Array(n);

  if (!o.contiguous) {
    for (let p = 0; p < n; p++) {
      const v = dist[p];
      if (v <= tol) a[p] = 255;
      else if (soft && v < tol + soft) a[p] = Math.round(255 * (1 - (v - tol) / soft));
    }
  } else {
    // Remplissage par file (4 ou 8 voisins) sur les pixels dans la tolérance.
    const queue = new Int32Array(n);
    let head = 0, tail = 0;
    const seed = sy * w + sx;
    a[seed] = 255;
    queue[tail++] = seed;
    const dirs = o.diagonal ? [-1, 1, -w, w, -w - 1, -w + 1, w - 1, w + 1] : [-1, 1, -w, w];
    while (head < tail) {
      const p = queue[head++];
      const x = p % w;
      for (const dd of dirs) {
        const q = p + dd;
        if (q < 0 || q >= n) continue;
        const qx = q % w;
        if (Math.abs(qx - x) > 1) continue;
        if (a[q]) continue;
        if (dist[q] <= tol) {
          a[q] = 255;
          queue[tail++] = q;
        }
      }
    }
    // Bords adoucis : pixels voisins presque dans la tolérance.
    if (soft) {
      const edge = new Uint8Array(n);
      for (let p = 0; p < n; p++) {
        if (a[p] !== 255) continue;
        const x = p % w;
        for (const dd of [-1, 1, -w, w]) {
          const q = p + dd;
          if (q < 0 || q >= n || Math.abs((q % w) - x) > 1 || a[q]) continue;
          const v = dist[q];
          if (v < tol + soft) edge[q] = Math.max(edge[q], Math.round(255 * (1 - (v - tol) / soft)));
        }
      }
      for (let p = 0; p < n; p++) if (edge[p]) a[p] = edge[p];
    }
  }

  if (o.fillHoles) fillHolesInPlace(a, w, h);

  const out = makeCanvas(w, h);
  const oc = ctx2d(out);
  const img = oc.createImageData(w, h);
  for (let p = 0; p < n; p++) {
    const v = a[p];
    if (!v) continue;
    img.data[p * 4] = img.data[p * 4 + 1] = img.data[p * 4 + 2] = 255;
    img.data[p * 4 + 3] = v;
  }
  oc.putImageData(img, 0, 0);
  return out;
}

/** Remplit les zones non sélectionnées qui ne touchent pas le bord de l'image. */
function fillHolesInPlace(a: Uint8Array, w: number, h: number) {
  const n = w * h;
  const outside = new Uint8Array(n);
  const queue = new Int32Array(n);
  let head = 0, tail = 0;
  const push = (p: number) => {
    if (!outside[p] && a[p] < 128) {
      outside[p] = 1;
      queue[tail++] = p;
    }
  };
  for (let x = 0; x < w; x++) {
    push(x);
    push((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    push(y * w);
    push(y * w + w - 1);
  }
  while (head < tail) {
    const p = queue[head++];
    const x = p % w;
    if (x > 0) push(p - 1);
    if (x < w - 1) push(p + 1);
    if (p >= w) push(p - w);
    if (p < n - w) push(p + w);
  }
  for (let p = 0; p < n; p++) if (!outside[p]) a[p] = 255;
}

/** Agrandit (r > 0) ou réduit (r < 0) un masque de sélection, ou le lisse. */
export function morphMask(mask: HTMLCanvasElement, op: "grow" | "shrink" | "smooth" | "fill", radius: number): HTMLCanvasElement {
  const w = mask.width, h = mask.height;
  const out = makeCanvas(w, h);
  const c = ctx2d(out);
  if (op === "fill") {
    const img = ctx2d(mask).getImageData(0, 0, w, h);
    const a = new Uint8Array(w * h);
    for (let p = 0; p < w * h; p++) a[p] = img.data[p * 4 + 3];
    fillHolesInPlace(a, w, h);
    for (let p = 0; p < w * h; p++) {
      img.data[p * 4] = img.data[p * 4 + 1] = img.data[p * 4 + 2] = 255;
      img.data[p * 4 + 3] = a[p];
    }
    c.putImageData(img, 0, 0);
    return out;
  }
  c.filter = `blur(${Math.max(0.5, radius / 2)}px)`;
  c.drawImage(mask, 0, 0);
  c.filter = "none";
  const img = c.getImageData(0, 0, w, h);
  const d = img.data;
  // Seuil : bas pour agrandir, haut pour réduire, au milieu pour lisser.
  const lo = op === "grow" ? 8 : op === "shrink" ? 247 : 128;
  for (let i = 0; i < d.length; i += 4) {
    const v = d[i + 3] >= lo ? 255 : 0;
    d[i] = d[i + 1] = d[i + 2] = 255;
    d[i + 3] = v;
  }
  c.putImageData(img, 0, 0);
  return out;
}

// ---------- filtres locaux (flou, netteté, densité) ----------

/** Netteté : convolution 3×3 sur une zone. */
export function sharpenRegion(img: ImageData, amount: number) {
  const { width: w, height: h, data: d } = img;
  const src = new Uint8ClampedArray(d);
  const k = amount;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) {
        const v =
          src[i + c] * (1 + 4 * k) -
          k * (src[i - 4 + c] + src[i + 4 + c] + src[i - w * 4 + c] + src[i + w * 4 + c]);
        d[i + c] = v;
      }
    }
  }
}
