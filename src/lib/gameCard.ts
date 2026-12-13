// Reconstitution d'une carte du jeu à partir de ses calques (comme le prefab
// Card3dUIGroup du jeu) : fond d'élément, illustration du monstre, cadre,
// bordure, rareté, textes et statistiques. La texture ouverte dans l'éditeur
// remplace l'image du jeu qui porte le même nom, en direct.
//
// Repère : la carte est posée sur un carré de 900 × 900 unités (UI Unity),
// origine au centre, y vers le haut. Les images « plein cadre » couvrent ce carré.

import { invoke } from "@tauri-apps/api/core";
import { readFile } from "./api";

export interface Sprite {
  sprite: string;
  path: string;
}
type Vec = { x: number; y: number; z?: number };
type Color = { r: number; g: number; b: number; a: number };

export interface CardSetting {
  applicableBorderList: string;
  cardBGList: (Sprite | null)[];
  cardBorderImageList: (Sprite | null)[];
  cardRarityImageList: (Sprite | null)[];
  cardFrontImageList: (Sprite | null)[];
  cardCenterFrameMask: Sprite | null;
  cardBorderMask: Sprite | null;
  statImage: Sprite | null;
  cardBGColorNonFoil?: Color;
  evoBGColor?: Color;
  playEffectBGColor?: Color;
  [key: string]: unknown;
}

export interface Monster {
  Name: string;
  ArtistName: string;
  Description: string;
  EffectAmount: Vec;
  ElementIndex: number;
  Rarity: number;
  MonsterType: number;
  PreviousEvolution: number;
  BaseStats: Record<string, number>;
  Icon: Sprite | null;
  GhostIcon: Sprite | null;
}

export interface CardData {
  m_DataList: Monster[];
  m_MegabotDataList: Monster[];
  m_FantasyRPGDataList: Monster[];
  m_CatJobDataList: Monster[];
  m_CardBackImageList: (Sprite | null)[];
  m_CardFoilMaskImageList: (Sprite | null)[];
  m_RarityColor: Color[];
  m_CardUISettingList: { expansionType: number; cardUISettingDataList: CardSetting[] }[];
  named: Record<string, Sprite>;
}

let cached: { root: string; data: Promise<CardData> } | null = null;
/** Données des cartes du jeu (lues une seule fois par dossier d'export). */
export function loadCardData(root: string): Promise<CardData> {
  if (cached?.root !== root) {
    cached = { root, data: invoke<CardData>("game_card_data", { root }) };
    cached.data.catch(() => (cached = null));
  }
  return cached.data;
}

// ---------- choix de la carte ----------

export const EXPANSIONS = ["Tetramon", "Destiny", "Ghost", "Megabot", "Fantasy RPG", "Cat Job"];
export const BORDERS = ["Base", "1ère édition", "Argent", "Or", "EX", "Full art"];
export const ELEMENTS = ["Feu", "Terre", "Eau", "Air"];
export const RARITIES = ["Commune", "Rare", "Épique", "Légendaire"];
const RARITY_TEXT = ["Common", "Rare", "Epic", "Legendary"];

export interface CardOptions {
  expansion: number;
  monster: number;
  border: number;
  /** -1 : élément du monstre. */
  element: number;
  /** -1 : rareté du monstre. */
  rarity: number;
  foil: boolean;
  back: boolean;
}

export const DEFAULT_CARD: CardOptions = { expansion: 0, monster: 0, border: 0, element: -1, rarity: -1, foil: false, back: false };

export function monstersOf(data: CardData, expansion: number): Monster[] {
  if (expansion === 3) return data.m_MegabotDataList ?? [];
  if (expansion === 4) return data.m_FantasyRPGDataList ?? [];
  if (expansion === 5) return data.m_CatJobDataList ?? [];
  return data.m_DataList ?? [];
}

/** Le premier monstre de chaque liste est une entrée vide. */
export const isRealMonster = (m: Monster | undefined) => !!m && !!m.Name && m.Name !== "None" && !!m.Icon;

