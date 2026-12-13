// Plugins JavaScript.
//
// Un plugin est un dossier de %APPDATA%\com.ttsu.studio\plugins\ avec :
//   plugin.json  { "id", "name", "version", "author", "description", "main": "main.js" }
//   main.js      le code, qui utilise l'objet global `ttsu` (voir PLUGIN_TYPES plus bas).
//
// Chaque plugin tourne dans son propre Web Worker : il n'a accès ni à la page, ni aux fichiers,
// ni au réseau. Il échange seulement des images (ImageData) avec l'appli par messages.

import { invoke } from "@tauri-apps/api/core";
import { t } from "./i18n";

declare const __APP_VERSION__: string;

export interface PluginManifest {
  id: string;
  name: string;
  version?: string;
  author?: string;
  description?: string;
  main?: string;
}

export interface PluginParam {
  id: string;
  label: string;
  type: "range" | "checkbox" | "color" | "select";
  min?: number;
  max?: number;
  step?: number;
  default?: number | boolean | string;
  options?: { value: string; label: string }[];
}

export interface PluginAction {
  /** Identifiant global : plugin:action. */
  key: string;
  pluginId: string;
  pluginName: string;
  id: string;
  label: string;
  kind: "command" | "filter";
  description?: string;
  params?: PluginParam[];
}

export interface PluginInfo {
  dir: string;
  manifest: PluginManifest;
  enabled: boolean;
  status: "loading" | "ready" | "error" | "off";
  error?: string;
  actions: PluginAction[];
  logs: string[];
}

interface PluginSource {
  dir: string;
  manifest: string;
  code: string;
  error: string | null;
}

/** Ce que l'appli donne aux plugins (le document ouvert). */
export interface PluginHostApi {
  info(): { name: string; width: number; height: number; textureName: string | null; layer: string | null; hasSelection: boolean } | null;
  pixels(): ImageData | null;
  composite(): ImageData | null;
  selection(): ImageData | null;
  setPixels(img: ImageData, label: string): boolean;
  addLayer(img: ImageData, name: string): void;
  notify(text: string, kind?: "ok" | "error" | "warn"): void;
}

const DISABLED_KEY = "ttsu.disabledPlugins";
const disabledSet = () => {
  try {
    return new Set<string>(JSON.parse(localStorage.getItem(DISABLED_KEY) ?? "[]"));
  } catch {
    return new Set<string>();
  }
};

