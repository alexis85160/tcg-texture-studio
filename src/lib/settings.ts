// Préférences de l'interface, enregistrées dans le stockage local de l'appli.

/**
 * Un thème est un fichier JSON. Les thèmes intégrés sont décrits ici ; les
 * thèmes perso vivent dans %APPDATA%\com.ttsu.studio\themes\*.json et
 * peuvent être édités à la main ou dans l'éditeur de thèmes.
 */
export interface ThemeColors {
  bg: string;
  panel: string;
  "panel-2": string;
  line: string;
  text: string;
  muted: string;
  workspace: string;
  input: string;
  /** Couleur d'accent propre au thème (sinon celle des paramètres). */
  accent?: string;
  /** Deuxième couleur de la marque (dégradés, outil actif, lueurs). */
  "accent-2"?: string;
  "checker-a"?: string;
  "checker-b"?: string;
}

export interface Theme {
  id: string;
  name: string;
  /** Base claire ou sombre (contrôles natifs, barres de défilement). */
  base: "dark" | "light";
  author?: string;
  colors: ThemeColors;
  /** Arrondi des boutons et champs, en pixels. */
  radius?: number;
  font?: string;
  fontSize?: number;
  /** Thème perso (fichier JSON modifiable) ou intégré. */
  user?: boolean;
  /** Chemin du fichier JSON pour un thème perso. */
  path?: string;
}

const DARK: ThemeColors = { bg: "#121318", panel: "#1a1c23", "panel-2": "#22252e", line: "#2e323d", text: "#e7e9ee", muted: "#8d93a3", workspace: "#0d0e12", input: "#0e0f13", "checker-a": "#2b2d33", "checker-b": "#3a3d45" };
const LIGHT: ThemeColors = { bg: "#eef0f4", panel: "#ffffff", "panel-2": "#f1f3f7", line: "#d8dce4", text: "#1c1f26", muted: "#646b7a", workspace: "#dfe2e8", input: "#ffffff", "checker-a": "#ffffff", "checker-b": "#d9dce2" };

/** Couleurs du logo : violet profond, magenta, or et orange. */
export const BRAND = { purple: "#7b1fe0", violet: "#a43dff", magenta: "#d63cff", gold: "#ffc21a", orange: "#ff8a00" };

export const BUILTIN_THEMES: Theme[] = [
  {
    id: "studio",
    name: "Studio (violet et or)",
    base: "dark",
    colors: { bg: "#110a1e", panel: "#190f2c", "panel-2": "#23163d", line: "#342253", text: "#f4eeff", muted: "#a796c8", workspace: "#0b0614", input: "#130b22", accent: BRAND.gold, "accent-2": BRAND.violet, "checker-a": "#241a36", "checker-b": "#312447" },
  },
  {
    id: "studio-light",
    name: "Studio clair",
    base: "light",
    colors: { bg: "#f3effa", panel: "#ffffff", "panel-2": "#f1ebfb", line: "#ddd2ef", text: "#211533", muted: "#6c5c88", workspace: "#e4dcf1", input: "#ffffff", accent: "#ff9d00", "accent-2": BRAND.purple, "checker-a": "#ffffff", "checker-b": "#e0d8ec" },
  },
  {
    id: "studio-hybrid",
    name: "Studio hybride",
    base: "dark",
    colors: { bg: "#110a1e", panel: "#190f2c", "panel-2": "#23163d", line: "#342253", text: "#f4eeff", muted: "#a796c8", workspace: "#cfc8db", input: "#130b22", accent: BRAND.gold, "accent-2": BRAND.violet, "checker-a": "#ffffff", "checker-b": "#ddd6e8" },
  },
  { id: "dark", name: "Sombre", base: "dark", colors: DARK },
  { id: "light", name: "Clair", base: "light", colors: LIGHT },
  {
    id: "hybrid",
    name: "Hybride",
    base: "dark",
    // Panneaux sombres, zone de travail claire : on juge les couleurs sur fond neutre.
    colors: { ...DARK, workspace: "#c9ccd3", "checker-a": "#ffffff", "checker-b": "#dcdfe5" },
  },
  {
    id: "midnight",
    name: "Minuit",
    base: "dark",
    colors: { bg: "#0b1020", panel: "#111833", "panel-2": "#18213f", line: "#26315a", text: "#e3e8ff", muted: "#8a94c0", workspace: "#070b17", input: "#0a0f22", "checker-a": "#1a2140", "checker-b": "#252e55" },
  },
  {
    id: "booster",
    name: "Booster",
    base: "dark",
    colors: { bg: "#160f1f", panel: "#1f152c", "panel-2": "#2a1d3b", line: "#3b2a52", text: "#f1e8ff", muted: "#a693c2", workspace: "#100a17", input: "#140d1d", accent: "#ff5d8f", "accent-2": BRAND.magenta, "checker-a": "#2a1f36", "checker-b": "#3a2b4a" },
  },
  {
    id: "cardshop",
    name: "Boutique",
    base: "light",
    colors: { bg: "#f6efe3", panel: "#fffaf2", "panel-2": "#f3e8d6", line: "#e0d0b6", text: "#2e2418", muted: "#7c6a52", workspace: "#e9dcc6", input: "#fffdf8", accent: "#d9822b", "checker-a": "#fffaf2", "checker-b": "#eadcc4" },
  },
  {
    id: "contrast",
    name: "Contraste élevé",
    base: "dark",
    colors: { bg: "#000000", panel: "#000000", "panel-2": "#111111", line: "#ffffff", text: "#ffffff", muted: "#d0d0d0", workspace: "#000000", input: "#000000", accent: "#ffff00", "checker-a": "#202020", "checker-b": "#404040" },
  },
];

