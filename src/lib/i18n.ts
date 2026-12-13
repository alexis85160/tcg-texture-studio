// Langues de l'interface.
//
// Le français est la langue source : le code contient les textes en français, et une langue est
// un simple dictionnaire « texte français → traduction » (fichiers src/i18n/*.json, ou fichiers
// perso dans %APPDATA%\com.ttsu.studio\languages\*.json). Les textes avec des valeurs variables
// utilisent {0}, {1}… : « {0} texture(s) » → « {0} texture(s) ».
//
// La traduction est appliquée à l'affichage : un observateur relit les textes et les infobulles
// de la page dès qu'ils changent. Une phrase absente du dictionnaire reste en français.

import en from "../i18n/en.json";
import es from "../i18n/es.json";
import de from "../i18n/de.json";
import pt from "../i18n/pt.json";

export interface Language {
  code: string;
  /** Nom de la langue dans cette langue. */
  name: string;
  author?: string;
  /** Langue perso (fichier JSON) ou intégrée. */
  user?: boolean;
  path?: string;
  strings: Record<string, string>;
}

type Dict = { _name?: string; _author?: string; [fr: string]: string | undefined };
const pack = (code: string, d: Dict): Language => {
  const strings: Record<string, string> = {};
  for (const [k, v] of Object.entries(d)) if (!k.startsWith("_") && v) strings[k] = v;
  return { code, name: d._name ?? code, author: d._author, strings };
};

export const BUILTIN_LANGUAGES: Language[] = [
  { code: "fr", name: "Français", strings: {} },
  pack("en", en as Dict),
  pack("es", es as Dict),
  pack("de", de as Dict),
  pack("pt", pt as Dict),
];

/** Langue du système parmi celles disponibles (sinon anglais, sinon français). */
export function systemLanguage(list: Language[]) {
  const nav = (typeof navigator !== "undefined" ? navigator.languages ?? [navigator.language] : []).map((l) => l.toLowerCase());
  for (const l of nav) {
    const hit = list.find((x) => x.code.toLowerCase() === l) ?? list.find((x) => x.code.toLowerCase() === l.split("-")[0]);
    if (hit) return hit.code;
  }
  return list.some((x) => x.code === "en") ? "en" : "fr";
}

// ---------- moteur ----------

interface Pattern {
  re: RegExp;
  out: string;
  weight: number;
}

let current = "fr";
let exact = new Map<string, string>();
let patterns: Pattern[] = [];

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function compile(lang: Language) {
  exact = new Map();
  patterns = [];
  for (const [fr, tr] of Object.entries(lang.strings)) {
    const key = fr.replace(/\s+/g, " ").trim();
    if (/\{\d+\}/.test(key)) {
      const parts = key.split(/(\{\d+\})/);
      const order: number[] = [];
      const src = parts
        .map((p) => {
          const m = /^\{(\d+)\}$/.exec(p);
          if (m) {
            order.push(Number(m[1]));
            return "([\\s\\S]*?)";
          }
          return escapeRe(p);
        })
        .join("");
      const re = new RegExp(`^${src}$`);
      // Remet les valeurs dans l'ordre {0}, {1}… quel que soit leur ordre dans la phrase.
      const out = tr.replace(/\{(\d+)\}/g, (_, n) => `{#${order.indexOf(Number(n))}}`);
      patterns.push({ re, out, weight: key.replace(/\{\d+\}/g, "").length });
    } else exact.set(key, tr);
  }
  patterns.sort((a, b) => b.weight - a.weight);
}

/** Traduit un texte (garde les espaces autour). Sans traduction connue, rend le texte tel quel. */
export function tr(text: string, depth = 0): string {
  if (current === "fr" || !text) return text;
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(text)!;
  const core = m[2].replace(/\s+/g, " ");
  if (!core || !/\p{L}/u.test(core)) return text;
  // Raccourcis clavier : Ctrl+Maj+S → Ctrl+Shift+S (touches traduites par les clés « key:… »).
  if (/^[A-Za-z]+(\+[A-Za-z0-9]+)+$/.test(core))
    return m[1] + core.split("+").map((k) => exact.get(`key:${k}`) ?? k).join("+") + m[3];
  const hit = exact.get(core);
  if (hit !== undefined) return m[1] + hit + m[3];
  if (depth < 2) {
    for (const p of patterns) {
      const r = p.re.exec(core);
      if (r) {
        const out = p.out.replace(/\{#(-?\d+)\}/g, (_, i) => {
          const v = r[Number(i) + 1] ?? "";
          return tr(v, depth + 1);
        });
        return m[1] + out + m[3];
      }
    }
  }
  return text;
}

/** Texte avec valeurs : t("{0} texture(s)", n). */
export const t = (fr: string, ...values: (string | number)[]) =>
  tr(fr).replace(/\{(\d+)\}/g, (_, i) => String(values[Number(i)] ?? ""));

// ---------- application à la page ----------

const ATTRS = ["title", "placeholder", "aria-label"];
/** Texte français d'origine de chaque nœud traduit. */
const originals = new Map<Text, { fr: string; shown: string }>();
let observer: MutationObserver | null = null;

const skip = (el: Element | null) =>
  !!el?.closest("script,style,textarea,[contenteditable='true'],[data-no-i18n],code,.texture-name:not(.tr-ok),.layer-name,.canvas-info");