/** Code chargé avant celui du plugin, dans le worker. */
const SDK = String.raw`
"use strict";
const __reg = { commands: {}, filters: {} };
const __wait = {};
let __seq = 0;
const __post = self.postMessage.bind(self);
function __call(op, args, transfer) {
  return new Promise((resolve, reject) => {
    const id = ++__seq;
    __wait[id] = { resolve, reject };
    __post({ type: "call", id, op, args }, transfer || []);
  });
}
const __str = (v) => { try { return typeof v === "string" ? v : JSON.stringify(v); } catch { return String(v); } };
const __check = (o, what) => {
  if (!o || typeof o.id !== "string" || !o.id) throw new Error(what + " : il manque « id ».");
  if (typeof o.label !== "string" || !o.label) throw new Error(what + " « " + o.id + " » : il manque « label ».");
};
self.ttsu = Object.freeze({
  appVersion: __APP_VERSION__,
  apiVersion: 1,
  registerCommand(c) {
    __check(c, "registerCommand");
    if (typeof c.run !== "function") throw new Error("registerCommand « " + c.id + " » : il manque la fonction run().");
    __reg.commands[c.id] = c;
    __post({ type: "register", kind: "command", id: c.id, label: c.label, description: c.description || "" });
  },
  registerFilter(f) {
    __check(f, "registerFilter");
    if (typeof f.apply !== "function") throw new Error("registerFilter « " + f.id + " » : il manque la fonction apply(image, params).");
    __reg.filters[f.id] = f;
    __post({ type: "register", kind: "filter", id: f.id, label: f.label, description: f.description || "", params: f.params || [] });
  },
  notify(text, kind) { __post({ type: "notify", text: __str(text), kind: kind || "ok" }); },
  log(...args) { __post({ type: "log", text: args.map(__str).join(" ") }); },
  getInfo() { return __call("info"); },
  getImage() { return __call("pixels"); },
  getComposite() { return __call("composite"); },
  getSelection() { return __call("selection"); },
  setImage(image, label) { return __call("setPixels", { image, label: label || "" }); },
  addLayer(image, name) { return __call("addLayer", { image, name: name || "" }); },
  createImage(width, height) { return new ImageData(width, height); },
  clamp(v) { return v < 0 ? 0 : v > 255 ? 255 : v; },
});
self.console = { log: (...a) => self.ttsu.log(...a), warn: (...a) => self.ttsu.log(...a), error: (...a) => self.ttsu.log(...a), info: (...a) => self.ttsu.log(...a) };
self.onmessage = async (e) => {
  const m = e.data;
  if (m.type === "result") {
    const w = __wait[m.id];
    delete __wait[m.id];
    if (w) m.error ? w.reject(new Error(m.error)) : w.resolve(m.value);
    return;
  }
  try {
    if (m.type === "run") {
      const c = __reg.commands[m.id];
      if (!c) throw new Error("Commande inconnue : " + m.id);
      await c.run();
      __post({ type: "done", rid: m.rid });
    } else if (m.type === "filter") {
      const f = __reg.filters[m.id];
      if (!f) throw new Error("Filtre inconnu : " + m.id);
      const out = (await f.apply(m.image, m.params || {})) || m.image;
      if (!(out instanceof ImageData)) throw new Error("apply() doit rendre une ImageData.");
      __post({ type: "done", rid: m.rid, image: out }, [out.data.buffer]);
    }
  } catch (err) {
    __post({ type: "done", rid: m.rid, error: String((err && (err.message || err)) || err), stack: String((err && err.stack) || "") });
  }
};
// Pas de réseau ni de chargement de code extérieur.
for (const k of ["fetch", "XMLHttpRequest", "WebSocket", "EventSource", "importScripts", "indexedDB", "caches"]) {
  try { Object.defineProperty(self, k, { value: undefined, configurable: false, writable: false }); } catch {}
}
`;

interface Running {
  worker: Worker;
  pending: Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>;
}

export class PluginHost {
  plugins: PluginInfo[] = [];
  private running = new Map<string, Running>();
  private listeners = new Set<() => void>();
  private rid = 0;
  dir: string | null = null;

