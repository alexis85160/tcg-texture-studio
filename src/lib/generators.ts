/**
 * Phase 5 : générateurs de textures à partir de templates (carte, booster,
 * box, display, poster, bannière, étagère, mur, sol…).
 *
 * Chaque template connaît le patron de son modèle 3D (zones des faces dans la
 * texture). Le générateur peint chaque face selon son rôle (face avant, dos,
 * côtés, dessus) et rend un document à calques séparés, modifiables ensuite.
 */
import { builtinModel, type UvFace } from "./scene3d";

export type TemplateId = "card" | "booster" | "pack" | "box" | "display" | "poster" | "banner" | "shelf" | "wall" | "floor";
export type PatternId = "none" | "rays" | "dots" | "stripes" | "hex" | "stars" | "checker" | "waves" | "wood" | "bricks" | "tiles" | "grain";
export type Finish = "none" | "gloss" | "holo" | "foil";

export interface Template {
  id: TemplateId;
  name: string;
  desc: string;
  /** Modèle intégré dont on reprend le patron (null = une seule face plane). */
  model: string | null;
  size: [number, number];
  pattern: PatternId;
  /** Le titre est-il proposé par défaut ? */
  titled: boolean;
}

export const TEMPLATES: Template[] = [
  { id: "card", name: "Carte", desc: "Recto avec cadre, fenêtre d'illustration, nom et zone de texte, verso assorti.", model: "card", size: [1024, 1024], pattern: "rays", titled: true },
  { id: "booster", name: "Booster", desc: "Sachet bombé : face avant avec logo et illustration, dos avec texte.", model: "booster", size: [1024, 1024], pattern: "rays", titled: true },
  { id: "pack", name: "Pack scellé", desc: "Comme le booster, avec bandes de soudure crantées en haut et en bas.", model: "booster", size: [1024, 1024], pattern: "stripes", titled: true },
  { id: "box", name: "Box de cartes", desc: "Boîte en croix : face, dos, côtés avec le nom à la verticale, dessus avec logo.", model: "box", size: [1024, 1024], pattern: "hex", titled: true },
  { id: "display", name: "Display", desc: "Présentoir ouvert : fond, arrière décoré, côtés et devant avec le nom.", model: "display", size: [2048, 2048], pattern: "dots", titled: true },
  { id: "poster", name: "Poster", desc: "Affiche verticale avec grande illustration, titre et accroche.", model: "poster", size: [1024, 1024], pattern: "rays", titled: true },
  { id: "banner", name: "Bannière", desc: "Bandeau horizontal 3:1 pour une enseigne ou un mur de boutique.", model: null, size: [2048, 683], pattern: "stripes", titled: true },
  { id: "shelf", name: "Étagère", desc: "Bois pour les montants et les planches, fond décoré.", model: "shelf", size: [2048, 2048], pattern: "wood", titled: false },
  { id: "wall", name: "Mur", desc: "Briques, papier peint ou carrelage, avec un titre peint en option.", model: "wall", size: [2048, 2048], pattern: "bricks", titled: false },
  { id: "floor", name: "Sol", desc: "Texture de sol qui se répète sans raccord visible (carrelage, parquet…).", model: null, size: [1024, 1024], pattern: "tiles", titled: false },
];

export interface Style {
  id: string;
  name: string;
  colors: [string, string, string];
  pattern?: PatternId;
  finish: Finish;
  font: string;
}

export const STYLES: Style[] = [
  { id: "classic", name: "Classique", colors: ["#1f3a8a", "#0f172a", "#fbbf24"], finish: "gloss", font: "Georgia, 'Times New Roman', serif" },
  { id: "neon", name: "Néon", colors: ["#7c3aed", "#0b0418", "#22d3ee"], pattern: "hex", finish: "gloss", font: "'Segoe UI', system-ui, sans-serif" },
  { id: "holo", name: "Holo", colors: ["#a78bfa", "#1e1b4b", "#f0abfc"], pattern: "stars", finish: "holo", font: "'Segoe UI', system-ui, sans-serif" },
  { id: "fire", name: "Feu", colors: ["#dc2626", "#450a0a", "#fb923c"], pattern: "rays", finish: "gloss", font: "Impact, 'Arial Black', sans-serif" },
  { id: "ice", name: "Glace", colors: ["#38bdf8", "#0c4a6e", "#e0f2fe"], pattern: "hex", finish: "foil", font: "'Segoe UI', system-ui, sans-serif" },
  { id: "nature", name: "Nature", colors: ["#16a34a", "#052e16", "#bef264"], pattern: "waves", finish: "gloss", font: "Georgia, serif" },
  { id: "luxe", name: "Luxe", colors: ["#18181b", "#09090b", "#d4af37"], pattern: "checker", finish: "foil", font: "Georgia, 'Times New Roman', serif" },
  { id: "retro", name: "Rétro", colors: ["#f97316", "#7c2d12", "#fef3c7"], pattern: "stripes", finish: "none", font: "'Arial Black', Impact, sans-serif" },
];