function doText(node: Text) {
  const known = originals.get(node);
  const value = node.nodeValue ?? "";
  // Valeur écrite par nous : rien à faire. Sinon React (ou autre) a remis un texte français.
  if (known && known.shown === value) return;
  if (skip(node.parentElement)) return;
  const next = tr(value);
  if (next !== value) {
    originals.set(node, { fr: value, shown: next });
    node.nodeValue = next;
  } else if (known) originals.delete(node);
}

function doAttrs(el: Element) {
  if (skip(el)) return;
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (v === null) continue;
    const saved = el.getAttribute(`data-i18n-${a}`);
    const shown = el.getAttribute(`data-i18n-shown-${a}`);
    if (shown !== null && shown === v) continue;
    const next = tr(v);
    if (next !== v) {
      el.setAttribute(`data-i18n-${a}`, v);
      el.setAttribute(`data-i18n-shown-${a}`, next);
      el.setAttribute(a, next);
    } else if (saved !== null) {
      el.removeAttribute(`data-i18n-${a}`);
      el.removeAttribute(`data-i18n-shown-${a}`);
    }
  }
}

function walk(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) return doText(root as Text);
  if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return;
  if (root.nodeType === Node.ELEMENT_NODE) doAttrs(root as Element);
  const it = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let n = it.nextNode();
  while (n) {
    if (n.nodeType === Node.TEXT_NODE) doText(n as Text);
    else doAttrs(n as Element);
    n = it.nextNode();
  }
}

/** Remet toute la page en français (avant de changer de langue). */
function restore() {
  for (const [node, o] of originals) if (node.isConnected && node.nodeValue === o.shown) node.nodeValue = o.fr;
  originals.clear();
  document.querySelectorAll("[data-i18n-shown-title],[data-i18n-shown-placeholder],[data-i18n-shown-aria-label]").forEach((el) => {
    for (const a of ATTRS) {
      const fr = el.getAttribute(`data-i18n-${a}`);
      if (fr !== null && el.getAttribute(a) === el.getAttribute(`data-i18n-shown-${a}`)) el.setAttribute(a, fr);
      el.removeAttribute(`data-i18n-${a}`);
      el.removeAttribute(`data-i18n-shown-${a}`);
    }
  });
}

/** Choisit la langue et traduit la page (puis tout ce qui s'affiche ensuite). */
export function setLanguage(lang: Language) {
  observer?.disconnect();
  restore();
  current = lang.code;
  compile(lang);
  document.documentElement.lang = lang.code;
  if (current === "fr") return;
  walk(document.body);
  observer = new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === "characterData") doText(m.target as Text);
      else if (m.type === "attributes") doAttrs(m.target as Element);
      else m.addedNodes.forEach(walk);
    }
  });
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}

export const currentLanguage = () => current;

/** Part (en pourcentage) des textes de l'appli traduits dans cette langue. */
export function coverage(lang: Language, total: number) {
  if (lang.code === "fr") return 100;
  return Math.min(100, Math.round((Object.keys(lang.strings).length / Math.max(1, total)) * 100));
}

// ---------- langues perso (fichiers JSON) ----------

/** Nombre de textes de référence (ceux de la traduction anglaise intégrée). */
export const TOTAL_STRINGS = Object.keys(BUILTIN_LANGUAGES[1].strings).length;

/**
 * Lit un fichier de langue : { "_code": "it", "_name": "Italiano", "_author": "…", "texte français": "traduction", … }.
 * Sans _code, le nom du fichier sert de code (it.json → it). Un fichier dont le code est celui d'une
 * langue intégrée la complète ou corrige ses phrases.
 */
export function parseLanguage(text: string, fileName: string, path?: string): Language {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (e) {
    throw new Error(t("JSON invalide : {0}", e instanceof Error ? e.message : String(e)));
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error(tr("Le fichier doit être un objet JSON."));
  const d = data as Record<string, unknown>;
  const code = (typeof d._code === "string" && d._code.trim()) || fileName.replace(/\.json$/i, "");
  const strings: Record<string, string> = {};
  for (const [k, v] of Object.entries(d)) if (!k.startsWith("_") && typeof v === "string" && v.trim()) strings[k] = v;
  const base = BUILTIN_LANGUAGES.find((l) => l.code === code);
  return {
    code,
    name: (typeof d._name === "string" && d._name) || base?.name || code,
    author: typeof d._author === "string" ? d._author : undefined,
    user: true,
    path,
    strings: base ? { ...base.strings, ...strings } : strings,
  };
}

/** Assemble les langues intégrées et les fichiers perso (un fichier perso remplace la langue de même code). */
export function mergeLanguages(user: Language[]): Language[] {
  const out = BUILTIN_LANGUAGES.map((l) => user.find((u) => u.code === l.code) ?? l);
  for (const u of user) if (!out.some((l) => l.code === u.code)) out.push(u);
  return out;
}

/**
 * Modèle de traduction : toutes les phrases françaises, avec la traduction de `base` en face
 * (ou vide). À renommer en <code>.json et à compléter.
 */
export function translationTemplate(base: Language | undefined, code = "xx", name = "Ma langue"): string {
  const ref = BUILTIN_LANGUAGES[1].strings;
  const keys = Array.from(new Set([...Object.keys(ref), ...Object.keys(base?.strings ?? {})]));
  const obj: Record<string, string> = { _code: code, _name: name, _author: "" };
  for (const k of keys) obj[k] = base && base.code !== "fr" ? (base.strings[k] ?? "") : "";
  return JSON.stringify(obj, null, 1) + "\n";
}