/** Thèmes intégrés + thèmes perso chargés depuis le disque. */
export let THEMES: Theme[] = [...BUILTIN_THEMES];

export function setUserThemes(list: Theme[]) {
  THEMES = [...BUILTIN_THEMES, ...list.map((t) => ({ ...t, user: true }))];
}

export const COLOR_KEYS: (keyof ThemeColors)[] = ["bg", "panel", "panel-2", "line", "text", "muted", "workspace", "input", "accent", "accent-2", "checker-a", "checker-b"];

export const COLOR_LABELS: Record<keyof ThemeColors, string> = {
  bg: "Fond de la fenêtre",
  panel: "Panneaux",
  "panel-2": "Panneaux (2e niveau)",
  line: "Bordures",
  text: "Texte",
  muted: "Texte secondaire",
  workspace: "Zone de travail",
  input: "Champs de saisie",
  accent: "Accent (facultatif)",
  "accent-2": "Accent secondaire (facultatif)",
  "checker-a": "Damier transparent A",
  "checker-b": "Damier transparent B",
};

/** Vérifie et complète un thème lu depuis un JSON. Lève une erreur lisible si invalide. */
export function parseTheme(json: string, fallbackId?: string): Theme {
  let t: Partial<Theme>;
  try {
    t = JSON.parse(json);
  } catch (e) {
    throw new Error(`JSON invalide : ${e instanceof Error ? e.message : e}`);
  }
  if (!t || typeof t !== "object") throw new Error("Le thème doit être un objet JSON.");
  if (!t.name) throw new Error("Il manque le champ \"name\".");
  const base = t.base === "light" ? "light" : "dark";
  const colors = { ...(base === "light" ? LIGHT : DARK), ...(t.colors ?? {}) } as ThemeColors;
  for (const [k, v] of Object.entries(colors)) {
    if (v !== undefined && !/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(String(v))) {
      throw new Error(`Couleur invalide pour "${k}" : ${v} (format attendu : #rrggbb).`);
    }
  }
  const id = (t.id || fallbackId || t.name).toString().toLowerCase().replace(/[^a-z0-9-_]+/g, "-");
  return {
    id,
    name: String(t.name),
    base,
    author: t.author,
    colors,
    radius: typeof t.radius === "number" ? t.radius : undefined,
    font: typeof t.font === "string" ? t.font : undefined,
    fontSize: typeof t.fontSize === "number" ? t.fontSize : undefined,
  };
}

/** Texte JSON d'un thème, prêt à être enregistré ou partagé. */
export function themeToJson(t: Theme) {
  const { id, name, base, author, colors, radius, font, fontSize } = t;
  return JSON.stringify({ id, name, base, author, colors, radius, font, fontSize }, null, 2);
}

export const ACCENTS = ["#ffc21a", "#ff8a00", "#d63cff", "#a43dff", "#f5b301", "#ff5d8f", "#4dabf7", "#3ddc97", "#b197fc", "#ff8a3d", "#ff4d4d"];