  constructor(private api: () => PluginHostApi) {}

  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }
  private emit() {
    this.plugins = [...this.plugins];
    this.listeners.forEach((f) => f());
  }

  get actions(): PluginAction[] {
    return this.plugins.filter((p) => p.status === "ready").flatMap((p) => p.actions);
  }

  stopAll() {
    for (const r of this.running.values()) r.worker.terminate();
    this.running.clear();
  }

  /** Relit le dossier des plugins et relance ceux qui sont activés. */
  async reload(sources?: PluginSource[]) {
    this.stopAll();
    const list = sources ?? (await invoke<PluginSource[]>("list_plugins"));
    const off = disabledSet();
    this.plugins = list.map((src) => {
      let manifest: PluginManifest;
      try {
        const m = JSON.parse(src.manifest);
        const id = typeof m.id === "string" && m.id ? m.id : src.dir.split(/[\\/]/).pop()!;
        manifest = { id, name: typeof m.name === "string" && m.name ? m.name : id, version: m.version, author: m.author, description: m.description, main: m.main };
      } catch (e) {
        const id = src.dir.split(/[\\/]/).pop()!;
        return { dir: src.dir, manifest: { id, name: id }, enabled: false, status: "error", error: `plugin.json : ${e instanceof Error ? e.message : e}`, actions: [], logs: [] } as PluginInfo;
      }
      const enabled = !off.has(manifest.id);
      const info: PluginInfo = { dir: src.dir, manifest, enabled, status: src.error ? "error" : enabled ? "loading" : "off", error: src.error ?? undefined, actions: [], logs: [] };
      if (enabled && !src.error) this.start(info, src.code);
      return info;
    });
    this.emit();
    // Attend la fin du chargement (ou 3 s au plus).
    const t0 = Date.now();
    while (this.plugins.some((p) => p.status === "loading") && Date.now() - t0 < 3000) await new Promise((r) => setTimeout(r, 50));
    for (const p of this.plugins)
      if (p.status === "loading") {
        p.status = "error";
        p.error = "Le plugin ne répond pas (boucle infinie au chargement ?).";
        this.running.get(p.manifest.id)?.worker.terminate();
        this.running.delete(p.manifest.id);
      }
    this.emit();
  }

  setEnabled(id: string, on: boolean) {
    const off = disabledSet();
    if (on) off.delete(id);
    else off.add(id);
    localStorage.setItem(DISABLED_KEY, JSON.stringify([...off]));
  }

  private start(info: PluginInfo, code: string) {
    const src = `const __APP_VERSION__ = ${JSON.stringify(typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "dev")};\n${SDK}\ntry {\n${code}\n;self.postMessage({ type: "ready" });\n} catch (e) { self.postMessage({ type: "loaderror", error: String((e && e.message) || e), stack: String((e && e.stack) || "") }); }\n`;
    const prefixLines = src.slice(0, src.indexOf(code)).split("\n").length - 1;
    const where = (message: string, stack?: string) => {
      // Ligne de l'erreur dans main.js (dernier cadre de la pile qui est dans le code du plugin).
      const lines = [...(stack ?? "").matchAll(/:(\d+):(\d+)\)?$/gm)].map((m) => Number(m[1]) - prefixLines).filter((n) => n > 0 && n <= code.split("\n").length);
      return lines.length ? t("{0}, ligne {1} : {2}", info.manifest.main ?? "main.js", lines[0], message) : message;
    };
    const url = URL.createObjectURL(new Blob([src], { type: "text/javascript" }));
    let worker: Worker;
    try {
      worker = new Worker(url, { name: info.manifest.id });
    } catch (e) {
      info.status = "error";
      info.error = String(e);
      return;
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    }
    const run: Running = { worker, pending: new Map() };
    this.running.set(info.manifest.id, run);
    worker.onerror = (e) => {
      e.preventDefault();
      const msg = e.message || "Erreur dans le plugin.";
      if (info.status === "loading") {
        info.status = "error";
        info.error = msg;
      } else info.logs = [...info.logs.slice(-49), msg];
      for (const p of run.pending.values()) p.reject(new Error(msg));
      run.pending.clear();
      this.emit();
    };
    worker.onmessage = async (e) => {
      const m = e.data;
      if (m.type === "ready") {
        info.status = "ready";
        this.emit();
      } else if (m.type === "loaderror") {
        info.status = "error";
        info.error = where(m.error, m.stack);
        this.emit();
      } else if (m.type === "register") {
        info.actions = [
          ...info.actions.filter((a) => a.id !== m.id),
          {
            key: `${info.manifest.id}:${m.id}`,
            pluginId: info.manifest.id,
            pluginName: info.manifest.name,
            id: m.id,
            label: String(m.label),
            kind: m.kind,
            description: m.description,
            params: Array.isArray(m.params) ? (m.params as PluginParam[]).filter((p) => p && typeof p.id === "string") : undefined,
          },
        ];
      } else if (m.type === "notify") this.api().notify(`${info.manifest.name} : ${m.text}`, m.kind);
      else if (m.type === "log") {
        info.logs = [...info.logs.slice(-49), m.text];
        this.emit();
      } else if (m.type === "call") this.answer(info, worker, m.id, m.op, m.args);
      else if (m.type === "done") {
        const p = run.pending.get(m.rid);
        run.pending.delete(m.rid);
        if (!p) return;
        if (m.error) {
          const msg = where(m.error, m.stack);
          info.logs = [...info.logs.slice(-49), msg];
          p.reject(new Error(msg));
        }
        else p.resolve(m.image ?? null);
      }
    };
  }

  private answer(info: PluginInfo, worker: Worker, id: number, op: string, args: { image?: ImageData; label?: string; name?: string }) {
    const api = this.api();
    const reply = (value: unknown, error?: string) => {
      const transfer = value instanceof ImageData ? [value.data.buffer] : [];
      worker.postMessage({ type: "result", id, value, error }, transfer);
    };
    try {
      if (op === "info") return reply(api.info());
      if (op === "pixels") return reply(api.pixels());
      if (op === "composite") return reply(api.composite());
      if (op === "selection") return reply(api.selection());
      if (op === "setPixels") {
        if (!(args?.image instanceof ImageData)) throw new Error("setImage() attend une ImageData.");
        return reply(api.setPixels(args.image, args.label || info.manifest.name));
      }
      if (op === "addLayer") {
        if (!(args?.image instanceof ImageData)) throw new Error("addLayer() attend une ImageData.");
        api.addLayer(args.image, args.name || info.manifest.name);
        return reply(true);
      }
      reply(null, `Fonction inconnue : ${op}`);
    } catch (e) {
      reply(null, e instanceof Error ? e.message : String(e));
    }
  }

  private send<T>(pluginId: string, msg: Record<string, unknown>, transfer: Transferable[] = [], timeoutMs = 60000): Promise<T> {
    const run = this.running.get(pluginId);
    if (!run) return Promise.reject(new Error("Plugin arrêté."));
    const rid = ++this.rid;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        run.pending.delete(rid);
        reject(new Error("Le plugin met trop de temps à répondre."));
      }, timeoutMs);
      run.pending.set(rid, {
        resolve: (v) => {
          clearTimeout(timer);
          resolve(v as T);
        },
        reject: (e) => {
          clearTimeout(timer);
          reject(e);
        },
      });
      run.worker.postMessage({ ...msg, rid }, transfer);
    });
  }

  /** Lance une commande. */
  runCommand(a: PluginAction) {
    return this.send<void>(a.pluginId, { type: "run", id: a.id }, [], 5 * 60000);
  }

  /** Applique un filtre à une copie de l'image et rend le résultat. */
  runFilter(a: PluginAction, image: ImageData, params: Record<string, unknown>) {
    const copy = new ImageData(new Uint8ClampedArray(image.data), image.width, image.height);
    return this.send<ImageData>(a.pluginId, { type: "filter", id: a.id, image: copy, params }, [copy.data.buffer]);
  }
}