export const PATTERNS: { id: PatternId; name: string }[] = [
  { id: "none", name: "Aucun (dégradé)" },
  { id: "rays", name: "Rayons" },
  { id: "dots", name: "Points" },
  { id: "stripes", name: "Rayures" },
  { id: "hex", name: "Hexagones" },
  { id: "stars", name: "Étoiles" },
  { id: "checker", name: "Damier" },
  { id: "waves", name: "Vagues" },
  { id: "wood", name: "Bois" },
  { id: "bricks", name: "Briques" },
  { id: "tiles", name: "Carrelage" },
  { id: "grain", name: "Grain" },
];

export interface GenOptions {
  template: TemplateId;
  width: number;
  height: number;
  colors: [string, string, string];
  pattern: PatternId;
  finish: Finish;
  font: string;
  title: string;
  subtitle: string;
  /** Illustration placée dans les grandes faces (facultative). */
  image: CanvasImageSource & { width: number; height: number } | null;
  frame: boolean;
  /** Patron imposé (modèle affiché en 3D) ; sinon celui du template. */
  faces?: UvFace[] | null;
  flipY?: boolean;
  /** Image d'origine gardée en calque masqué, pour référence. */
  reference?: CanvasImageSource & { width: number; height: number } | null;
}

export type Role = "hero" | "back" | "side" | "top" | "bottom" | "plain";
export interface Zone {
  name: string;
  role: Role;
  x: number;
  y: number;
  w: number;
  h: number;
}

// ---------- outils ----------

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

function mix(a: string, b: string, t: number) {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (p: number, s: number) => (p >> s) & 255;
  const v = (s: number) => Math.round(ch(pa, s) * (1 - t) + ch(pb, s) * t);
  return `#${((1 << 24) | (v(16) << 16) | (v(8) << 8) | v(0)).toString(16).slice(1)}`;
}

/** Générateur pseudo-aléatoire reproductible (même rendu à chaque aperçu). */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

function roleOf(name: string): Role {
  const parts = name.toLowerCase().split("·").map((s) => s.trim());
  const side = parts.length > 1 ? parts[parts.length - 1] : parts[0];
  if (/^(face|avant|front)$/.test(side) || /booster · face/.test(name.toLowerCase())) return "hero";
  if (/^(dos|arrière|back)$/.test(side)) return "back";
  if (/^(gauche|droite|left|right)$/.test(side)) return "side";
  if (/^(dessus|top)$/.test(side)) return "top";
  if (/^(dessous|bottom)$/.test(side)) return "bottom";
  return parts.length > 1 ? "plain" : "hero";
}

const faceCache = new Map<string, UvFace[] | null>();
function builtinFaces(model: string): UvFace[] | null {
  if (!faceCache.has(model)) {
    const m = builtinModel(model);
    const g = (m.object as unknown as { geometry: { userData: { faces?: UvFace[] }; dispose: () => void } }).geometry;
    faceCache.set(model, g.userData.faces ?? null);
    g.dispose();
  }
  return faceCache.get(model)!;
}

/** Zones des faces en pixels pour un template (ou un patron imposé). */
export function zonesFor(t: Template, w: number, h: number, faces?: UvFace[] | null, flipY = true): Zone[] {
  let list = faces && faces.length ? faces : null;
  if (!list && t.model) list = builtinFaces(t.model);
  if (!list) return [{ name: t.name, role: "hero", x: 0, y: 0, w, h }];
  const zones = list.map((f) => {
    const ya = (flipY ? 1 - f.v0 : f.v0) * h;
    const yb = (flipY ? 1 - f.v1 : f.v1) * h;
    return { name: f.name, role: roleOf(f.name), x: f.u0 * w, y: Math.min(ya, yb), w: (f.u1 - f.u0) * w, h: Math.abs(yb - ya) };
  });
  // Patron d'un modèle du jeu : la plus grande face devient la face avant si aucune n'est nommée ainsi.
  if (faces && !zones.some((z) => z.role === "hero") && zones.length) {
    const big = zones.reduce((a, b) => (a.w * a.h >= b.w * b.h ? a : b));
    big.role = "hero";
  }
  // Display : l'intérieur de l'arrière est la grande face décorée.
  return zones.filter((z) => z.w >= 1 && z.h >= 1);
}