export interface Settings {
  /** "fixed" : un seul thème. "system" : suit le mode clair/sombre de Windows. */
  themeMode: "fixed" | "system";
  theme: string;
  /** Thèmes utilisés en mode "system". */
  systemDarkTheme: string;
  systemLightTheme: string;
  /** Utiliser l'accent du thème quand il en définit un. */
  themeAccent: boolean;
  accent: string;
  /** Échelle de l'interface en pourcentage. */
  uiScale: number;
  /** Intervalle de sauvegarde automatique en minutes (0 = désactivée). */
  autosaveMinutes: number;
  /** Sauvegarder l'ancienne version avant d'écraser un fichier. */
  backups: boolean;
  /** Afficher l'écran de démarrage. */
  splash: boolean;
  /** Animations de l'interface. */
  animations: boolean;
  /** Visite guidée déjà proposée (1.0). */
  tourDone?: boolean;
  /** Niveau d'animation (1.0) : off, reduced, normal, max. */
  motion?: "off" | "reduced" | "normal" | "max";
  /** Rouvrir la dernière texture ou le dernier projet au lancement. */
  restoreSession?: boolean;
  /** Après Ctrl+S dans le mod, envoyer la touche de rechargement au jeu. */
  autoReloadGame?: boolean;
  /** Touche de rechargement de TextureReplacer (F5 par défaut). */
  gameReloadKey?: string;
  /** Versions gardées par fichier dans les sauvegardes (0 = toutes). */
  backupKeep?: number;
  /** Sauvegardes plus vieilles que ce nombre de jours supprimées (0 = jamais). */
  backupMaxDays?: number;
  /** Dernière version de l'appli vue (pour « Quoi de neuf »). */
  seenVersion?: string;
  /** Chercher une nouvelle version au lancement (par défaut : oui). */
  autoUpdate?: boolean;
  /** Langue de l'interface ("auto" ou absent : celle de Windows). */
  language?: string;
  /** Fond de la zone de travail ("" : celui du thème). */
  workspaceBg?: string;
  /** Damier de transparence : couleurs ("theme", "light", "dark") et taille des cases en px. */
  checker?: "theme" | "light" | "dark";
  checkerSize?: number;
  /** Durée d'affichage des messages, en secondes (les erreurs restent deux fois plus longtemps). */
  toastSeconds?: number;
  /** Demander avant de quitter avec des modifications non enregistrées (par défaut : oui). */
  confirmQuit?: boolean;
  /** Surveiller si le jeu est lancé (pastille de la barre d'état, par défaut : oui). */
  watchGame?: boolean;
  /** Remplacement automatique : dossier de dépôt surveillé. */
  dropFolder?: string;
  dropEnabled?: boolean;
  /** Macro rejouée sur chaque image déposée. */
  dropMacro?: string;
  /** Mettre l'image à la taille de la texture du jeu (par défaut : oui). */
  dropFitSize?: boolean;
  /** Phase 14 : calculs dans des workers (par défaut : oui). */
  useWorkers?: boolean;
  /** Phase 14 : filtres lourds sur la carte graphique, WebGPU (par défaut : oui). */
  useGpu?: boolean;
  /** Phase 14 : qualité de la vue 3D. "auto" allège les gros modèles pendant les mouvements. */
  quality3d?: "auto" | "high" | "low";
  /** Phase 15 : PNG enregistrés avec la compression intelligente, sans perte (par défaut : oui). */
  smartPng?: boolean;
  /** Phase 15 : raccourcis personnalisés (« Menu › Commande » → « Ctrl+Maj+X », "" = aucun). */
  shortcuts?: Record<string, string>;
  /** Phase 15 : touches des outils personnalisées (id de l'outil → touche). */
  toolKeys?: Record<string, string>;
  /** Phase 15 : API REST locale. */
  apiEnabled?: boolean;
  apiPort?: number;
  apiToken?: string;
  /** Version du format des préférences (migrations). */
  v?: number;
}

export const DEFAULT_SETTINGS: Settings = {
  themeMode: "fixed",
  theme: "studio",
  systemDarkTheme: "studio",
  systemLightTheme: "studio-light",
  themeAccent: true,
  accent: "#ffc21a",
  uiScale: 100,
  autosaveMinutes: 2,
  backups: true,
  splash: true,
  animations: true,
  motion: "max",
  v: 2,
};

const KEY = "ttsu.settings";

export function loadSettings(): Settings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    const s: Settings = { ...DEFAULT_SETTINGS, ...raw };
    // v2 : nouvelle identité violet et or. Les anciens réglages par défaut passent au thème Studio.
    if (!raw.v || raw.v < 2) {
      if (s.theme === "dark") s.theme = "studio";
      if (s.systemDarkTheme === "dark") s.systemDarkTheme = "studio";
      if (s.systemLightTheme === "light") s.systemLightTheme = "studio-light";
      if (s.accent === "#f5b301") s.accent = DEFAULT_SETTINGS.accent;
      s.v = 2;
    }
    return s;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