/** Valeurs par défaut des réglages d'un filtre. */
export function defaultParams(params: PluginParam[] = []) {
  const out: Record<string, unknown> = {};
  for (const p of params) out[p.id] = p.default ?? (p.type === "checkbox" ? false : p.type === "color" ? "#ffffff" : p.type === "select" ? p.options?.[0]?.value ?? "" : p.min ?? 0);
  return out;
}

// ---------- fichiers fournis aux créateurs de plugins ----------

/** Types de l'API, pour l'autocomplétion dans VS Code (fichier ttsu.d.ts). */
export const PLUGIN_TYPES = `// API des plugins de TCG Texture Studio (version 1).
// Mets ce fichier à côté de ton main.js pour l'autocomplétion dans VS Code.

interface TtsuParam {
  id: string;
  label: string;
  type: "range" | "checkbox" | "color" | "select";
  min?: number;
  max?: number;
  step?: number;
  default?: number | boolean | string;
  options?: { value: string; label: string }[];
}

interface TtsuInfo {
  /** Nom du document. */
  name: string;
  width: number;
  height: number;
  /** Nom de la texture du jeu si elle vient du mod. */
  textureName: string | null;
  /** Calque actif. */
  layer: string | null;
  hasSelection: boolean;
}

interface Ttsu {
  appVersion: string;
  apiVersion: number;
  /** Ajoute une commande au menu Plugins. */
  registerCommand(c: { id: string; label: string; description?: string; run(): void | Promise<void> }): void;
  /** Ajoute un filtre au menu Plugins, avec aperçu et réglages. apply() reçoit une copie de l'image et rend l'image modifiée. */
  registerFilter(f: {
    id: string;
    label: string;
    description?: string;
    params?: TtsuParam[];
    apply(image: ImageData, params: Record<string, any>): ImageData | void | Promise<ImageData | void>;
  }): void;
  /** Message en bas de l'écran. */
  notify(text: string, kind?: "ok" | "warn" | "error"): void;
  /** Ligne dans le journal du plugin (gestionnaire de plugins). console.log() fait pareil. */
  log(...values: unknown[]): void;
  /** Document ouvert, ou null. */
  getInfo(): Promise<TtsuInfo | null>;
  /** Pixels du calque actif. */
  getImage(): Promise<ImageData | null>;
  /** Image entière (calques visibles fusionnés). */
  getComposite(): Promise<ImageData | null>;
  /** Sélection : alpha 255 = sélectionné. null sans sélection. */
  getSelection(): Promise<ImageData | null>;
  /** Remplace le calque actif (seulement dans la sélection s'il y en a une). Annulable avec Ctrl+Z. */
  setImage(image: ImageData, historyLabel?: string): Promise<boolean>;
  /** Nouveau calque au-dessus du calque actif. */
  addLayer(image: ImageData, name?: string): Promise<boolean>;
  createImage(width: number, height: number): ImageData;
  /** Limite une valeur entre 0 et 255. */
  clamp(v: number): number;
}

declare const ttsu: Ttsu;
`;

