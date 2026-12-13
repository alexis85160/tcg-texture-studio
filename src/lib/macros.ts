// Macros : une suite d'actions enregistrée puis rejouée, sur la texture ouverte ou en lot.

import { EditorDocument, type Adjustments } from "./editor";
import { EFFECTS, type ParamValue } from "./effects";
import { runEffectAsync, runFilter, type FilterResult } from "./compute";
import { findFilter, type FilterParams } from "./kernels";
import { t } from "./i18n";

export type MacroStep =
  | { type: "adjust"; a: Adjustments }
  | { type: "flip"; axis: "h" | "v" }
  | { type: "resize"; w: number; h: number; sx: number; sy: number }
  | { type: "effect"; id: string; params: Record<string, ParamValue>; seed: number; source: "visible" | "layer" }
  | { type: "plugin"; key: string; kind: "filter" | "command"; label: string; params?: Record<string, unknown> }
  | { type: "filter"; id: string; params: FilterParams }
  | { type: "flatten" };

export interface Macro {
  id: string;
  name: string;
  steps: MacroStep[];
  created: number;
  /** Redimensionner : "scale" garde la proportion (texture d'une autre taille), "exact" la taille enregistrée. */
  resizeMode?: "scale" | "exact";
}

const KEY = "ttsu.macros";

export function loadMacros(): Macro[] {
  try {
    const l = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(l) ? l : [];
  } catch {
    return [];
  }
}

export function saveMacros(list: Macro[]) {
  localStorage.setItem(KEY, JSON.stringify(list));
}

/** Texte lisible d'une étape (traduit). */
export function describeStep(s: MacroStep): string {
  switch (s.type) {
    case "adjust": {
      const parts: string[] = [];
      if (s.a.brightness !== 100) parts.push(t("luminosité {0} %", s.a.brightness));
      if (s.a.contrast !== 100) parts.push(t("contraste {0} %", s.a.contrast));
      if (s.a.saturation !== 100) parts.push(t("saturation {0} %", s.a.saturation));
      if (s.a.hue !== 0) parts.push(t("teinte {0}°", s.a.hue));
      return t("Couleurs : {0}", parts.join(", ") || "—");
    }
    case "flip":
      return t(s.axis === "h" ? "Miroir horizontal" : "Miroir vertical");
    case "resize":
      return t("Redimensionner en {0}×{1}", s.w, s.h);
    case "effect":
      return t("Effet · {0}", t(EFFECTS.find((e) => e.id === s.id)?.name ?? s.id));
    case "plugin":
      return t("Plugin · {0}", s.label);
    case "filter":
      return t("Filtre · {0}", t(findFilter(s.id)?.name ?? s.id));
    case "flatten":
      return t("Fusionner les calques");
  }
}

/** Ajoute un calque d'effet (même calcul que la fenêtre Effets). */
export async function applyEffect(doc: EditorDocument, id: string, params: Record<string, ParamValue>, seed: number, source: "visible" | "layer") {
  const effect = EFFECTS.find((e) => e.id === id);
  if (!effect) throw new Error(t("Effet inconnu : {0}", id));
  let src: HTMLCanvasElement;
  const a = doc.active;
  if (source === "layer" && a?.type === "layer") {
    src = document.createElement("canvas");
    src.width = doc.width;
    src.height = doc.height;
    src.getContext("2d")!.drawImage(a.canvas, 0, 0);
  } else src = doc.flatten();
  const bounds = doc.selectionBounds();
  const o = await runEffectAsync(src, bounds, effect, params, seed);
  const sel = doc.selection;
  doc.addLayerWith(
    `Effet · ${effect.name}`,
    (g) => {
      g.drawImage(o.canvas, o.box.x, o.box.y);
      if (sel) {
        g.globalCompositeOperation = "destination-in";
        g.drawImage(sel, 0, 0);
        g.globalCompositeOperation = "source-over";
      }
    },
    `Effet ${effect.name}`,
    { blend: o.blend, opacity: o.opacity },
  );
  EditorDocument.recorder?.({ type: "effect", id, params: { ...params }, seed, source });
  return effect;
}

/** Phase 14 : filtre lourd (GPU ou worker) sur le calque actif, dans la sélection. */
export async function applyFilter(doc: EditorDocument, id: string, params: FilterParams): Promise<FilterResult> {
  const f = findFilter(id);
  if (!f) throw new Error(t("Filtre inconnu : {0}", id));
  const src = doc.pluginPixels();
  if (!src) throw new Error(t("Choisis un calque d'image."));
  const r = await runFilter(src, id, params);
  doc.pluginSetPixels(r.image, `Filtre ${f.name}`);
  EditorDocument.recorder?.({ type: "filter", id, params: { ...params } });
  return r;
}

export interface MacroContext {
  /** Applique un filtre de plugin à une image. */
  pluginFilter(key: string, image: ImageData, params: Record<string, unknown>): Promise<ImageData>;
  /** Lance une commande de plugin sur `doc`. */
  pluginCommand(key: string, doc: EditorDocument): Promise<void>;
}

/** Rejoue une macro sur un document. Les étapes ne sont pas réenregistrées. */
export async function runMacro(doc: EditorDocument, macro: Macro, ctx: MacroContext) {
  const rec = EditorDocument.recorder;
  EditorDocument.recorder = null;
  try {
    for (const s of macro.steps) {
      switch (s.type) {
        case "adjust":
          doc.applyAdjustments(s.a);
          break;
        case "flip":
          doc.flip(s.axis);
          break;
        case "resize":
          if (macro.resizeMode === "exact") doc.resize(s.w, s.h);
          else doc.resize(doc.width * s.sx, doc.height * s.sy);
          break;
        case "effect":
          await applyEffect(doc, s.id, s.params, s.seed, s.source);
          break;
        case "filter":
          await applyFilter(doc, s.id, s.params);
          break;
        case "plugin":
          if (s.kind === "filter") {
            const src = doc.pluginPixels();
            if (!src) throw new Error(t("Pas de calque pour « {0} ».", s.label));
            doc.pluginSetPixels(await ctx.pluginFilter(s.key, src, s.params ?? {}), s.label);
          } else await ctx.pluginCommand(s.key, doc);
          break;
        case "flatten":
          doc.flattenAll();
          break;
      }
    }
  } finally {
    EditorDocument.recorder = rec;
  }
}

/** Fichier JSON d'une macro (partage). */
export const macroToJson = (m: Macro) => JSON.stringify({ app: "TCG Texture Studio", macro: { name: m.name, steps: m.steps, resizeMode: m.resizeMode } }, null, 2);

export function macroFromJson(text: string): Macro {
  const d = JSON.parse(text);
  const m = d?.macro ?? d;
  if (!m || !Array.isArray(m.steps)) throw new Error(t("Ce fichier n'est pas une macro."));
  return { id: `m${Date.now()}`, name: String(m.name || "Macro"), steps: m.steps, resizeMode: m.resizeMode, created: Date.now() };
}