// ---------- motifs ----------

function drawPattern(g: CanvasRenderingContext2D, p: PatternId, x: number, y: number, w: number, h: number, color: string, scale: number, seed = 7) {
  const r = rng(seed);
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.fillStyle = color;
  g.strokeStyle = color;
  const s = Math.max(6, scale);
  switch (p) {
    case "rays": {
      const cx = x + w / 2;
      const cy = y + h * 0.42;
      const R = Math.hypot(w, h);
      const n = 28;
      for (let i = 0; i < n; i += 2) {
        const a0 = (i / n) * Math.PI * 2;
        const a1 = ((i + 1) / n) * Math.PI * 2;
        g.beginPath();
        g.moveTo(cx, cy);
        g.lineTo(cx + Math.cos(a0) * R, cy + Math.sin(a0) * R);
        g.lineTo(cx + Math.cos(a1) * R, cy + Math.sin(a1) * R);
        g.closePath();
        g.fill();
      }
      break;
    }
    case "dots":
      for (let yy = y, row = 0; yy < y + h + s; yy += s, row++)
        for (let xx = x + (row % 2 ? s / 2 : 0); xx < x + w + s; xx += s) {
          g.beginPath();
          g.arc(xx, yy, s * 0.22, 0, Math.PI * 2);
          g.fill();
        }
      break;
    case "stripes":
      g.lineWidth = s * 0.35;
      for (let k = -h; k < w + h; k += s) {
        g.beginPath();
        g.moveTo(x + k, y);
        g.lineTo(x + k + h, y + h);
        g.stroke();
      }
      break;
    case "hex": {
      const R = s * 0.6;
      const dx = R * Math.sqrt(3);
      g.lineWidth = Math.max(1, s * 0.06);
      for (let yy = y - R, row = 0; yy < y + h + R; yy += R * 1.5, row++)
        for (let xx = x - dx + (row % 2 ? dx / 2 : 0); xx < x + w + dx; xx += dx) {
          g.beginPath();
          for (let i = 0; i < 6; i++) {
            const a = Math.PI / 6 + (i * Math.PI) / 3;
            g.lineTo(xx + Math.cos(a) * R, yy + Math.sin(a) * R);
          }
          g.closePath();
          g.stroke();
        }
      break;
    }
    case "stars": {
      const n = Math.round((w * h) / (s * s * 2.5));
      for (let i = 0; i < n; i++) {
        const cx = x + r() * w;
        const cy = y + r() * h;
        const R = s * (0.12 + r() * 0.3);
        g.beginPath();
        for (let k = 0; k < 8; k++) {
          const rad = k % 2 ? R * 0.35 : R;
          const a = (k * Math.PI) / 4;
          g.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
        }
        g.closePath();
        g.fill();
      }
      break;
    }
    case "checker":
      for (let yy = y, i = 0; yy < y + h; yy += s, i++) for (let xx = x + (i % 2) * s; xx < x + w; xx += s * 2) g.fillRect(xx, yy, s, s);
      break;
    case "waves":
      g.lineWidth = Math.max(1, s * 0.12);
      for (let yy = y; yy < y + h + s; yy += s * 0.6) {
        g.beginPath();
        for (let xx = x; xx <= x + w; xx += 4) g.lineTo(xx, yy + Math.sin((xx - x) / s * 1.4) * s * 0.18);
        g.stroke();
      }
      break;
    case "wood": {
      // Veines horizontales irrégulières.
      const lines = Math.max(8, Math.round(h / (s * 0.35)));
      for (let i = 0; i < lines; i++) {
        const yy = y + (i + r() * 0.6) * (h / lines);
        g.globalAlpha = 0.25 + r() * 0.5;
        g.lineWidth = Math.max(1, s * (0.03 + r() * 0.08));
        g.beginPath();
        const ph = r() * 10;
        const amp = s * (0.05 + r() * 0.15);
        for (let xx = x; xx <= x + w; xx += 6) g.lineTo(xx, yy + Math.sin((xx - x) / (s * 3) + ph) * amp);
        g.stroke();
      }
      // Quelques nœuds.
      g.globalAlpha = 0.35;
      for (let k = 0; k < Math.max(1, (w * h) / (s * s * 60)); k++) {
        g.beginPath();
        g.ellipse(x + r() * w, y + r() * h, s * 0.5, s * 0.18, 0, 0, Math.PI * 2);
        g.stroke();
      }
      g.globalAlpha = 1;
      break;
    }
    case "bricks": {
      const bw = s * 2.4;
      const bh = s;
      g.lineWidth = Math.max(1, s * 0.1);
      for (let yy = y, row = 0; yy < y + h; yy += bh, row++)
        for (let xx = x - (row % 2 ? bw / 2 : 0); xx < x + w; xx += bw) {
          g.globalAlpha = 0.15 + r() * 0.25;
          g.fillRect(xx + 1, yy + 1, bw - 2, bh - 2);
          g.globalAlpha = 0.9;
          g.strokeRect(xx, yy, bw, bh);
        }
      g.globalAlpha = 1;
      break;
    }
    case "tiles": {
      // Grille qui tombe juste : la texture se répète sans raccord.
      const n = Math.max(2, Math.round(w / (s * 2.5)));
      const ts = w / n;
      const rows = Math.max(1, Math.round(h / ts));
      const th = h / rows;
      g.lineWidth = Math.max(1, ts * 0.04);
      for (let i = 0; i < n; i++)
        for (let j = 0; j < rows; j++) {
          g.globalAlpha = (i + j) % 2 ? 0.12 : 0.28;
          g.fillRect(x + i * ts, y + j * th, ts, th);
          g.globalAlpha = 0.8;
          g.strokeRect(x + i * ts, y + j * th, ts, th);
        }
      g.globalAlpha = 1;
      break;
    }
    case "grain": {
      const n = Math.round((w * h) / 30);
      for (let i = 0; i < n; i++) {
        g.globalAlpha = r() * 0.5;
        g.fillRect(x + r() * w, y + r() * h, 1.5, 1.5);
      }
      g.globalAlpha = 1;
      break;
    }
    case "none":
      break;
  }
  g.restore();
}

