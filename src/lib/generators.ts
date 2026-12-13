/**
 * Phase 5 : générateurs de textures à partir de templates.
 *
 * Chaque template connaît le patron de son modèle 3D (zones des faces dans la
 * texture). Le générateur peint chaque face selon son rôle (face avant, dos,
 * côtés, dessus…) et rend un document à calques séparés, modifiables ensuite.
 */
import { builtinModel, type UvFace } from "./scene3d";

export type TemplateId =
  | "card"
  | "cardback"
  | "booster"
  | "pack"
  | "box"
  | "deckbox"
  | "display"
  | "poster"
  | "banner"
  | "sign"
  | "playmat"
  | "pricetag"
  | "logo"
  | "shelf"
  | "wall"
  | "floor";
export type PatternId =
  | "none"
  | "rays"
  | "dots"
  | "stripes"
  | "hex"
  | "stars"
  | "checker"
  | "waves"
  | "diamonds"
  | "circuit"
  | "scales"
  | "confetti"
  | "wood"
  | "bricks"
  | "tiles"
  | "grain";
export type Finish = "none" | "gloss" | "holo" | "foil" | "glitter";
export type BgType = "linear" | "diagonal" | "radial" | "tri" | "solid" | "none";
export type TitleFx = "gradient" | "metal" | "neon" | "fire" | "emboss" | "outline" | "flat";
export type TitlePos = "top" | "center" | "bottom";
export type ImageShape = "window" | "rounded" | "circle" | "diamond" | "hex" | "arch" | "full";
export type FrameStyle = "none" | "simple" | "double" | "ornate" | "tech" | "bulbs";
export type BadgeId = "new" | "limited" | "first" | "count" | "rarity" | "price" | "custom";
export type Role = "hero" | "back" | "side" | "top" | "bottom" | "plain" | "empty";

export interface Template {
  id: TemplateId;
  name: string;
  group: "Cartes" | "Emballages" | "Boutique" | "Décor";
  desc: string;
  /** Modèle intégré dont on reprend le patron (null = une seule face plane). */
  model: string | null;
  size: [number, number];
  pattern: PatternId;
  titled: boolean;
  /** Valeurs par défaut propres au template. */
  defaults?: Partial<GenOptions>;
}

export const TEMPLATES: Template[] = [
  { id: "card", name: "Carte", group: "Cartes", desc: "Recto avec cadre, fenêtre d'illustration, nom et zone de texte, verso assorti.", model: "card", size: [1024, 1024], pattern: "rays", titled: true, defaults: { subtitle: "Inflige 30 dégâts. Pioche une carte." } },
  { id: "cardback", name: "Dos de carte", group: "Cartes", desc: "Dos de carte symétrique avec emblème central, motif et bordure.", model: "card", size: [1024, 1024], pattern: "hex", titled: true, defaults: { imageShape: "circle", frame: "ornate" } },
  { id: "playmat", name: "Tapis de jeu", group: "Cartes", desc: "Tapis avec zones de jeu (deck, défausse, terrain) et grande illustration.", model: "playmat", size: [2048, 2048], pattern: "none", titled: true, defaults: { imageShape: "full" } },
  { id: "booster", name: "Booster", group: "Emballages", desc: "Sachet bombé : face avant avec logo et illustration, dos avec texte.", model: "booster", size: [1024, 1024], pattern: "rays", titled: true, defaults: { badges: [{ id: "count", text: "10 CARTES" }] } },
  { id: "pack", name: "Pack scellé", group: "Emballages", desc: "Comme le booster, avec de larges bandes de soudure crantées.", model: "booster", size: [1024, 1024], pattern: "stripes", titled: true },
  { id: "box", name: "Box de cartes", group: "Emballages", desc: "Boîte en croix : face, dos, côtés avec le nom à la verticale, dessus avec logo.", model: "box", size: [1024, 1024], pattern: "hex", titled: true, defaults: { badges: [{ id: "count", text: "36 BOOSTERS" }] } },
  { id: "deckbox", name: "Deck box", group: "Emballages", desc: "Petite boîte de rangement de deck, nom sur les côtés.", model: "deckbox", size: [1024, 1024], pattern: "scales", titled: true },
  { id: "display", name: "Display", group: "Boutique", desc: "Présentoir ouvert : fond, arrière décoré, côtés et devant avec le nom.", model: "display", size: [2048, 2048], pattern: "dots", titled: true },
  { id: "poster", name: "Poster", group: "Boutique", desc: "Affiche verticale avec grande illustration, titre et accroche.", model: "poster", size: [1024, 1024], pattern: "rays", titled: true, defaults: { badges: [{ id: "new", text: "NOUVEAU" }] } },
  { id: "banner", name: "Bannière", group: "Boutique", desc: "Bandeau horizontal 3:1 pour une enseigne ou un mur de boutique.", model: null, size: [2048, 683], pattern: "stripes", titled: true },
  { id: "sign", name: "Enseigne", group: "Boutique", desc: "Panneau de boutique en relief, avec ampoules autour du nom.", model: "sign", size: [2048, 2048], pattern: "none", titled: true, defaults: { frame: "bulbs", titleFx: "neon" } },
  { id: "pricetag", name: "Étiquette de prix", group: "Boutique", desc: "Étiquette de rayon : prix en grand, nom du produit.", model: "pricetag", size: [1024, 1024], pattern: "none", titled: true, defaults: { title: "4,99 €", subtitle: "Booster Tetramon", titleFx: "flat" } },
  { id: "logo", name: "Logo", group: "Décor", desc: "Logo sur fond transparent : écusson, nom et sous-titre, à poser partout.", model: null, size: [1024, 1024], pattern: "none", titled: true, defaults: { bg: "none", frame: "none" } },
  { id: "shelf", name: "Étagère", group: "Décor", desc: "Bois pour les montants et les planches, fond décoré.", model: "shelf", size: [2048, 2048], pattern: "wood", titled: false },
  { id: "wall", name: "Mur", group: "Décor", desc: "Briques, papier peint ou carrelage, avec un titre peint en option.", model: "wall", size: [2048, 2048], pattern: "bricks", titled: false },
  { id: "floor", name: "Sol", group: "Décor", desc: "Texture de sol qui se répète sans raccord visible (carrelage, parquet…).", model: null, size: [1024, 1024], pattern: "tiles", titled: false },
];

export interface Style {
  id: string;
  name: string;
  colors: [string, string, string];
  pattern?: PatternId;
  finish: Finish;
  font: string;
  titleFx: TitleFx;
  frame: FrameStyle;
  bg: BgType;
}

export const FONTS: { name: string; css: string }[] = [
  { name: "Impact", css: "Impact, 'Arial Black', sans-serif" },
  { name: "Arial Black", css: "'Arial Black', Arial, sans-serif" },
  { name: "Segoe UI", css: "'Segoe UI', system-ui, sans-serif" },
  { name: "Georgia", css: "Georgia, 'Times New Roman', serif" },
  { name: "Times", css: "'Times New Roman', Times, serif" },
  { name: "Trebuchet", css: "'Trebuchet MS', sans-serif" },
  { name: "Verdana", css: "Verdana, sans-serif" },
  { name: "Comic", css: "'Comic Sans MS', 'Comic Neue', cursive" },
  { name: "Courier", css: "'Courier New', monospace" },
  { name: "Palatino", css: "'Palatino Linotype', Palatino, serif" },
];