function settingFor(data: CardData, expansion: number, border: number): CardSetting | null {
  const list = data.m_CardUISettingList?.[expansion]?.cardUISettingDataList ?? data.m_CardUISettingList?.[0]?.cardUISettingDataList;
  if (!list?.length) return null;
  const hex = (b: number) => b.toString(16).padStart(2, "0") + "000000";
  return list.find((s) => (s.applicableBorderList ?? "").match(/.{8}/g)?.includes(hex(border))) ?? list[0];
}

const pick = <T,>(list: (T | null)[] | undefined, i: number) => (list?.length ? list[Math.max(0, Math.min(list.length - 1, i))] : null);
const same = (a: string | undefined, b: string) => !!a && a.toLowerCase() === b.toLowerCase();

/**
 * Devine quelle carte montrer pour une texture : son nom est-il un fond, un cadre,
 * une bordure, un dos, une icône de rareté ou l'illustration d'un monstre ?
 * Renvoie null si la texture ne fait pas partie d'une carte.
 */
export function suggestCard(data: CardData, texture: string): Partial<CardOptions> | null {
  for (let e = 0; e < EXPANSIONS.length; e++) {
    const list = monstersOf(data, e);
    const i = list.findIndex((m) => same(m.Icon?.sprite, texture) || (e === 2 && same(m.GhostIcon?.sprite, texture)));
    if (i >= 0) return { expansion: e, monster: i };
  }
  const back = data.m_CardBackImageList?.findIndex((s) => same(s?.sprite, texture)) ?? -1;
  if (back >= 0) return { expansion: back, back: true };
  for (let e = 0; e < (data.m_CardUISettingList?.length ?? 0); e++) {
    for (const s of data.m_CardUISettingList[e].cardUISettingDataList ?? []) {
      const full = (s.applicableBorderList ?? "").startsWith("05");
      const bg = s.cardBGList?.findIndex((x) => same(x?.sprite, texture)) ?? -1;
      if (bg >= 0) return { expansion: e, element: bg, border: full ? 5 : 0 };
      const fr = s.cardFrontImageList?.findIndex((x) => same(x?.sprite, texture)) ?? -1;
      if (fr >= 0) return { expansion: e, element: fr, border: full ? 5 : 0 };
      const bd = s.cardBorderImageList?.findIndex((x) => same(x?.sprite, texture)) ?? -1;
      if (bd >= 0) return { expansion: e, border: bd };
      const ra = s.cardRarityImageList?.findIndex((x) => same(x?.sprite, texture)) ?? -1;
      if (ra >= 0) return { expansion: e, rarity: ra };
      if (same(s.cardCenterFrameMask?.sprite, texture) || same(s.cardBorderMask?.sprite, texture) || same(s.statImage?.sprite, texture))
        return { expansion: e, border: full ? 5 : 0 };
    }
  }
  if (/^card(fullmask|foilmask|darkfadebar)|^evoborder$/i.test(texture)) return {};
  return null;
}

// ---------- images ----------

const images = new Map<string, Promise<ImageBitmap | null>>();
function loadImage(path: string | undefined): Promise<ImageBitmap | null> {
  if (!path) return Promise.resolve(null);
  let p = images.get(path);
  if (!p) {
    p = readFile(path)
      .then((b) => createImageBitmap(new Blob([b as BlobPart], { type: "image/png" })))
      .catch(() => null);
    images.set(path, p);
  }
  return p;
}

/** Boîte englobante des pixels opaques (pour recadrer la carte dans son carré). */
function alphaBox(img: CanvasImageSource & { width: number; height: number }) {
  const c = document.createElement("canvas");
  const s = 256;
  c.width = c.height = s;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(img, 0, 0, s, s);
  const d = g.getImageData(0, 0, s, s).data;
  let x0 = s,
    y0 = s,
    x1 = -1,
    y1 = -1;
  for (let y = 0; y < s; y++)
    for (let x = 0; x < s; x++)
      if (d[(y * s + x) * 4 + 3] > 20) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) return { x: 0, y: 0, w: 1, h: 1 };
  return { x: x0 / s, y: y0 / s, w: (x1 - x0 + 1) / s, h: (y1 - y0 + 1) / s };
}