// ---------- textes et images ----------

function fitText(g: CanvasRenderingContext2D, text: string, maxW: number, maxH: number, font: string, weight = "800") {
  let size = maxH;
  g.font = `${weight} ${size}px ${font}`;
  const w = g.measureText(text).width;
  if (w > maxW) size = Math.max(4, (size * maxW) / w);
  g.font = `${weight} ${size}px ${font}`;
  return size;
}

function drawTitle(
  g: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  maxW: number,
  maxH: number,
  o: GenOptions,
  rotate = 0,
  weight = "800",
) {
  if (!text.trim()) return;
  g.save();
  g.translate(cx, cy);
  g.rotate(rotate);
  const size = fitText(g, text, maxW, maxH, o.font, weight);
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.lineJoin = "round";
  g.lineWidth = size * 0.16;
  g.strokeStyle = mix(o.colors[1], "#000000", 0.5);
  g.strokeText(text, 0, 0);
  const grad = g.createLinearGradient(0, -size / 2, 0, size / 2);
  grad.addColorStop(0, mix(o.colors[2], "#ffffff", 0.45));
  grad.addColorStop(0.55, o.colors[2]);
  grad.addColorStop(1, mix(o.colors[2], "#000000", 0.25));
  g.fillStyle = grad;
  g.shadowColor = "rgba(0,0,0,.45)";
  g.shadowBlur = size * 0.15;
  g.shadowOffsetY = size * 0.05;
  g.fillText(text, 0, 0);
  g.restore();
}

function drawCover(g: CanvasRenderingContext2D, img: CanvasImageSource & { width: number; height: number }, x: number, y: number, w: number, h: number, radius: number) {
  const k = Math.max(w / img.width, h / img.height);
  const dw = img.width * k;
  const dh = img.height * k;
  g.save();
  g.beginPath();
  g.roundRect(x, y, w, h, radius);
  g.clip();
  g.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  g.restore();
}

function frameRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, o: GenOptions, strong = true) {
  const t = Math.max(2, Math.min(w, h) * (strong ? 0.035 : 0.02));
  const r = Math.min(w, h) * 0.04;
  g.save();
  const grad = g.createLinearGradient(x, y, x + w, y + h);
  grad.addColorStop(0, mix(o.colors[2], "#ffffff", 0.35));
  grad.addColorStop(0.5, o.colors[2]);
  grad.addColorStop(1, mix(o.colors[2], "#000000", 0.35));
  g.strokeStyle = grad;
  g.lineWidth = t;
  g.beginPath();
  g.roundRect(x + t / 2, y + t / 2, w - t, h - t, r);
  g.stroke();
  if (strong) {
    g.lineWidth = Math.max(1, t * 0.25);
    g.strokeStyle = mix(o.colors[2], "#ffffff", 0.6);
    g.beginPath();
    g.roundRect(x + t * 1.7, y + t * 1.7, w - t * 3.4, h - t * 3.4, r * 0.7);
    g.stroke();
  }
  g.restore();
}

// ---------- rendu ----------

export interface GenLayer {
  name: string;
  canvas: HTMLCanvasElement;
  blend: string;
  opacity: number;
  visible: boolean;
}

/** Calcule tous les calques du template. */
export function generate(o: GenOptions): GenLayer[] {
  const t = TEMPLATES.find((x) => x.id === o.template)!;
  const W = o.width;
  const H = o.height;
  const zones = zonesFor(t, W, H, o.faces, o.flipY ?? true);
  const [c1, c2, c3] = o.colors;
  const base = canvas(W, H);
  const pat = canvas(W, H);
  const frame = canvas(W, H);
  const art = canvas(W, H);
  const title = canvas(W, H);
  const sub = canvas(W, H);
  const shine = canvas(W, H);
  const gb = base.getContext("2d")!;
  const gp = pat.getContext("2d")!;
  const gf = frame.getContext("2d")!;
  const ga = art.getContext("2d")!;
  const gt = title.getContext("2d")!;
  const gs = sub.getContext("2d")!;
  const gh = shine.getContext("2d")!;
  const unit = Math.max(...zones.map((z) => Math.min(z.w, z.h)));
  const wood = o.pattern === "wood";

  zones.forEach((z, zi) => {
    const { x, y, w, h, role } = z;
    const m = Math.min(w, h);
    // Fond : dégradé sur les grandes faces, plus sombre sur les côtés.
    const grad = gb.createLinearGradient(x, y, x, y + h);
    if (wood) {
      grad.addColorStop(0, mix(c1, "#a0703f", 0.85));
      grad.addColorStop(1, mix(c2, "#6b4524", 0.85));
    } else if (role === "hero" || role === "back") {
      grad.addColorStop(0, mix(c1, "#ffffff", 0.12));
      grad.addColorStop(1, c2);
    } else {
      grad.addColorStop(0, mix(c1, c2, 0.55));
      grad.addColorStop(1, mix(c2, "#000000", 0.25));
    }
    gb.fillStyle = grad;
    gb.fillRect(x - 1, y - 1, w + 2, h + 2);
    if (role === "hero" && !wood && t.id !== "floor") {
      // Halo au centre de la face avant.
      const rg = gb.createRadialGradient(x + w / 2, y + h * 0.4, 0, x + w / 2, y + h * 0.4, Math.max(w, h) * 0.6);
      rg.addColorStop(0, mix(c3, "#ffffff", 0.3) + "aa");
      rg.addColorStop(1, "#00000000");
      gb.fillStyle = rg;
      gb.fillRect(x, y, w, h);
    }

    // Motif.
    const scale = t.id === "floor" || t.id === "wall" || wood ? unit / 10 : Math.max(m / 9, unit / 30);
    const tile = t.id === "floor" || t.id === "wall";
    drawPattern(gp, o.pattern, x, y, w, h, wood ? "#2b1708" : tile ? mix(c2, "#000000", 0.45) : c3, scale, 11 + zi * 13);

    if (wood || t.id === "floor" || t.id === "wall") return;
    const pad = m * 0.06;

    // Cadres.
    if (o.frame && m > unit * 0.12) frameRect(gf, x, y, w, h, o, role === "hero" || role === "back");

    // Contenu par rôle.
    if (t.id === "card" && (role === "hero" || role === "back")) {
      if (role === "hero") {
        const ix = x + w * 0.09;
        const iy = y + h * 0.15;
        const iw = w * 0.82;
        const ih = h * 0.42;
        ga.fillStyle = mix(c2, "#000000", 0.3);
        ga.fillRect(ix, iy, iw, ih);
        if (o.image) drawCover(ga, o.image, ix, iy, iw, ih, 0);
        gf.strokeStyle = c3;
        gf.lineWidth = Math.max(2, m * 0.012);
        gf.strokeRect(ix, iy, iw, ih);
        // Bandeau du nom et zone de texte.
        gf.fillStyle = mix(c2, "#000000", 0.35) + "cc";
        gf.fillRect(x + w * 0.07, y + h * 0.045, w * 0.86, h * 0.085);
        gf.fillStyle = mix(c3, "#ffffff", 0.75) + "e6";
        gf.beginPath();
        gf.roundRect(x + w * 0.09, y + h * 0.62, w * 0.82, h * 0.3, m * 0.02);
        gf.fill();
        drawTitle(gt, o.title, x + w / 2, y + h * 0.0875, w * 0.8, h * 0.06, o);
        gs.fillStyle = mix(c2, "#000000", 0.4);
        fitText(gs, o.subtitle || "Effet de la carte", w * 0.74, h * 0.04, o.font, "600");
        gs.textAlign = "center";
        gs.textBaseline = "middle";
        gs.fillText(o.subtitle || "Effet de la carte", x + w / 2, y + h * 0.7);
      } else {
        // Verso : emblème central.
        const R = m * 0.28;
        const rg = gf.createRadialGradient(x + w / 2, y + h / 2, R * 0.2, x + w / 2, y + h / 2, R);
        rg.addColorStop(0, mix(c3, "#ffffff", 0.5));
        rg.addColorStop(1, c3);
        gf.fillStyle = rg;
        gf.beginPath();
        gf.ellipse(x + w / 2, y + h / 2, R, R * 1.25, 0, 0, Math.PI * 2);
        gf.fill();
        drawTitle(gt, o.title, x + w / 2, y + h / 2, R * 1.7, R * 0.45, o, -0.25);
      }
    } else if (role === "hero") {
      const big = m > unit * 0.45;
      if (big && o.image) {
        const iw = w - pad * 4;
        const ih = h * (t.id === "poster" ? 0.58 : 0.5);
        drawCover(ga, o.image, x + pad * 2, y + h * 0.27, iw, ih, m * 0.03);
      }
      const titleY = big ? y + h * 0.15 : y + h / 2;
      const titleH = big ? h * 0.13 : h * 0.5;
      if (t.id === "banner") drawTitle(gt, o.title, x + w / 2, y + h * 0.45, w * 0.8, h * 0.42, o);
      else drawTitle(gt, o.title, x + w / 2, titleY, w - pad * 4, titleH, o);
      if (o.subtitle && big) {
        const sy = t.id === "banner" ? y + h * 0.8 : y + h * 0.87;
        gs.fillStyle = mix(c3, "#ffffff", 0.7);
        fitText(gs, o.subtitle, w * 0.75, h * (t.id === "banner" ? 0.14 : 0.06), o.font, "700");
        gs.textAlign = "center";
        gs.textBaseline = "middle";
        gs.shadowColor = "rgba(0,0,0,.6)";
        gs.shadowBlur = 6;
        gs.fillText(o.subtitle, x + w / 2, sy);
        gs.shadowBlur = 0;
      }
    } else if (role === "back") {
      drawTitle(gt, o.title, x + w / 2, y + h * 0.18, w - pad * 4, h * 0.09, o);
      if (o.subtitle) {
        gs.fillStyle = mix(c3, "#ffffff", 0.7);
        fitText(gs, o.subtitle, w * 0.7, h * 0.05, o.font, "600");
        gs.textAlign = "center";
        gs.textBaseline = "middle";
        gs.fillText(o.subtitle, x + w / 2, y + h * 0.32);
      }
    } else if (role === "side" && m > unit * 0.08) {
      // Nom à la verticale sur les côtés.
      const vertical = h > w;
      drawTitle(gt, o.title, x + w / 2, y + h / 2, (vertical ? h : w) * 0.8, (vertical ? w : h) * 0.55, o, vertical ? -Math.PI / 2 : 0);
    } else if ((role === "top" || role === "plain") && m > unit * 0.25) {
      drawTitle(gt, o.title, x + w / 2, y + h / 2, w * 0.8, h * 0.45, o);
    }

    // Booster / pack : soudures crantées en haut et en bas.
    if ((t.id === "pack" || t.id === "booster") && (role === "hero" || role === "back")) {
      const sh = h * (t.id === "pack" ? 0.07 : 0.045);
      for (const yy of [y, y + h - sh]) {
        const sg = gf.createLinearGradient(0, yy, 0, yy + sh);
        sg.addColorStop(0, mix(c3, "#ffffff", 0.4));
        sg.addColorStop(1, mix(c3, "#000000", 0.2));
        gf.fillStyle = sg;
        gf.fillRect(x, yy, w, sh);
        gf.strokeStyle = mix(c3, "#000000", 0.35);
        gf.lineWidth = Math.max(1, sh * 0.06);
        for (let xx = x; xx < x + w; xx += sh * 0.35) {
          gf.beginPath();
          gf.moveTo(xx, yy + sh * 0.15);
          gf.lineTo(xx, yy + sh * 0.85);
          gf.stroke();
        }
      }
    }
  });

  // Mur : titre peint au centre.
  if (t.id === "wall" && o.title.trim()) {
    const z = zones[0];
    drawTitle(gt, o.title, z.x + z.w / 2, z.y + z.h * 0.35, z.w * 0.7, z.h * 0.16, o);
  }

  // Finition.
  if (o.finish !== "none") {
    for (const z of zones) {
      if (t.id === "floor" || wood) break;
      const g2 = gh.createLinearGradient(z.x, z.y, z.x + z.w, z.y + z.h);
      if (o.finish === "holo") {
        const cols = ["#ff0080", "#ffbf00", "#40ff00", "#00e5ff", "#7a00ff", "#ff0080"];
        cols.forEach((c, i) => g2.addColorStop(i / (cols.length - 1), c));
      } else if (o.finish === "foil") {
        g2.addColorStop(0, "#ffffff00");
        g2.addColorStop(0.35, "#ffffff");
        g2.addColorStop(0.5, mix(c3, "#ffffff", 0.3));
        g2.addColorStop(0.65, "#ffffff");
        g2.addColorStop(1, "#ffffff00");
      } else {
        g2.addColorStop(0, "#ffffff00");
        g2.addColorStop(0.42, "#ffffff00");
        g2.addColorStop(0.5, "#ffffff");
        g2.addColorStop(0.58, "#ffffff00");
        g2.addColorStop(1, "#ffffff00");
      }
      gh.fillStyle = g2;
      gh.fillRect(z.x, z.y, z.w, z.h);
    }
  }

  const tileLike = t.id === "floor" || t.id === "wall" || wood;
  const layers: GenLayer[] = [
    { name: "Fond", canvas: base, blend: "source-over", opacity: 1, visible: true },
    { name: "Motif", canvas: pat, blend: tileLike ? "multiply" : "overlay", opacity: tileLike ? 0.6 : 0.45, visible: o.pattern !== "none" },
    { name: "Cadres", canvas: frame, blend: "source-over", opacity: 1, visible: true },
    { name: "Illustration", canvas: art, blend: "source-over", opacity: 1, visible: true },
    { name: "Titre", canvas: title, blend: "source-over", opacity: 1, visible: true },
    { name: "Sous-titre", canvas: sub, blend: "source-over", opacity: 1, visible: true },
    {
      name: o.finish === "holo" ? "Reflet holo" : o.finish === "foil" ? "Reflet foil" : "Reflet",
      canvas: shine,
      blend: o.finish === "holo" ? "color-dodge" : "screen",
      opacity: o.finish === "holo" ? 0.35 : o.finish === "foil" ? 0.3 : 0.22,
      visible: o.finish !== "none",
    },
  ];
  if (o.reference) {
    const ref = canvas(W, H);
    ref.getContext("2d")!.drawImage(o.reference, 0, 0, W, H);
    layers.unshift({ name: "Original (référence)", canvas: ref, blend: "source-over", opacity: 1, visible: false });
  }
  return layers;
}

/** Aplatit les calques (aperçu). */
export function flatten(layers: GenLayer[], w: number, h: number, target?: HTMLCanvasElement) {
  const c = target ?? canvas(w, h);
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  g.clearRect(0, 0, w, h);
  for (const l of layers) {
    if (!l.visible) continue;
    g.globalAlpha = l.opacity;
    g.globalCompositeOperation = l.blend as GlobalCompositeOperation;
    g.drawImage(l.canvas, 0, 0, w, h);
  }
  g.globalAlpha = 1;
  g.globalCompositeOperation = "source-over";
  return c;
}