export const STYLES: Style[] = [
  { id: "classic", name: "Classique", colors: ["#1f3a8a", "#0f172a", "#fbbf24"], finish: "gloss", font: FONTS[3].css, titleFx: "metal", frame: "double", bg: "linear" },
  { id: "neon", name: "Néon", colors: ["#7c3aed", "#0b0418", "#22d3ee"], pattern: "hex", finish: "gloss", font: FONTS[2].css, titleFx: "neon", frame: "tech", bg: "radial" },
  { id: "holo", name: "Holo", colors: ["#a78bfa", "#1e1b4b", "#f0abfc"], pattern: "stars", finish: "holo", font: FONTS[2].css, titleFx: "gradient", frame: "double", bg: "tri" },
  { id: "fire", name: "Feu", colors: ["#dc2626", "#450a0a", "#fb923c"], pattern: "rays", finish: "gloss", font: FONTS[0].css, titleFx: "fire", frame: "simple", bg: "radial" },
  { id: "ice", name: "Glace", colors: ["#38bdf8", "#0c4a6e", "#e0f2fe"], pattern: "diamonds", finish: "foil", font: FONTS[2].css, titleFx: "metal", frame: "double", bg: "diagonal" },
  { id: "nature", name: "Nature", colors: ["#16a34a", "#052e16", "#bef264"], pattern: "waves", finish: "gloss", font: FONTS[3].css, titleFx: "emboss", frame: "ornate", bg: "linear" },
  { id: "luxe", name: "Luxe", colors: ["#18181b", "#09090b", "#d4af37"], pattern: "diamonds", finish: "foil", font: FONTS[9].css, titleFx: "metal", frame: "ornate", bg: "radial" },
  { id: "retro", name: "Rétro", colors: ["#f97316", "#7c2d12", "#fef3c7"], pattern: "stripes", finish: "none", font: FONTS[1].css, titleFx: "outline", frame: "simple", bg: "linear" },
  { id: "cyber", name: "Cyber", colors: ["#0ea5e9", "#020617", "#a3e635"], pattern: "circuit", finish: "gloss", font: FONTS[8].css, titleFx: "neon", frame: "tech", bg: "diagonal" },
  { id: "candy", name: "Bonbon", colors: ["#f472b6", "#7e22ce", "#fde047"], pattern: "confetti", finish: "glitter", font: FONTS[7].css, titleFx: "outline", frame: "simple", bg: "tri" },
  { id: "ocean", name: "Océan", colors: ["#0891b2", "#082f49", "#5eead4"], pattern: "scales", finish: "gloss", font: FONTS[5].css, titleFx: "gradient", frame: "double", bg: "linear" },
  { id: "shadow", name: "Ténèbres", colors: ["#4c1d95", "#030014", "#c084fc"], pattern: "stars", finish: "holo", font: FONTS[4].css, titleFx: "neon", frame: "ornate", bg: "radial" },
];

export const PATTERNS: { id: PatternId; name: string }[] = [
  { id: "none", name: "Aucun" },
  { id: "rays", name: "Rayons" },
  { id: "dots", name: "Points" },
  { id: "stripes", name: "Rayures" },
  { id: "hex", name: "Hexagones" },
  { id: "stars", name: "Étoiles" },
  { id: "checker", name: "Damier" },
  { id: "waves", name: "Vagues" },
  { id: "diamonds", name: "Losanges" },
  { id: "circuit", name: "Circuit" },
  { id: "scales", name: "Écailles" },
  { id: "confetti", name: "Confettis" },
  { id: "wood", name: "Bois" },
  { id: "bricks", name: "Briques" },
  { id: "tiles", name: "Carrelage" },
  { id: "grain", name: "Grain" },
];

export const BADGES: { id: BadgeId; name: string; text: string }[] = [
  { id: "new", name: "Nouveau", text: "NOUVEAU" },
  { id: "limited", name: "Édition limitée", text: "ÉDITION LIMITÉE" },
  { id: "first", name: "1ère édition", text: "1ÈRE ÉDITION" },
  { id: "count", name: "Nombre de cartes", text: "10 CARTES" },
  { id: "rarity", name: "Rareté", text: "★★★" },
  { id: "price", name: "Prix", text: "4,99 €" },
  { id: "custom", name: "Texte libre", text: "PROMO" },
];

export interface Deco {
  sparkles: boolean;
  rays: boolean;
  bokeh: boolean;
  vignette: boolean;
  corners: boolean;
  glow: boolean;
  grain: boolean;
}

type Img = CanvasImageSource & { width: number; height: number };

export interface GenOptions {
  template: TemplateId;
  width: number;
  height: number;
  colors: [string, string, string];
  bg: BgType;
  pattern: PatternId;
  /** Échelle du motif (1 = normal). */
  patternScale: number;
  /** Opacité du motif en %. */
  patternOpacity: number;
  patternAngle: number;
  finish: Finish;
  finishStrength: number;
  font: string;
  titleFx: TitleFx;
  /** Taille du titre en % de la taille normale. */
  titleSize: number;
  titlePos: TitlePos;
  uppercase: boolean;
  title: string;
  subtitle: string;
  image: Img | null;
  imageShape: ImageShape;
  imageZoom: number;
  imageX: number;
  imageY: number;
  imageShadow: boolean;
  frame: FrameStyle;
  badges: { id: BadgeId; text: string }[];
  deco: Deco;
  seed: number;
  /** Rôle imposé par nom de face (sinon détecté d'après le nom). */
  faceRoles?: Record<string, Role>;
  faces?: UvFace[] | null;
  flipY?: boolean;
  reference?: Img | null;
}

export const DEFAULT_DECO: Deco = { sparkles: true, rays: false, bokeh: false, vignette: true, corners: false, glow: true, grain: false };

export function defaultOptions(t: Template, s: Style): GenOptions {
  return {
    template: t.id,
    width: t.size[0],
    height: t.size[1],
    colors: s.colors,
    bg: s.bg,
    pattern: ["shelf", "wall", "floor"].includes(t.id) ? t.pattern : (s.pattern ?? t.pattern),
    patternScale: 1,
    patternOpacity: 45,
    patternAngle: 0,
    finish: s.finish,
    finishStrength: 60,
    font: s.font,
    titleFx: s.titleFx,
    titleSize: 100,
    titlePos: "top",
    uppercase: true,
    title: t.titled ? "Tetramon" : "",
    subtitle: "10 cartes à collectionner",
    image: null,
    imageShape: "rounded",
    imageZoom: 100,
    imageX: 0,
    imageY: 0,
    imageShadow: true,
    frame: s.frame,
    badges: [],
    deco: { ...DEFAULT_DECO },
    seed: 7,
    ...t.defaults,
  };
}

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

export function mix(a: string, b: string, t: number) {
  const pa = parseInt(a.slice(1, 7), 16);
  const pb = parseInt(b.slice(1, 7), 16);
  const ch = (p: number, s: number) => (p >> s) & 255;
  const v = (s: number) => Math.round(ch(pa, s) * (1 - t) + ch(pb, s) * t);
  return `#${((1 << 24) | (v(16) << 16) | (v(8) << 8) | v(0)).toString(16).slice(1)}`;
}
const alpha = (hex: string, a: number) => hex.slice(0, 7) + Math.round(Math.max(0, Math.min(1, a)) * 255).toString(16).padStart(2, "0");

/** Générateur pseudo-aléatoire reproductible (même rendu à chaque aperçu). */
export function rng(seed: number) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