// ---------- assemblage ----------

export interface ComposedCard {
  front: HTMLCanvasElement;
  back: HTMLCanvasElement | null;
  foil: HTMLCanvasElement | null;
  /** Largeur / hauteur de la carte. */
  aspect: number;
  /** Où se trouve la texture ouverte : face, et matrice image → pixels de la face. */
  docSide: "front" | "back" | null;
  docMatrix: DOMMatrix | null;
  /** Noms des images du jeu utilisées (pour l'info-bulle). */
  used: string[];
}

interface DocSource {
  name: string;
  canvas: HTMLCanvasElement;
}

const S = 2048; // taille de travail du carré de 900 unités
const K = S / 900;

const css = (c: Color | undefined, fallback = "rgba(0,0,0,0)") =>
  c ? `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${c.a})` : fallback;

/**
 * Assemble la carte. `docSlot` reçoit la texture ouverte si son nom correspond à
 * une des images de la carte.
 */
export async function composeCard(data: CardData, opt: CardOptions, doc: DocSource): Promise<ComposedCard> {
  const monsters = monstersOf(data, opt.expansion);
  const monster = monsters[opt.monster] ?? monsters.find(isRealMonster);
  const setting = settingFor(data, opt.expansion, opt.border);
  const element = opt.element >= 0 ? opt.element : monster?.ElementIndex ?? 0;
  const rarity = opt.rarity >= 0 ? opt.rarity : Math.min(3, monster?.Rarity ?? 0);
  const show = (k: string) => (setting ? setting[k] === 1 || setting[k] === true : true);
  const off = (k: string): Vec => (setting?.[k] as Vec) ?? { x: 0, y: 0 };

  const icon = opt.expansion === 2 ? monster?.GhostIcon ?? monster?.Icon : monster?.Icon;
  const prev = monster && monster.PreviousEvolution > 0 ? monsters.find((m) => m.MonsterType === monster.PreviousEvolution) : undefined;

  const sprites = {
    full: data.named?.CardFullMask ?? null,
    bg: pick(setting?.cardBGList, element),
    front: pick(setting?.cardFrontImageList, element),
    border: opt.border < 5 ? pick(setting?.cardBorderImageList, opt.border) : null,
    borderMask: setting?.cardBorderMask ?? data.named?.CardBorderMask ?? null,
    centerMask: setting?.cardCenterFrameMask ?? data.named?.CardCenterFrameMask ?? null,
    rarity: pick(setting?.cardRarityImageList, rarity),
    stat: setting?.statImage ?? null,
    fade: data.named?.CardDarkFadeBar ?? null,
    evo: data.named?.EvoBorder ?? null,
    icon,
    prevIcon: prev?.Icon ?? null,
    back: pick(data.m_CardBackImageList, opt.expansion) ?? data.named?.CardBack ?? null,
    foil: pick(data.m_CardFoilMaskImageList, opt.expansion) ?? data.named?.CardFoilMask ?? null,
  };
  const loaded = Object.fromEntries(
    await Promise.all(Object.entries(sprites).map(async ([k, s]) => [k, await loadImage(s?.path)] as const)),
  ) as Record<keyof typeof sprites, ImageBitmap | null>;

  // La texture ouverte remplace l'image du même nom.
  let docKey: keyof typeof sprites | null = null;
  for (const [k, s] of Object.entries(sprites)) if (s && same(s.sprite, doc.name)) docKey = k as keyof typeof sprites;
  const src = (k: keyof typeof sprites): CanvasImageSource | null => (k === docKey ? doc.canvas : loaded[k]);

  let docMatrix: DOMMatrix | null = null;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d")!;

  /** Unités Unity (centre, y vers le haut) → pixels. */
  const base = new DOMMatrix([K, 0, 0, -K, S / 2, S / 2]);
  type Ctx = CanvasRenderingContext2D;
  const at = (ctx: Ctx, m: DOMMatrix) => ctx.setTransform(m);

  /** Dessine une image dans le rectangle centré (cx, cy) de taille w × h. */
  const image = (ctx: Ctx, m: DOMMatrix, k: keyof typeof sprites, cx: number, cy: number, w: number, h: number, sx = 1, sy = sx) => {
    const img = src(k);
    if (!img) return;
    const t = m.translate(cx, cy).scale(sx, -sy);
    at(ctx, t);
    const iw = (img as HTMLCanvasElement).width;
    const ih = (img as HTMLCanvasElement).height;
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    if (k === docKey && !docMatrix) docMatrix = t.translate(-w / 2, -h / 2).scale(w / iw, h / ih);
  };
  const full = (ctx: Ctx, m: DOMMatrix, k: keyof typeof sprites, scale = 1) => image(ctx, m, k, 0, 0, 900, 900, scale);

  /** Calque masqué : on dessine dans un canvas à part puis on garde l'intérieur du masque. */
  const masked = (mask: keyof typeof sprites, maskScale: number, draw: (ctx: Ctx) => void) => {
    const layer = document.createElement("canvas");
    layer.width = layer.height = S;
    const l = layer.getContext("2d")!;
    draw(l);
    const mimg = src(mask);
    if (mimg) {
      l.globalCompositeOperation = "destination-in";
      full(l, base, mask, maskScale);
      l.globalCompositeOperation = "source-over";
    }
    at(g, new DOMMatrix());
    g.drawImage(layer, 0, 0);
  };

  const text = (m: DOMMatrix, s: string, cx: number, cy: number, w: number, h: number, size: number, align: "center" | "left" | "right" = "center", scale = 1, color = "#fff") => {
    if (!s) return;
    const t = m.translate(cx, cy).scale(scale, -scale);
    at(g, t);
    let px = size;
    g.font = `700 ${px}px "Segoe UI", "Inter", Arial, sans-serif`;
    const tw = g.measureText(s).width;
    if (tw > w) {
      px = Math.max(6, (px * w) / tw);
      g.font = `700 ${px}px "Segoe UI", "Inter", Arial, sans-serif`;
    }
    g.fillStyle = color;
    g.textBaseline = "middle";
    g.textAlign = align;
    const x = align === "left" ? -w / 2 : align === "right" ? w / 2 : 0;
    // Le texte du jeu est blanc avec un contour sombre (matériau de police TextMeshPro).
    g.lineJoin = "round";
    g.lineWidth = px * 0.22;
    g.strokeStyle = "rgba(20,14,10,0.85)";
    g.strokeText(s, x, 0);
    g.fillText(s, x, 0);
    void h;
  };

  /** Texte sur plusieurs lignes (description). */
  const paragraph = (m: DOMMatrix, s: string, cx: number, cy: number, w: number, h: number, size: number) => {
    if (!s) return;
    at(g, m.translate(cx, cy).scale(1, -1));
    g.font = `700 ${size}px "Segoe UI", "Inter", Arial, sans-serif`;
    g.fillStyle = "#fff";
    g.textAlign = "left";
    g.textBaseline = "top";
    const words = s.split(/\s+/);
    const lines: string[] = [];
    let line = "";
    for (const wd of words) {
      const test = line ? `${line} ${wd}` : wd;
      if (g.measureText(test).width > w && line) {
        lines.push(line);
        line = wd;
      } else line = test;
    }
    if (line) lines.push(line);
    g.lineJoin = "round";
    g.lineWidth = size * 0.22;
    g.strokeStyle = "rgba(20,14,10,0.85)";
    lines.slice(0, Math.max(1, Math.floor(h / (size * 1.15)))).forEach((l, i) => {
      g.strokeText(l, -w / 2, -h / 2 + i * size * 1.15);
      g.fillText(l, -w / 2, -h / 2 + i * size * 1.15);
    });
  };

  const grp = (m: DOMMatrix, pos: Vec, scale: Vec | number) => {
    const s = typeof scale === "number" ? { x: scale, y: scale } : scale;
    return m.translate(pos.x, pos.y).scale(s.x, s.y);
  };
  const one = (o: Vec) => ({ x: 1 + o.x, y: 1 + o.y });

  // 1. Fond, cadre et bordure, découpés à la forme de la carte.
  masked("full", 1, (l) => {
    full(l, base, "bg");
    if (show("showCardFront")) {
      const fo = one(off("cardFrontImageScaleOffset"));
      const fp = off("cardFrontImagePosOffset");
      image(l, base, "front", fp.x, fp.y, 900, 900, 1.02 * fo.x, 1.02 * fo.y);
    }
  });
  if (show("showBorder") && sprites.border) {
    masked("borderMask", 1.005, (l) => full(l, base, "border", 1.005));
  }

  // 2. Illustration du monstre dans la fenêtre centrale.
  masked("centerMask", 1, (l) => {
    const m = grp(base, off("centerImageGrpPosOffset"), one(off("centerImageGrpScaleOffset")));
    image(l, m, "icon", -8.997, 72, 900, 1105.75, 0.6511, 0.5981);
  });

  // 3. Bandeaux, textes et icônes.
  if (show("showFadeBarTop")) image(g, base, "fade", 0, 450 - 127, 900, 900, 0.6);
  if (show("showName") && monster) text(base, monster.Name, 0, 450 - 127 + off("namePosOffset").y, 250, 35, 28.9, "center", 0.9487);
  if (show("showNumber") && monster) {
    const n = Math.max(1, monster.MonsterType);
    text(base, String(n).padStart(3, "0"), 450 - 266.9, 450 - 138, 42.6, 26.4, 21.8);
  }
  const edition = opt.border === 1 ? "1st Edition" : opt.border === 4 ? "EX" : opt.border === 5 ? "Full Art" : "";
  if (show("showEdition")) text(base, edition, 0, -117.6 + off("editionPosOffset").y, 308, 25.6, 21.1);
  if (show("showRarity")) {
    image(g, base, "rarity", 450 - 269.34, -29.1, 50, 50);
    text(base, RARITY_TEXT[rarity] ?? "", 450 - 269.34 - 22.2, -29.1 - 42.6, 69.4, 18.2, 12.6);
  }
  {
    const m = grp(base, off("statGrpPosOffset"), one(off("statGrpScaleOffset")));
    if (show("showFadeBarBtm")) image(g, m, "fade", 0, -332.4, 900, 900, 0.6);
    image(g, m, "stat", 0, -332.4, 900, 900, 0.6);
    const st = monster?.BaseStats ?? {};
    const vals = [st.FireElement, st.EarthElement, st.WaterElement, st.WindElement];
    [-157.8, -31.56, 90.34, 210.06].forEach((x, i) => {
      if (show(`showStat${i + 1}`) && vals[i] !== undefined) text(m, String(vals[i]), x, -331.47, 42.6, 26.4, 21.8, "center", 1.0884);
    });
  }
  if (show("showEvoAndArtistNameGrp") && monster) {
    const m = grp(base, off("evoAndArtistNameGrpPosOffset"), one(off("evoAndArtistNameGrpScaleOffset")));
    // Évolution
    at(g, m);
    g.fillStyle = css(setting?.evoBGColor, "rgba(182,155,31,0.46)");
    g.fillRect(-193 - 65, -218.2 - 60, 130, 120);
    if (prev) {
      image(g, m, "evo", -193, -211.5, 900, 900, 0.1028);
      // icône de l'étape précédente, dans le cercle du médaillon
      const ic = loaded.prevIcon;
      if (ic) {
        at(g, m);
        g.save();
        g.beginPath();
        g.arc(-193, -211.5, 33, 0, Math.PI * 2);
        g.clip();
        at(g, m.translate(-193, -211.5).scale(1, -1));
        g.drawImage(ic, -35, -44, 70, 88);
        g.restore();
      }
      text(m, "Evolves From", -193, -262.2 + 17.2, 100, 20, 14);
      text(m, prev.Name, -193, -262.2, 100, 20, 15);
    } else text(m, "Basic", -193, -218, 110, 25, 20);
    // Effet et description
    at(g, m);
    g.fillStyle = css(setting?.playEffectBGColor, "rgba(209,179,89,0.35)");
    g.fillRect(65.73 - 186.4, -172.95 - 14.75, 372.8, 29.5);
    text(m, "Play Effect", 38, -172.95, 301.9, 29.5, 17, "left");
    const desc = (monster.Description ?? "").replace(/XXX/g, String(monster.EffectAmount?.x ?? ""));
    paragraph(m, desc, 68.3, -239.7, 363.4, 75, 19);
    text(m, `Illus. ${monster.ArtistName ?? ""}`, -197.2, -368.7 + off("artistNameGrpPosOffset").y, 200, 25, 15, "left", 0.611);
  }

  // Découpe finale à la forme de la carte, puis recadrage.
  const fullImg = loaded.full;
  const box = fullImg ? alphaBox(fullImg) : { x: 0.185, y: 0.065, w: 0.623, h: 0.87 };
  if (fullImg) {
    g.globalCompositeOperation = "destination-in";
    full(g, base, "full");
    g.globalCompositeOperation = "source-over";
  }
  at(g, new DOMMatrix());
  const crop = (img: CanvasImageSource, b: { x: number; y: number; w: number; h: number }, size: number) => {
    const out = document.createElement("canvas");
    out.width = Math.round(b.w * size);
    out.height = Math.round(b.h * size);
    out.getContext("2d")!.drawImage(img, -b.x * size, -b.y * size, size, size);
    return out;
  };
  const front = crop(c, box, S);
  if (docMatrix) docMatrix = new DOMMatrix().translate(-box.x * S, -box.y * S).multiply(docMatrix);

  // Dos : image du dos recadrée de la même façon (même gabarit de carte).
  let back: HTMLCanvasElement | null = null;
  const backImg = src("back");
  if (backImg) {
    const bw = (backImg as HTMLCanvasElement).width;
    back = crop(backImg, box, bw);
    if (docKey === "back") {
      const scale = 1;
      docMatrix = new DOMMatrix().translate(-box.x * bw, -box.y * bw).scale(scale);
    }
  }
  const foilImg = src("foil");
  let foil: HTMLCanvasElement | null = null;
  if (foilImg) {
    // alphaMap de three.js lit le canal vert : on convertit l'alpha du masque en gris.
    const cut = crop(foilImg, box, (foilImg as HTMLCanvasElement).width);
    const fg = cut.getContext("2d")!;
    fg.globalCompositeOperation = "source-in";
    fg.fillStyle = "#fff";
    fg.fillRect(0, 0, cut.width, cut.height);
    foil = document.createElement("canvas");
    foil.width = cut.width;
    foil.height = cut.height;
    const f2 = foil.getContext("2d")!;
    f2.fillStyle = "#000";
    f2.fillRect(0, 0, foil.width, foil.height);
    f2.drawImage(cut, 0, 0);
  }

  const used = Object.entries(sprites)
    .filter(([, s]) => s)
    .map(([, s]) => s!.sprite);
  return {
    front,
    back,
    foil,
    aspect: box.w / box.h,
    docSide: docKey === "back" ? "back" : docKey ? "front" : null,
    docMatrix,
    used: [...new Set(used)],
  };
}