/** Préférences en JSON (export), sans les données internes. */
export function settingsToJson(s: Settings) {
  const { seenVersion: _seen, v: _v, apiToken: _token, ...rest } = s;
  return JSON.stringify({ app: "TCG Texture Studio", settings: rest }, null, 2);
}

/** Relit un export de préférences. */
export function settingsFromJson(text: string, current: Settings): Settings {
  const data = JSON.parse(text);
  const raw = data && typeof data === "object" && data.settings && typeof data.settings === "object" ? data.settings : data;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Fichier de paramètres invalide.");
  const out: Settings = { ...current };
  for (const k of Object.keys(DEFAULT_SETTINGS).concat(Object.keys(raw)) as (keyof Settings)[]) {
    if (k in raw && k !== "v" && k !== "seenVersion") (out as unknown as Record<string, unknown>)[k] = raw[k];
  }
  return out;
}

export function saveSettings(s: Settings) {
  localStorage.setItem(KEY, JSON.stringify(s));
}

/** Choisit une couleur de texte lisible sur la couleur d'accent. */
function readableOn(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const l = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return l > 0.6 ? "#1a1400" : "#ffffff";
}

const systemQuery = typeof window !== "undefined" ? window.matchMedia("(prefers-color-scheme: dark)") : null;

export function systemIsDark() {
  return systemQuery?.matches ?? true;
}

export function onSystemThemeChange(fn: () => void) {
  systemQuery?.addEventListener("change", fn);
  return () => systemQuery?.removeEventListener("change", fn);
}

/** Thème effectivement utilisé selon le mode choisi. */
export function activeTheme(s: Settings): Theme {
  const id = s.themeMode === "system" ? (systemIsDark() ? s.systemDarkTheme : s.systemLightTheme) : s.theme;
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
}

export function applyTheme(s: Settings, preview?: Theme) {
  const theme = preview ?? activeTheme(s);
  const root = document.documentElement;
  const colors = { ...(theme.base === "light" ? LIGHT : DARK), ...theme.colors };
  for (const k of COLOR_KEYS) {
    if (k === "accent" || k === "accent-2") continue;
    const v = colors[k];
    if (v) root.style.setProperty(`--${k}`, v);
  }
  const accent = s.themeAccent && theme.colors.accent ? theme.colors.accent : s.accent;
  root.style.setProperty("--accent", accent);
  root.style.setProperty("--accent-text", readableOn(accent));
  root.style.setProperty("--accent-2", theme.colors["accent-2"] ?? BRAND.violet);
  if (s.workspaceBg) root.style.setProperty("--workspace", s.workspaceBg);
  if (s.checker === "light") {
    root.style.setProperty("--checker-a", "#ffffff");
    root.style.setProperty("--checker-b", "#d6d6d6");
  } else if (s.checker === "dark") {
    root.style.setProperty("--checker-a", "#2b2b2f");
    root.style.setProperty("--checker-b", "#1d1d21");
  }
  const cs = s.checkerSize ?? 16;
  root.style.setProperty("--checker-size", `${cs}px`);
  root.style.setProperty("--checker-half", `${cs / 2}px`);
  root.dataset.motion = s.animations === false ? "off" : (s.motion ?? "max");
  root.style.setProperty("--radius", `${theme.radius ?? 6}px`);
  root.style.setProperty("--font", theme.font ? `"${theme.font}", "Segoe UI", system-ui, sans-serif` : `"Segoe UI", system-ui, sans-serif`);
  root.style.setProperty("--font-size", `${theme.fontSize ?? 13}px`);
  root.style.setProperty("color-scheme", theme.base);
  root.dataset.theme = theme.base;
}

// ---------- projets récents ----------

const RECENT_KEY = "ttsu.recentProjects";

export function recentProjects(): string[] {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
  } catch {
    return [];
  }
}

export function pushRecentProject(path: string) {
  const list = [path, ...recentProjects().filter((p) => p.toLowerCase() !== path.toLowerCase())].slice(0, 10);
  localStorage.setItem(RECENT_KEY, JSON.stringify(list));
}

export function removeRecentProject(path: string) {
  localStorage.setItem(RECENT_KEY, JSON.stringify(recentProjects().filter((p) => p !== path)));
}