export function roleOf(name: string): Role {
  const parts = name.toLowerCase().split("·").map((s) => s.trim());
  const side = parts.length > 1 ? parts[parts.length - 1] : parts[0];
  if (/^(face|avant|front)/.test(side)) return "hero";
  if (/^(dos|arrière|back)/.test(side)) return "back";
  if (/^(gauche|droite|left|right)/.test(side)) return "side";
  if (/^(dessus|top)/.test(side)) return "top";
  if (/^(dessous|bottom)/.test(side)) return "bottom";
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
export function zonesFor(t: Template, w: number, h: number, faces?: UvFace[] | null, flipY = true, roles?: Record<string, Role>): Zone[] {
  let list = faces && faces.length ? faces : null;
  if (!list && t.model) list = builtinFaces(t.model);
  let zones: Zone[];
  if (!list) zones = [{ name: t.name, role: "hero", x: 0, y: 0, w, h }];
  else {
    zones = list.map((f) => {
      const ya = (flipY ? 1 - f.v0 : f.v0) * h;
      const yb = (flipY ? 1 - f.v1 : f.v1) * h;
      return { name: f.name, role: roleOf(f.name), x: f.u0 * w, y: Math.min(ya, yb), w: (f.u1 - f.u0) * w, h: Math.abs(yb - ya) };
    });
    // Patron d'un modèle du jeu : la plus grande face devient la face avant si aucune n'est nommée ainsi.
    if (faces && !zones.some((z) => z.role === "hero") && zones.length) {
      const big = zones.reduce((a, b) => (a.w * a.h >= b.w * b.h ? a : b));
      big.role = "hero";
    }
  }
  if (roles) for (const z of zones) if (roles[z.name]) z.role = roles[z.name];
  return zones.filter((z) => z.w >= 1 && z.h >= 1);
}

// ---------- motifs ----------

function drawPattern(g: CanvasRenderingContext2D, p: PatternId, x: number, y: number, w: number, h: number, color: string, scale: number, angle: number, seed: number) {
  const r = rng(seed);
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.fillStyle = color;
  g.strokeStyle = color;
  const s = Math.max(4, scale);
  // Rotation autour du centre de la zone, sur une surface agrandie pour tout couvrir.
  const cx = x + w / 2;
  const cy = y + h / 2;
  let X = x;
  let Y = y;
  let W = w;
  let H = h;
  if (angle && !["rays", "tiles", "wood", "bricks"].includes(p)) {
    g.translate(cx, cy);
    g.rotate((angle * Math.PI) / 180);
    g.translate(-cx, -cy);
    const d = Math.hypot(w, h);
    X = cx - d / 2;
    Y = cy - d / 2;
    W = d;
    H = d;
  }
  switch (p) {
    case "rays": {
      const ry = y + h * 0.42;
      const R = Math.hypot(w, h);
      const n = Math.max(8, Math.round(28 / Math.max(0.4, scale / (Math.min(w, h) / 9))));
      const a0 = (angle * Math.PI) / 180;
      for (let i = 0; i < n; i += 2) {
        const b0 = a0 + (i / n) * Math.PI * 2;
        const b1 = a0 + ((i + 1) / n) * Math.PI * 2;
        g.beginPath();
        g.moveTo(cx, ry);
        g.lineTo(cx + Math.cos(b0) * R, ry + Math.sin(b0) * R);
        g.lineTo(cx + Math.cos(b1) * R, ry + Math.sin(b1) * R);
        g.closePath();
        g.fill();
      }
      break;
    }
    case "dots":
      for (let yy = Y, row = 0; yy < Y + H + s; yy += s, row++)
        for (let xx = X + (row % 2 ? s / 2 : 0); xx < X + W + s; xx += s) {
          g.beginPath();
          g.arc(xx, yy, s * 0.22, 0, Math.PI * 2);
          g.fill();
        }
      break;
    case "stripes":
      g.lineWidth = s * 0.35;
      for (let k = -H; k < W + H; k += s) {
        g.beginPath();
        g.moveTo(X + k, Y);
        g.lineTo(X + k + H, Y + H);
        g.stroke();
      }
      break;
    case "hex": {
      const R = s * 0.6;
      const dx = R * Math.sqrt(3);
      g.lineWidth = Math.max(1, s * 0.06);
      for (let yy = Y - R, row = 0; yy < Y + H + R; yy += R * 1.5, row++)
        for (let xx = X - dx + (row % 2 ? dx / 2 : 0); xx < X + W + dx; xx += dx) {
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
      const n = Math.round((W * H) / (s * s * 2.5));
      for (let i = 0; i < n; i++) star(g, X + r() * W, Y + r() * H, s * (0.12 + r() * 0.3), 4);
      break;
    }
    case "checker":
      for (let yy = Y, i = 0; yy < Y + H; yy += s, i++) for (let xx = X + (i % 2) * s; xx < X + W; xx += s * 2) g.fillRect(xx, yy, s, s);
      break;
    case "waves":
      g.lineWidth = Math.max(1, s * 0.12);
      for (let yy = Y; yy < Y + H + s; yy += s * 0.6) {
        g.beginPath();
        for (let xx = X; xx <= X + W; xx += 4) g.lineTo(xx, yy + Math.sin(((xx - X) / s) * 1.4) * s * 0.18);
        g.stroke();
      }
      break;
    case "diamonds":
      g.lineWidth = Math.max(1, s * 0.05);
      for (let yy = Y, row = 0; yy < Y + H + s; yy += s / 2, row++)
        for (let xx = X + (row % 2 ? s / 2 : 0); xx < X + W + s; xx += s) {
          g.beginPath();
          g.moveTo(xx, yy - s / 2);
          g.lineTo(xx + s / 2, yy);
          g.lineTo(xx, yy + s / 2);
          g.lineTo(xx - s / 2, yy);
          g.closePath();
          if ((row + Math.round(xx / s)) % 3 === 0) g.fill();
          else g.stroke();
        }
      break;
    case "circuit": {
      g.lineWidth = Math.max(1, s * 0.06);
      const n = Math.round((W * H) / (s * s * 1.2));
      for (let i = 0; i < n; i++) {
        let px = X + Math.round((r() * W) / (s / 2)) * (s / 2);
        let py = Y + Math.round((r() * H) / (s / 2)) * (s / 2);
        g.beginPath();
        g.moveTo(px, py);
        for (let k = 0; k < 3; k++) {
          const len = (s / 2) * (1 + Math.floor(r() * 3));
          if (r() < 0.5) px += r() < 0.5 ? len : -len;
          else py += r() < 0.5 ? len : -len;
          g.lineTo(px, py);
        }
        g.stroke();
        g.beginPath();
        g.arc(px, py, s * 0.09, 0, Math.PI * 2);
        g.fill();
      }
      break;
    }
    case "scales":
      g.lineWidth = Math.max(1, s * 0.06);
      for (let yy = Y, row = 0; yy < Y + H + s; yy += s * 0.5, row++)
        for (let xx = X + (row % 2 ? s / 2 : 0); xx < X + W + s; xx += s) {
          g.beginPath();
          g.arc(xx, yy, s / 2, 0, Math.PI);
          g.stroke();
        }
      break;
    case "confetti": {
      const n = Math.round((W * H) / (s * s * 1.5));
      for (let i = 0; i < n; i++) {
        g.save();
        g.translate(X + r() * W, Y + r() * H);
        g.rotate(r() * Math.PI);
        g.globalAlpha = 0.5 + r() * 0.5;
        g.fillRect(-s * 0.18, -s * 0.06, s * 0.36, s * 0.12);
        g.restore();
      }
      break;
    }
    case "wood": {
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

function star(g: CanvasRenderingContext2D, cx: number, cy: number, R: number, points = 5, inner = 0.4) {
  g.beginPath();
  for (let k = 0; k < points * 2; k++) {
    const rad = k % 2 ? R * inner : R;
    const a = (k * Math.PI) / points - Math.PI / 2;
    g.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
  }
  g.closePath();
  g.fill();
}

// ---------- textes ----------

function fitText(g: CanvasRenderingContext2D, text: string, maxW: number, maxH: number, font: string, weight = "800") {
  let size = maxH;
  g.font = `${weight} ${size}px ${font}`;
  const w = g.measureText(text).width;
  if (w > maxW) size = Math.max(4, (size * maxW) / w);
  g.font = `${weight} ${size}px ${font}`;
  return size;
}

function drawTitle(g: CanvasRenderingContext2D, raw: string, cx: number, cy: number, maxW: number, maxH: number, o: GenOptions, rotate = 0, weight = "800") {
  const text = o.uppercase ? raw.toUpperCase() : raw;
  if (!text.trim()) return;
  const [c1, c2, c3] = o.colors;
  g.save();
  g.translate(cx, cy);
  g.rotate(rotate);
  const size = fitText(g, text, maxW, maxH * (o.titleSize / 100), o.font, weight);
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.lineJoin = "round";
  const dark = mix(c2, "#000000", 0.55);
  const vgrad = (stops: [number, string][]) => {
    const gr = g.createLinearGradient(0, -size / 2, 0, size / 2);
    for (const [t, c] of stops) gr.addColorStop(t, c);
    return gr;
  };
  switch (o.titleFx) {
    case "neon":
      g.shadowColor = c3;
      for (const b of [size * 0.6, size * 0.3, size * 0.12]) {
        g.shadowBlur = b;
        g.fillStyle = c3;
        g.fillText(text, 0, 0);
      }
      g.shadowBlur = 0;
      g.fillStyle = mix(c3, "#ffffff", 0.75);
      g.fillText(text, 0, 0);
      break;
    case "metal":
      g.lineWidth = size * 0.16;
      g.strokeStyle = dark;
      g.strokeText(text, 0, 0);
      g.lineWidth = size * 0.06;
      g.strokeStyle = mix(c3, "#ffffff", 0.5);
      g.strokeText(text, 0, 0);
      g.fillStyle = vgrad([
        [0, "#ffffff"],
        [0.35, mix(c3, "#ffffff", 0.3)],
        [0.5, mix(c3, "#000000", 0.35)],
        [0.62, c3],
        [1, mix(c3, "#ffffff", 0.55)],
      ]);
      g.shadowColor = "rgba(0,0,0,.5)";
      g.shadowBlur = size * 0.12;
      g.shadowOffsetY = size * 0.05;
      g.fillText(text, 0, 0);
      break;
    case "fire":
      g.shadowColor = "#ff5a00";
      g.shadowBlur = size * 0.4;
      g.lineWidth = size * 0.14;
      g.strokeStyle = "#3a0800";
      g.strokeText(text, 0, 0);
      g.fillStyle = vgrad([
        [0, "#fff7ae"],
        [0.4, "#ffd000"],
        [0.75, "#ff5a00"],
        [1, "#b30000"],
      ]);
      g.fillText(text, 0, 0);
      break;
    case "emboss":
      for (let k = Math.round(size * 0.1); k > 0; k--) {
        g.fillStyle = mix(c3, "#000000", 0.55);
        g.fillText(text, k * 0.6, k);
      }
      g.fillStyle = vgrad([
        [0, mix(c3, "#ffffff", 0.4)],
        [1, c3],
      ]);
      g.fillText(text, 0, 0);
      break;
    case "outline":
      g.lineWidth = size * 0.3;
      g.strokeStyle = dark;
      g.strokeText(text, 0, 0);
      g.lineWidth = size * 0.16;
      g.strokeStyle = mix(c3, "#ffffff", 0.85);
      g.strokeText(text, 0, 0);
      g.fillStyle = c1;
      g.fillText(text, 0, 0);
      break;
    case "flat":
      g.fillStyle = c3;
      g.fillText(text, 0, 0);
      break;
    case "gradient":
    default:
      g.lineWidth = size * 0.16;
      g.strokeStyle = dark;
      g.strokeText(text, 0, 0);
      g.fillStyle = vgrad([
        [0, mix(c3, "#ffffff", 0.45)],
        [0.55, c3],
        [1, mix(c3, "#000000", 0.25)],
      ]);
      g.shadowColor = "rgba(0,0,0,.45)";
      g.shadowBlur = size * 0.15;
      g.shadowOffsetY = size * 0.05;
      g.fillText(text, 0, 0);
  }
  g.restore();
}

function drawText(g: CanvasRenderingContext2D, text: string, cx: number, cy: number, maxW: number, maxH: number, color: string, o: GenOptions, weight = "700") {
  if (!text.trim()) return;
  g.save();
  fitText(g, text, maxW, maxH, o.font, weight);
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = color;
  g.shadowColor = "rgba(0,0,0,.55)";
  g.shadowBlur = maxH * 0.25;
  g.fillText(text, cx, cy);
  g.restore();
}

// ---------- illustration ----------

function shapePath(g: CanvasRenderingContext2D, shape: ImageShape, x: number, y: number, w: number, h: number) {
  g.beginPath();
  const m = Math.min(w, h);
  switch (shape) {
    case "circle":
      g.ellipse(x + w / 2, y + h / 2, m / 2, m / 2, 0, 0, Math.PI * 2);
      break;
    case "diamond":
      g.moveTo(x + w / 2, y);
      g.lineTo(x + w, y + h / 2);
      g.lineTo(x + w / 2, y + h);
      g.lineTo(x, y + h / 2);
      g.closePath();
      break;
    case "hex":
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        g.lineTo(x + w / 2 + (Math.cos(a) * w) / 2, y + h / 2 + (Math.sin(a) * h) / 2);
      }
      g.closePath();
      break;
    case "arch":
      g.moveTo(x, y + h);
      g.lineTo(x, y + Math.min(h, w / 2));
      g.arc(x + w / 2, y + Math.min(h, w / 2), w / 2, Math.PI, 0);
      g.lineTo(x + w, y + h);
      g.closePath();
      break;
    case "rounded":
      g.roundRect(x, y, w, h, m * 0.08);
      break;
    default:
      g.rect(x, y, w, h);
  }
}

function drawArt(ga: CanvasRenderingContext2D, gf: CanvasRenderingContext2D, img: Img | null, x: number, y: number, w: number, h: number, o: GenOptions, placeholder = true) {
  const shape = o.imageShape;
  if (shape === "circle") {
    const m = Math.min(w, h);
    x += (w - m) / 2;
    y += (h - m) / 2;
    w = h = m;
  }
  if (!img && !placeholder) return;
  ga.save();
  if (o.imageShadow && shape !== "full") {
    ga.save();
    ga.shadowColor = "rgba(0,0,0,.6)";
    ga.shadowBlur = Math.min(w, h) * 0.06;
    ga.shadowOffsetY = Math.min(w, h) * 0.02;
    shapePath(ga, shape, x, y, w, h);
    ga.fillStyle = "#000";
    ga.fill();
    ga.restore();
  }
  shapePath(ga, shape, x, y, w, h);
  ga.clip();
  const [c1, c2, c3] = o.colors;
  if (img) {
    const k = Math.max(w / img.width, h / img.height) * (o.imageZoom / 100);
    const dw = img.width * k;
    const dh = img.height * k;
    ga.drawImage(img, x + (w - dw) / 2 + (o.imageX / 100) * w * 0.5, y + (h - dh) / 2 + (o.imageY / 100) * h * 0.5, dw, dh);
  } else {
    // Pas d'image : fond d'illustration stylisé, à remplacer ensuite.
    const rg = ga.createRadialGradient(x + w / 2, y + h * 0.45, 0, x + w / 2, y + h / 2, Math.max(w, h) * 0.7);
    rg.addColorStop(0, mix(c3, "#ffffff", 0.5));
    rg.addColorStop(0.5, c1);
    rg.addColorStop(1, mix(c2, "#000000", 0.4));
    ga.fillStyle = rg;
    ga.fillRect(x, y, w, h);
    ga.fillStyle = alpha(mix(c3, "#ffffff", 0.6), 0.45);
    star(ga, x + w / 2, y + h / 2, Math.min(w, h) * 0.22, 5, 0.45);
  }
  ga.restore();
  if (shape !== "full" && o.frame !== "none") {
    gf.save();
    shapePath(gf, shape, x, y, w, h);
    gf.lineWidth = Math.max(2, Math.min(w, h) * 0.025);
    gf.strokeStyle = c3;
    gf.stroke();
    gf.restore();
  }
}

// ---------- cadres ----------

function frameRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, o: GenOptions, strong: boolean, seed: number) {
  if (o.frame === "none") return;
  const c3 = o.colors[2];
  const m = Math.min(w, h);
  const t = Math.max(2, m * (strong ? 0.035 : 0.02));
  const r = m * 0.04;
  g.save();
  const grad = g.createLinearGradient(x, y, x + w, y + h);
  grad.addColorStop(0, mix(c3, "#ffffff", 0.35));
  grad.addColorStop(0.5, c3);
  grad.addColorStop(1, mix(c3, "#000000", 0.35));
  g.strokeStyle = grad;
  g.fillStyle = grad;
  g.lineWidth = t;
  g.beginPath();
  g.roundRect(x + t / 2, y + t / 2, w - t, h - t, o.frame === "tech" ? 0 : r);
  g.stroke();
  if (o.frame === "double" || o.frame === "ornate" || o.frame === "bulbs") {
    g.lineWidth = Math.max(1, t * 0.25);
    g.strokeStyle = mix(c3, "#ffffff", 0.6);
    g.beginPath();
    g.roundRect(x + t * 1.7, y + t * 1.7, w - t * 3.4, h - t * 3.4, r * 0.7);
    g.stroke();
  }
  if (o.frame === "ornate" && strong) {
    // Fleurons dans les coins.
    for (const [cx, cy, a] of [
      [x + t * 2.2, y + t * 2.2, 0],
      [x + w - t * 2.2, y + t * 2.2, Math.PI / 2],
      [x + w - t * 2.2, y + h - t * 2.2, Math.PI],
      [x + t * 2.2, y + h - t * 2.2, -Math.PI / 2],
    ] as const) {
      g.save();
      g.translate(cx, cy);
      g.rotate(a);
      const L = m * 0.12;
      g.lineWidth = Math.max(1, t * 0.35);
      g.strokeStyle = grad;
      g.beginPath();
      g.moveTo(0, L);
      g.quadraticCurveTo(0, 0, L, 0);
      g.moveTo(L * 0.2, L * 0.6);
      g.quadraticCurveTo(L * 0.2, L * 0.2, L * 0.6, L * 0.2);
      g.stroke();
      g.beginPath();
      g.arc(L * 0.1, L * 0.1, t * 0.5, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
  }
  if (o.frame === "tech" && strong) {
    // Encoches et traits techniques.
    g.lineWidth = Math.max(1, t * 0.4);
    const L = m * 0.14;
    for (const [px, py, sx, sy] of [
      [x, y, 1, 1],
      [x + w, y, -1, 1],
      [x + w, y + h, -1, -1],
      [x, y + h, 1, -1],
    ] as const) {
      g.beginPath();
      g.moveTo(px + sx * t * 2, py + sy * (L + t * 2));
      g.lineTo(px + sx * t * 2, py + sy * t * 2);
      g.lineTo(px + sx * (L + t * 2), py + sy * t * 2);
      g.stroke();
    }
    g.fillRect(x + w * 0.4, y + t * 0.2, w * 0.2, t * 0.8);
    g.fillRect(x + w * 0.4, y + h - t, w * 0.2, t * 0.8);
  }
  if (o.frame === "bulbs" && strong) {
    const step = m * 0.07;
    const R = step * 0.22;
    const r2 = rng(seed);
    const pts: [number, number][] = [];
    for (let xx = x + step; xx < x + w - step / 2; xx += step) pts.push([xx, y + t * 3], [xx, y + h - t * 3]);
    for (let yy = y + step * 1.5; yy < y + h - step; yy += step) pts.push([x + t * 3, yy], [x + w - t * 3, yy]);
    for (const [px, py] of pts) {
      const on = r2() > 0.12;
      const bg = g.createRadialGradient(px, py, 0, px, py, R * 2.4);
      bg.addColorStop(0, on ? "#fffbe6" : "#7a6a40");
      bg.addColorStop(0.4, on ? alpha("#ffd36b", 0.9) : "#5a4a30");
      bg.addColorStop(1, "#ffd36b00");
      g.fillStyle = bg;
      g.beginPath();
      g.arc(px, py, R * 2.4, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.restore();
}

// ---------- badges ----------

function drawBadge(g: CanvasRenderingContext2D, b: { id: BadgeId; text: string }, slot: number, x: number, y: number, w: number, h: number, o: GenOptions) {
  const m = Math.min(w, h);
  const [, c2, c3] = o.colors;
  const text = b.text.trim();
  if (!text) return;
  g.save();
  switch (b.id) {
    case "new":
    case "custom": {
      // Explosion étoilée dans un coin.
      const R = m * 0.15;
      const cx = slot % 2 ? x + R * 1.2 : x + w - R * 1.2;
      const cy = y + R * 1.3 + Math.floor(slot / 2) * R * 2.4;
      g.translate(cx, cy);
      g.rotate(-0.25);
      g.fillStyle = "#ffd21a";
      g.shadowColor = "rgba(0,0,0,.5)";
      g.shadowBlur = R * 0.3;
      star(g, 0, 0, R, 14, 0.78);
      g.shadowBlur = 0;
      g.fillStyle = "#d61f1f";
      fitText(g, text, R * 1.5, R * 0.42, o.font, "900");
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(text, 0, 0);
      break;
    }
    case "limited":
    case "first": {
      // Ruban en travers du coin.
      const L = m * 0.42;
      const corner = slot % 2;
      g.beginPath();
      g.rect(x, y, w, h);
      g.clip();
      g.translate(corner ? x : x + w, y);
      g.rotate(corner ? -Math.PI / 4 : Math.PI / 4);
      const rh = m * 0.075;
      g.fillStyle = b.id === "first" ? "#111111" : "#c81e1e";
      g.shadowColor = "rgba(0,0,0,.5)";
      g.shadowBlur = rh * 0.4;
      g.fillRect(-L, L * 0.42, L * 2, rh);
      g.shadowBlur = 0;
      g.fillStyle = b.id === "first" ? "#f5d76e" : "#ffffff";
      fitText(g, text, L * 0.9, rh * 0.6, o.font, "800");
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(text, 0, L * 0.42 + rh / 2);
      break;
    }
    case "count": {
      // Pastille ronde en bas à droite.
      const R = m * 0.11;
      const cx = x + w - R * 1.35;
      const cy = y + h - R * 1.6;
      g.beginPath();
      g.arc(cx, cy, R, 0, Math.PI * 2);
      const gr = g.createRadialGradient(cx - R * 0.3, cy - R * 0.3, 0, cx, cy, R);
      gr.addColorStop(0, mix(c3, "#ffffff", 0.5));
      gr.addColorStop(1, c3);
      g.fillStyle = gr;
      g.shadowColor = "rgba(0,0,0,.5)";
      g.shadowBlur = R * 0.3;
      g.fill();
      g.shadowBlur = 0;
      g.lineWidth = R * 0.08;
      g.strokeStyle = mix(c2, "#000000", 0.3);
      g.stroke();
      g.fillStyle = mix(c2, "#000000", 0.4);
      g.textAlign = "center";
      g.textBaseline = "middle";
      const parts = text.split(" ");
      if (parts.length > 1) {
        fitText(g, parts[0], R * 1.4, R * 0.8, o.font, "900");
        g.fillText(parts[0], cx, cy - R * 0.2);
        fitText(g, parts.slice(1).join(" "), R * 1.5, R * 0.32, o.font, "800");
        g.fillText(parts.slice(1).join(" "), cx, cy + R * 0.45);
      } else {
        fitText(g, text, R * 1.5, R * 0.7, o.font, "900");
        g.fillText(text, cx, cy);
      }
      break;
    }
    case "rarity": {
      const n = Math.max(1, Math.min(5, (text.match(/★/g) ?? []).length || 3));
      const R = m * 0.035;
      const cy = y + h - R * 2.2;
      for (let i = 0; i < n; i++) {
        g.fillStyle = "#ffd21a";
        g.strokeStyle = "#6b4a00";
        g.lineWidth = R * 0.15;
        star(g, x + w / 2 + (i - (n - 1) / 2) * R * 2.3, cy, R, 5, 0.45);
        g.stroke();
      }
      break;
    }
    case "price": {
      // Étiquette accrochée en haut à gauche.
      const tw = m * 0.3;
      const th = m * 0.13;
      g.translate(x + tw * 0.65, y + th * 1.1);
      g.rotate(-0.12);
      g.fillStyle = "#ffe14d";
      g.shadowColor = "rgba(0,0,0,.5)";
      g.shadowBlur = th * 0.25;
      g.beginPath();
      g.moveTo(-tw / 2, -th / 2);
      g.lineTo(tw / 2 - th * 0.35, -th / 2);
      g.lineTo(tw / 2, 0);
      g.lineTo(tw / 2 - th * 0.35, th / 2);
      g.lineTo(-tw / 2, th / 2);
      g.closePath();
      g.fill();
      g.shadowBlur = 0;
      g.fillStyle = "#c81e1e";
      fitText(g, text, tw * 0.75, th * 0.62, o.font, "900");
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(text, -th * 0.1, 0);
      break;
    }
  }
  g.restore();
}

// ---------- décorations ----------

function drawDecoBack(g: CanvasRenderingContext2D, z: Zone, o: GenOptions, seed: number) {
  const { x, y, w, h } = z;
  const r = rng(seed);
  const c3 = o.colors[2];
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  if (o.deco.rays) {
    const cx = x + w / 2;
    const cy = y + h * 0.45;
    const R = Math.hypot(w, h);
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + r() * 0.1;
      const gr = g.createLinearGradient(cx, cy, cx + Math.cos(a) * R * 0.6, cy + Math.sin(a) * R * 0.6);
      gr.addColorStop(0, alpha(mix(c3, "#ffffff", 0.5), 0.55));
      gr.addColorStop(1, alpha(c3, 0));
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(cx, cy);
      g.lineTo(cx + Math.cos(a - 0.05) * R, cy + Math.sin(a - 0.05) * R);
      g.lineTo(cx + Math.cos(a + 0.05) * R, cy + Math.sin(a + 0.05) * R);
      g.closePath();
      g.fill();
    }
  }
  if (o.deco.bokeh) {
    const n = Math.round(10 + (w * h) / 40000);
    for (let i = 0; i < n; i++) {
      const R = Math.min(w, h) * (0.02 + r() * 0.07);
      const cx = x + r() * w;
      const cy = y + r() * h;
      const gr = g.createRadialGradient(cx, cy, 0, cx, cy, R);
      gr.addColorStop(0, alpha(mix(c3, "#ffffff", 0.4), 0.35));
      gr.addColorStop(0.8, alpha(c3, 0.18));
      gr.addColorStop(1, alpha(c3, 0));
      g.fillStyle = gr;
      g.beginPath();
      g.arc(cx, cy, R, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.restore();
}

function drawDecoFront(g: CanvasRenderingContext2D, z: Zone, o: GenOptions, seed: number, strong: boolean) {
  const { x, y, w, h } = z;
  const r = rng(seed + 99);
  const m = Math.min(w, h);
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  if (o.deco.sparkles && strong) {
    const n = Math.round(6 + (w * h) / 60000);
    for (let i = 0; i < n; i++) {
      const R = m * (0.015 + r() * 0.035);
      g.fillStyle = "#ffffff";
      g.shadowColor = o.colors[2];
      g.shadowBlur = R * 2;
      star(g, x + r() * w, y + r() * h, R, 4, 0.18);
    }
    g.shadowBlur = 0;
  }
  if (o.deco.corners && strong) {
    g.fillStyle = alpha(mix(o.colors[2], "#ffffff", 0.3), 0.9);
    const R = m * 0.05;
    for (const [cx, cy] of [
      [x + R * 1.6, y + R * 1.6],
      [x + w - R * 1.6, y + R * 1.6],
      [x + R * 1.6, y + h - R * 1.6],
      [x + w - R * 1.6, y + h - R * 1.6],
    ])
      star(g, cx, cy, R, 4, 0.35);
  }
  if (o.deco.grain) {
    const n = Math.round((w * h) / 40);
    for (let i = 0; i < n; i++) {
      g.fillStyle = r() < 0.5 ? "rgba(255,255,255,.12)" : "rgba(0,0,0,.14)";
      g.fillRect(x + r() * w, y + r() * h, 1.5, 1.5);
    }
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
  const zones = zonesFor(t, W, H, o.faces, o.flipY ?? true, o.faceRoles);
  const [c1, c2, c3] = o.colors;
  const L = {
    base: canvas(W, H),
    pat: canvas(W, H),
    decoB: canvas(W, H),
    art: canvas(W, H),
    frame: canvas(W, H),
    title: canvas(W, H),
    sub: canvas(W, H),
    badge: canvas(W, H),
    decoF: canvas(W, H),
    shine: canvas(W, H),
    vig: canvas(W, H),
  };
  const gb = L.base.getContext("2d")!;
  const gp = L.pat.getContext("2d")!;
  const gd = L.decoB.getContext("2d")!;
  const ga = L.art.getContext("2d")!;
  const gf = L.frame.getContext("2d")!;
  const gt = L.title.getContext("2d")!;
  const gs = L.sub.getContext("2d")!;
  const gB = L.badge.getContext("2d")!;
  const gF = L.decoF.getContext("2d")!;
  const gh = L.shine.getContext("2d")!;
  const gv = L.vig.getContext("2d")!;
  const unit = Math.max(...zones.map((z) => Math.min(z.w, z.h)));
  const wood = o.pattern === "wood";
  const tile = t.id === "floor" || t.id === "wall";
  const logo = t.id === "logo";
  let heroDone = 0;

  zones.forEach((z, zi) => {
    const { x, y, w, h, role } = z;
    if (role === "empty") return;
    const m = Math.min(w, h);
    const big = role === "hero" || role === "back";
    const seed = o.seed * 31 + zi * 13;

    // ----- fond -----
    if (!logo && o.bg !== "none") {
      let fill: CanvasGradient | string;
      if (wood) {
        const gr = gb.createLinearGradient(x, y, x, y + h);
        gr.addColorStop(0, mix(c1, "#a0703f", 0.85));
        gr.addColorStop(1, mix(c2, "#6b4524", 0.85));
        fill = gr;
      } else if (o.bg === "solid") fill = big ? c1 : mix(c1, c2, 0.5);
      else if (o.bg === "radial") {
        const gr = gb.createRadialGradient(x + w / 2, y + h * 0.42, 0, x + w / 2, y + h / 2, Math.max(w, h) * 0.75);
        gr.addColorStop(0, mix(c1, "#ffffff", 0.15));
        gr.addColorStop(1, c2);
        fill = gr;
      } else if (o.bg === "diagonal") {
        const gr = gb.createLinearGradient(x, y, x + w, y + h);
        gr.addColorStop(0, mix(c1, "#ffffff", 0.1));
        gr.addColorStop(1, c2);
        fill = gr;
      } else if (o.bg === "tri") {
        const gr = gb.createLinearGradient(x, y, x + w * 0.6, y + h);
        gr.addColorStop(0, c1);
        gr.addColorStop(0.55, c2);
        gr.addColorStop(1, mix(c3, c2, 0.35));
        fill = gr;
      } else {
        const gr = gb.createLinearGradient(x, y, x, y + h);
        gr.addColorStop(0, big ? mix(c1, "#ffffff", 0.12) : mix(c1, c2, 0.55));
        gr.addColorStop(1, big ? c2 : mix(c2, "#000000", 0.25));
        fill = gr;
      }
      gb.fillStyle = fill;
      gb.fillRect(x - 1, y - 1, w + 2, h + 2);
      if (!big && !wood && !tile) {
        gb.fillStyle = "rgba(0,0,0,.18)";
        gb.fillRect(x, y, w, h);
      }
    }

    // ----- motif -----
    if (!logo) {
      const scale = (tile || wood ? unit / 10 : Math.max(m / 9, unit / 30)) * o.patternScale;
      drawPattern(gp, o.pattern, x, y, w, h, wood ? "#2b1708" : tile ? mix(c2, "#000000", 0.45) : c3, scale, o.patternAngle, seed);
    }
    if (wood || tile) return;

    // ----- décor d'arrière-plan -----
    if (big || role === "plain") drawDecoBack(gd, z, o, seed);

    const pad = m * 0.06;
    if (!logo && m > unit * 0.12) frameRect(gf, x, y, w, h, o, big, seed);

    // ----- contenu selon le template et le rôle -----
    const titleY = (fallback: number) => (o.titlePos === "top" ? fallback : o.titlePos === "center" ? y + h * 0.5 : y + h * 0.86);

    if (t.id === "card" && role === "hero") {
      const ix = x + w * 0.09;
      const iy = y + h * 0.15;
      const iw = w * 0.82;
      const ih = h * 0.42;
      drawArt(ga, gf, o.image, ix, iy, iw, ih, { ...o, imageShape: o.imageShape === "circle" ? "rounded" : o.imageShape === "full" ? "window" : o.imageShape });
      gf.fillStyle = alpha(mix(c2, "#000000", 0.35), 0.8);
      gf.fillRect(x + w * 0.07, y + h * 0.045, w * 0.86, h * 0.085);
      gf.fillStyle = alpha(mix(c3, "#ffffff", 0.75), 0.9);
      gf.beginPath();
      gf.roundRect(x + w * 0.09, y + h * 0.62, w * 0.82, h * 0.3, m * 0.02);
      gf.fill();
      drawTitle(gt, o.title, x + w / 2, y + h * 0.0875, w * 0.8, h * 0.06, { ...o, titleSize: Math.min(o.titleSize, 110) });
      gs.save();
      gs.fillStyle = mix(c2, "#000000", 0.45);
      // Texte de la carte sur plusieurs lignes.
      const size = h * 0.032;
      gs.font = `600 ${size}px ${o.font}`;
      gs.textAlign = "center";
      gs.textBaseline = "top";
      const words = (o.subtitle || "Effet de la carte").split(/\s+/);
      const lines: string[] = [];
      let line = "";
      for (const wd of words) {
        const test = line ? `${line} ${wd}` : wd;
        if (gs.measureText(test).width > w * 0.72 && line) {
          lines.push(line);
          line = wd;
        } else line = test;
      }
      if (line) lines.push(line);
      lines.slice(0, 5).forEach((l, i) => gs.fillText(l, x + w / 2, y + h * 0.66 + i * size * 1.3));
      gs.restore();
      o.badges.forEach((b, i) => drawBadge(gB, b, i, x, y, w, h, o));
    } else if ((t.id === "card" && role === "back") || (t.id === "cardback" && big)) {
      const R = m * 0.3;
      drawArt(ga, gf, o.image, x + w / 2 - R, y + h / 2 - R * 1.2, R * 2, R * 2.4, { ...o, imageShape: o.imageShape === "full" ? "circle" : o.imageShape }, true);
      drawTitle(gt, o.title, x + w / 2, y + h / 2, R * 1.9, R * 0.5, o, -0.22);
      if (t.id === "cardback" && o.subtitle) drawText(gs, o.subtitle, x + w / 2, y + h * 0.88, w * 0.7, h * 0.035, mix(c3, "#ffffff", 0.6), o);
    } else if (t.id === "playmat" && role === "hero") {
      drawArt(ga, gf, o.image, x, y, w, h, { ...o, imageShape: "full" }, false);
      // Zones de jeu.
      gf.save();
      gf.strokeStyle = alpha(mix(c3, "#ffffff", 0.4), 0.85);
      gf.fillStyle = alpha("#000000", 0.25);
      gf.lineWidth = Math.max(2, m * 0.006);
      const cw = w * 0.085;
      const ch = cw * 1.4;
      const labels: [number, number, string][] = [
        [x + w * 0.88, y + h * 0.18, "DECK"],
        [x + w * 0.88, y + h * 0.5, "DÉFAUSSE"],
        [x + w * 0.035, y + h * 0.18, "BONUS"],
      ];
      for (let i = 0; i < 5; i++) labels.push([x + w * (0.22 + i * 0.12), y + h * 0.58, ""]);
      for (const [lx, ly, lab] of labels) {
        gf.beginPath();
        gf.roundRect(lx, ly, cw, ch, cw * 0.08);
        gf.fill();
        gf.stroke();
        if (lab) drawText(gf, lab, lx + cw / 2, ly + ch / 2, cw * 0.9, ch * 0.12, alpha("#ffffff", 0.85), o, "800");
      }
      gf.restore();
      drawTitle(gt, o.title, x + w / 2, titleY(y + h * 0.12), w * 0.5, h * 0.13, o);
      if (o.subtitle) drawText(gs, o.subtitle, x + w / 2, y + h * 0.93, w * 0.5, h * 0.04, mix(c3, "#ffffff", 0.7), o);
    } else if (t.id === "pricetag" && role === "hero") {
      gf.fillStyle = "#ffffff";
      gf.beginPath();
      gf.roundRect(x + w * 0.05, y + h * 0.12, w * 0.9, h * 0.76, m * 0.06);
      gf.fill();
      gf.fillStyle = c1;
      gf.fillRect(x + w * 0.05, y + h * 0.12, w * 0.9, h * 0.2);
      drawText(gs, o.subtitle || "Produit", x + w / 2, y + h * 0.22, w * 0.8, h * 0.1, "#ffffff", o, "800");
      drawTitle(gt, o.title, x + w / 2, y + h * 0.58, w * 0.8, h * 0.4, { ...o, titleFx: o.titleFx === "neon" ? "flat" : o.titleFx, colors: [c1, c2, mix(c1, "#000000", 0.2)] });
      o.badges.forEach((b, i) => drawBadge(gB, b, i, x, y, w, h, o));
    } else if (logo) {
      // Écusson + nom.
      const cx = x + w / 2;
      const cy = y + h * 0.46;
      const R = m * 0.4;
      const shield = (g: CanvasRenderingContext2D) => {
        g.beginPath();
        g.moveTo(cx, cy - R);
        g.quadraticCurveTo(cx + R, cy - R, cx + R, cy - R * 0.4);
        g.quadraticCurveTo(cx + R, cy + R * 0.6, cx, cy + R);
        g.quadraticCurveTo(cx - R, cy + R * 0.6, cx - R, cy - R * 0.4);
        g.quadraticCurveTo(cx - R, cy - R, cx, cy - R);
        g.closePath();
      };
      gb.save();
      shield(gb);
      const gr = gb.createLinearGradient(cx, cy - R, cx, cy + R);
      gr.addColorStop(0, mix(c1, "#ffffff", 0.2));
      gr.addColorStop(1, c2);
      gb.fillStyle = gr;
      gb.shadowColor = "rgba(0,0,0,.5)";
      gb.shadowBlur = R * 0.08;
      gb.fill();
      gb.shadowBlur = 0;
      gb.lineWidth = R * 0.06;
      gb.strokeStyle = c3;
      gb.stroke();
      gb.restore();
      gp.save();
      shield(gp);
      gp.clip();
      drawPattern(gp, o.pattern === "none" ? "rays" : o.pattern, cx - R, cy - R, R * 2, R * 2, alpha(c3, 0.5), (R / 5) * o.patternScale, o.patternAngle, seed);
      gp.restore();
      if (o.image) drawArt(ga, gf, o.image, cx - R * 0.45, cy - R * 0.75, R * 0.9, R * 0.9, { ...o, imageShape: "circle" });
      drawTitle(gt, o.title, cx, cy + R * 0.35, w * 0.95, h * 0.2, o);
      if (o.subtitle) drawText(gs, o.subtitle, cx, cy + R * 1.18, w * 0.7, h * 0.06, mix(c3, "#ffffff", 0.4), o);
    } else if (role === "hero") {
      const isBig = m > unit * 0.45;
      const banner = t.id === "banner" || t.id === "sign";
      if (isBig && !banner) {
        if (o.imageShape === "full") drawArt(ga, gf, o.image, x, y, w, h, o, false);
        else drawArt(ga, gf, o.image, x + pad * 2, y + h * 0.27, w - pad * 4, h * (t.id === "poster" ? 0.56 : 0.5), o, heroDone === 0);
      }
      if (banner) {
        if (o.image) drawArt(ga, gf, o.image, x + w * 0.04, y + h * 0.15, h * 0.7, h * 0.7, { ...o, imageShape: o.imageShape === "full" ? "circle" : o.imageShape });
        const off = o.image ? h * 0.4 : 0;
        drawTitle(gt, o.title, x + w / 2 + off, y + h * 0.45, (w - off * 2) * 0.8, h * 0.42, o);
        if (o.subtitle) drawText(gs, o.subtitle, x + w / 2 + off, y + h * 0.8, w * 0.6, h * 0.12, mix(c3, "#ffffff", 0.7), o);
      } else {
        drawTitle(gt, o.title, x + w / 2, isBig ? titleY(y + h * 0.15) : y + h / 2, w - pad * 4, isBig ? h * 0.13 : h * 0.5, o);
        if (o.subtitle && isBig) drawText(gs, o.subtitle, x + w / 2, o.titlePos === "bottom" ? y + h * 0.15 : y + h * 0.87, w * 0.75, h * 0.055, mix(c3, "#ffffff", 0.7), o);
      }
      if (isBig) o.badges.forEach((b, i) => drawBadge(gB, b, i, x, y, w, h, o));
      heroDone++;
    } else if (role === "back") {
      drawTitle(gt, o.title, x + w / 2, y + h * 0.18, w - pad * 4, h * 0.09, o);
      if (o.subtitle) drawText(gs, o.subtitle, x + w / 2, y + h * 0.32, w * 0.7, h * 0.045, mix(c3, "#ffffff", 0.7), o);
      // Faux code-barres et mentions.
      if (m > unit * 0.4 && t.id !== "cardback") {
        const bx = x + w * 0.62;
        const by = y + h * 0.8;
        const bw = w * 0.26;
        const bh = h * 0.1;
        gs.fillStyle = "#ffffff";
        gs.fillRect(bx, by, bw, bh);
        const rr = rng(o.seed);
        gs.fillStyle = "#000000";
        for (let xx = bx + bw * 0.06; xx < bx + bw * 0.94; xx += bw * 0.025) if (rr() > 0.35) gs.fillRect(xx, by + bh * 0.1, bw * (0.008 + rr() * 0.012), bh * 0.7);
        drawText(gs, "À partir de 6 ans", x + w * 0.3, y + h * 0.86, w * 0.4, h * 0.025, alpha("#ffffff", 0.7), o, "500");
      }
    } else if (role === "side" && m > unit * 0.08) {
      const vertical = h > w;
      drawTitle(gt, o.title, x + w / 2, y + h / 2, (vertical ? h : w) * 0.8, (vertical ? w : h) * 0.55, o, vertical ? -Math.PI / 2 : 0);
    } else if ((role === "top" || role === "plain" || role === "bottom") && m > unit * 0.25) {
      drawTitle(gt, o.title, x + w / 2, y + h / 2, w * 0.8, h * 0.45, o);
    }

    // Booster / pack : soudures crantées en haut et en bas.
    if ((t.id === "pack" || t.id === "booster") && big) {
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

    if (!logo) drawDecoFront(gF, z, o, seed, big || role === "plain");

    // ----- finition et vignette -----
    if (o.finish !== "none" && !logo) {
      const g2 = gh.createLinearGradient(x, y, x + w, y + h);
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
        g2.addColorStop(0.5, o.finish === "glitter" ? "#ffffff55" : "#ffffff");
        g2.addColorStop(0.58, "#ffffff00");
        g2.addColorStop(1, "#ffffff00");
      }
      gh.fillStyle = g2;
      gh.fillRect(x, y, w, h);
      if (o.finish === "glitter") {
        const rr = rng(seed + 5);
        const n = Math.round((w * h) / 120);
        for (let i = 0; i < n; i++) {
          gh.fillStyle = `hsl(${Math.round(rr() * 360)} 100% ${70 + rr() * 30}%)`;
          gh.fillRect(x + rr() * w, y + rr() * h, 2, 2);
        }
      }
    }
    if (o.deco.vignette && !logo) {
      const vg = gv.createRadialGradient(x + w / 2, y + h / 2, Math.min(w, h) * 0.35, x + w / 2, y + h / 2, Math.hypot(w, h) * 0.6);
      vg.addColorStop(0, "#00000000");
      vg.addColorStop(1, "#000000aa");
      gv.fillStyle = vg;
      gv.fillRect(x, y, w, h);
    }
  });

  // Mur : titre peint au centre.
  if (t.id === "wall" && o.title.trim()) {
    const z = zones[0];
    drawTitle(gt, o.title, z.x + z.w / 2, z.y + z.h * 0.35, z.w * 0.7, z.h * 0.16, o);
  }

  const glow = canvas(W, H);
  if (o.deco.glow) {
    // Lueur colorée derrière le titre.
    const gg = glow.getContext("2d")!;
    gg.filter = `blur(${Math.max(2, Math.round(unit / 60))}px)`;
    gg.drawImage(L.title, 0, 0);
    gg.filter = "none";
    gg.globalCompositeOperation = "source-in";
    gg.fillStyle = c3;
    gg.fillRect(0, 0, W, H);
  }

  const tileLike = tile || wood;
  const fs = o.finishStrength / 100;
  const layers: GenLayer[] = [
    { name: "Fond", canvas: L.base, blend: "source-over", opacity: 1, visible: true },
    { name: "Motif", canvas: L.pat, blend: tileLike ? "multiply" : "overlay", opacity: (tileLike ? 0.6 : 1) * (o.patternOpacity / 100) * (logo ? 1.6 : 1), visible: o.pattern !== "none" || logo },
    { name: "Décor (rayons, bokeh)", canvas: L.decoB, blend: "screen", opacity: 1, visible: o.deco.rays || o.deco.bokeh },
    { name: "Illustration", canvas: L.art, blend: "source-over", opacity: 1, visible: true },
    { name: "Cadres", canvas: L.frame, blend: "source-over", opacity: 1, visible: true },
    { name: "Lueur du titre", canvas: glow, blend: "screen", opacity: 0.85, visible: o.deco.glow },
    { name: "Titre", canvas: L.title, blend: "source-over", opacity: 1, visible: true },
    { name: "Sous-titre et textes", canvas: L.sub, blend: "source-over", opacity: 1, visible: true },
    { name: "Badges", canvas: L.badge, blend: "source-over", opacity: 1, visible: o.badges.length > 0 },
    { name: "Étincelles et grain", canvas: L.decoF, blend: "source-over", opacity: 1, visible: o.deco.sparkles || o.deco.corners || o.deco.grain },
    {
      name: o.finish === "holo" ? "Reflet holo" : o.finish === "foil" ? "Reflet foil" : o.finish === "glitter" ? "Paillettes" : "Reflet",
      canvas: L.shine,
      blend: o.finish === "holo" ? "color-dodge" : "screen",
      opacity: Math.min(1, (o.finish === "holo" ? 0.5 : o.finish === "foil" ? 0.45 : o.finish === "glitter" ? 0.9 : 0.35) * fs * 1.6),
      visible: o.finish !== "none" && !logo,
    },
    { name: "Vignette", canvas: L.vig, blend: "multiply", opacity: 0.6, visible: o.deco.vignette && !logo },
  ];
  if (o.reference) {
    const ref = canvas(W, H);
    ref.getContext("2d")!.drawImage(o.reference, 0, 0, W, H);
    layers.unshift({ name: "Original (référence)", canvas: ref, blend: "source-over", opacity: 1, visible: false });
  }
  // Calques vides retirés (moins d'encombrement).
  return layers.filter((l) => l.visible || l.name.startsWith("Original"));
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

const hsl = (h: number, sat: number, l: number) => {
  const a = (sat / 100) * Math.min(l / 100, 1 - l / 100);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const c = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(c * 255)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${f(0)}${f(8)}${f(4)}`;
};

/** Options tirées au hasard (bouton « Surprends-moi » et variantes). */
export function randomize(o: GenOptions, seed: number, keepColors = false): GenOptions {
  const r = rng(seed);
  const pick = <T,>(a: readonly T[]) => a[Math.floor(r() * a.length)];
  const s = pick(STYLES);
  const hue = Math.round(r() * 360);
  const colors: [string, string, string] = keepColors
    ? o.colors
    : r() < 0.45
      ? s.colors
      : [hsl(hue, 70, 45), hsl((hue + 20) % 360, 70, 10), hsl((hue + 150 + Math.round(r() * 60)) % 360, 90, 65)];
  const decor = ["shelf", "wall", "floor"].includes(o.template);
  return {
    ...o,
    colors,
    bg: pick(["linear", "diagonal", "radial", "tri"] as const),
    pattern: decor ? o.pattern : pick(PATTERNS.filter((p) => !["wood", "bricks", "tiles"].includes(p.id)).map((p) => p.id)),
    patternScale: Math.round((0.6 + r() * 1.2) * 10) / 10,
    patternAngle: pick([0, 0, 15, 30, 45, -20]),
    finish: pick(["gloss", "holo", "foil", "glitter", "none"] as const),
    font: pick(FONTS).css,
    titleFx: pick(["gradient", "metal", "neon", "fire", "emboss", "outline"] as const),
    frame: o.template === "sign" ? "bulbs" : pick(["simple", "double", "ornate", "tech"] as const),
    deco: { sparkles: r() < 0.7, rays: r() < 0.35, bokeh: r() < 0.35, vignette: r() < 0.7, corners: r() < 0.3, glow: r() < 0.6, grain: r() < 0.2 },
    seed: Math.floor(r() * 1e6),
  };
}