/** Plugin d'exemple installé au premier lancement : plusieurs filtres et commandes commentés. */
export const EXAMPLE_PLUGIN = {
  manifest: {
    id: "exemples",
    name: "Exemples TTSU",
    version: "1.0.0",
    author: "TCG Texture Studio",
    description: "Filtres et commandes d'exemple. Ouvre main.js pour voir comment écrire un plugin.",
    main: "main.js",
  },
  code: `/// <reference path="../ttsu.d.ts" />
// Plugin d'exemple de TCG Texture Studio.
// Modifie ce fichier puis clique « Recharger » dans Plugins › Gestionnaire de plugins.
// Les images sont des ImageData : data contient 4 octets par pixel (rouge, vert, bleu, alpha).

// ---- Filtre avec réglages : pixel art ----
ttsu.registerFilter({
  id: "pixel-art",
  label: "Pixel art",
  description: "Gros pixels et palette réduite.",
  params: [
    { id: "size", label: "Taille des pixels", type: "range", min: 2, max: 32, step: 1, default: 8 },
    { id: "levels", label: "Niveaux par couleur", type: "range", min: 2, max: 16, step: 1, default: 6 },
  ],
  apply(img, p) {
    const { width: w, height: h, data: d } = img;
    const s = Math.max(1, Math.round(p.size * Math.max(w, h) / 1024)) || 1;
    const q = 255 / (p.levels - 1);
    for (let y = 0; y < h; y += s)
      for (let x = 0; x < w; x += s) {
        const i = (y * w + x) * 4;
        const r = Math.round(d[i] / q) * q, g = Math.round(d[i + 1] / q) * q, b = Math.round(d[i + 2] / q) * q, a = d[i + 3];
        for (let yy = y; yy < Math.min(y + s, h); yy++)
          for (let xx = x; xx < Math.min(x + s, w); xx++) {
            const j = (yy * w + xx) * 4;
            d[j] = r; d[j + 1] = g; d[j + 2] = b; d[j + 3] = a;
          }
      }
    return img;
  },
});

// ---- Filtre : vignette ----
ttsu.registerFilter({
  id: "vignette",
  label: "Vignette",
  description: "Assombrit les bords de l'image.",
  params: [
    { id: "force", label: "Force", type: "range", min: 0, max: 100, default: 55 },
    { id: "color", label: "Couleur", type: "color", default: "#000000" },
  ],
  apply(img, p) {
    const { width: w, height: h, data: d } = img;
    const c = parseInt(p.color.slice(1), 16), cr = c >> 16, cg = (c >> 8) & 255, cb = c & 255;
    const k = p.force / 100;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const dx = x / w - 0.5, dy = y / h - 0.5;
        const t = Math.min(1, Math.max(0, (Math.sqrt(dx * dx + dy * dy) - 0.25) / 0.45)) * k;
        const i = (y * w + x) * 4;
        d[i] += (cr - d[i]) * t; d[i + 1] += (cg - d[i + 1]) * t; d[i + 2] += (cb - d[i + 2]) * t;
      }
    return img;
  },
});

// ---- Filtre : postériser / effet BD ----
ttsu.registerFilter({
  id: "comic",
  label: "Effet BD",
  params: [
    { id: "levels", label: "Niveaux", type: "range", min: 2, max: 8, default: 4 },
    { id: "boost", label: "Couleurs vives", type: "checkbox", default: true },
  ],
  apply(img, p) {
    const d = img.data, q = 255 / (p.levels - 1);
    for (let i = 0; i < d.length; i += 4) {
      let r = d[i], g = d[i + 1], b = d[i + 2];
      if (p.boost) {
        const m = (r + g + b) / 3;
        r = ttsu.clamp(m + (r - m) * 1.5); g = ttsu.clamp(m + (g - m) * 1.5); b = ttsu.clamp(m + (b - m) * 1.5);
      }
      d[i] = Math.round(r / q) * q; d[i + 1] = Math.round(g / q) * q; d[i + 2] = Math.round(b / q) * q;
    }
    return img;
  },
});

// ---- Commande : inverser les couleurs du calque actif ----
ttsu.registerCommand({
  id: "invert",
  label: "Inverser les couleurs",
  async run() {
    const img = await ttsu.getImage();
    if (!img) return ttsu.notify("Ouvre une texture d'abord.", "warn");
    for (let i = 0; i < img.data.length; i += 4) {
      img.data[i] = 255 - img.data[i];
      img.data[i + 1] = 255 - img.data[i + 1];
      img.data[i + 2] = 255 - img.data[i + 2];
    }
    await ttsu.setImage(img, "Inverser les couleurs");
  },
});

// ---- Commande : cadre doré sur un nouveau calque ----
ttsu.registerCommand({
  id: "frame",
  label: "Ajouter un cadre doré",
  async run() {
    const info = await ttsu.getInfo();
    if (!info) return ttsu.notify("Ouvre une texture d'abord.", "warn");
    const c = new OffscreenCanvas(info.width, info.height);
    const g = c.getContext("2d");
    const t = Math.max(4, Math.round(Math.min(info.width, info.height) * 0.035));
    const grad = g.createLinearGradient(0, 0, info.width, info.height);
    grad.addColorStop(0, "#fff1a8"); grad.addColorStop(0.5, "#d4a017"); grad.addColorStop(1, "#8a6508");
    g.strokeStyle = grad;
    g.lineWidth = t;
    g.strokeRect(t / 2, t / 2, info.width - t, info.height - t);
    await ttsu.addLayer(g.getImageData(0, 0, info.width, info.height), "Cadre doré");
  },
});

// ---- Commande : statistiques de la texture ----
ttsu.registerCommand({
  id: "stats",
  label: "Statistiques de la texture",
  async run() {
    const info = await ttsu.getInfo();
    const img = await ttsu.getComposite();
    if (!info || !img) return ttsu.notify("Ouvre une texture d'abord.", "warn");
    let transparent = 0, r = 0, g = 0, b = 0;
    const n = img.width * img.height;
    for (let i = 0; i < img.data.length; i += 4) {
      if (img.data[i + 3] < 8) transparent++;
      r += img.data[i]; g += img.data[i + 1]; b += img.data[i + 2];
    }
    const hex = (v) => Math.round(v / n).toString(16).padStart(2, "0");
    ttsu.notify(info.name + " · " + info.width + "×" + info.height + " · " + Math.round((transparent / n) * 100) + " % transparent · couleur moyenne #" + hex(r) + hex(g) + hex(b));
  },
});
`,
};

/** Modèle de départ pour « Créer un plugin ». */
export const NEW_PLUGIN = (id: string, name: string) => ({
  manifest: { id, name, version: "1.0.0", author: "", description: "Mon plugin pour TCG Texture Studio.", main: "main.js" },
  code: `/// <reference path="../ttsu.d.ts" />
// ${name}
// Doc : ouvre plugins/exemples/main.js pour plus d'exemples, et ttsu.d.ts pour toute l'API.

ttsu.registerFilter({
  id: "mon-filtre",
  label: "Mon filtre",
  params: [{ id: "force", label: "Force", type: "range", min: 0, max: 100, default: 50 }],
  apply(img, p) {
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      // Exemple : passe en noir et blanc selon la force.
      const gris = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
      const k = p.force / 100;
      d[i] += (gris - d[i]) * k;
      d[i + 1] += (gris - d[i + 1]) * k;
      d[i + 2] += (gris - d[i + 2]) * k;
    }
    return img;
  },
});

ttsu.registerCommand({
  id: "bonjour",
  label: "Dire bonjour",
  async run() {
    const info = await ttsu.getInfo();
    ttsu.notify(info ? "Bonjour ! Texture ouverte : " + info.name : "Bonjour ! Aucune texture ouverte.");
  },
});
`,
});
