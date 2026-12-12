// Préférences de l'interface, enregistrées dans le stockage local de l'appli.

export interface Theme {
  id: string;
  name: string;
  dark: boolean;
  vars: Record<string, string>;
}

export const THEMES: Theme[] = [
  {
    id: "dark",
    name: "Sombre",
    dark: true,
    vars: { bg: "#121318", panel: "#1a1c23", "panel-2": "#22252e", line: "#2e323d", text: "#e7e9ee", muted: "#8d93a3", workspace: "#0d0e12", input: "#0e0f13" },
  },
  {
    id: "light",
    name: "Clair",
    dark: false,
    vars: { bg: "#eef0f4", panel: "#ffffff", "panel-2": "#f1f3f7", line: "#d8dce4", text: "#1c1f26", muted: "#646b7a", workspace: "#dfe2e8", input: "#ffffff" },
  },
  {
    id: "midnight",
    name: "Minuit",
    dark: true,
    vars: { bg: "#0b1020", panel: "#111833", "panel-2": "#18213f", line: "#26315a", text: "#e3e8ff", muted: "#8a94c0", workspace: "#070b17", input: "#0a0f22" },
  },
  {
    id: "booster",
    name: "Booster",
    dark: true,
    vars: { bg: "#160f1f", panel: "#1f152c", "panel-2": "#2a1d3b", line: "#3b2a52", text: "#f1e8ff", muted: "#a693c2", workspace: "#100a17", input: "#140d1d" },
  },
  {
    id: "cardshop",
    name: "Boutique",
    dark: false,
    vars: { bg: "#f6efe3", panel: "#fffaf2", "panel-2": "#f3e8d6", line: "#e0d0b6", text: "#2e2418", muted: "#7c6a52", workspace: "#e9dcc6", input: "#fffdf8" },
  },
  {
    id: "contrast",
    name: "Contraste élevé",
    dark: true,
    vars: { bg: "#000000", panel: "#000000", "panel-2": "#111111", line: "#ffffff", text: "#ffffff", muted: "#d0d0d0", workspace: "#000000", input: "#000000" },
  },
];

export const ACCENTS = ["#f5b301", "#ff5d8f", "#4dabf7", "#3ddc97", "#b197fc", "#ff8a3d", "#ff4d4d"];

export interface Settings {
  theme: string;
  accent: string;
  /** Échelle de l'interface en pourcentage. */
  uiScale: number;
  /** Intervalle de sauvegarde automatique en minutes (0 = désactivée). */
  autosaveMinutes: number;
  /** Sauvegarder l'ancienne version avant d'écraser un fichier. */
  backups: boolean;
  /** Afficher l'écran de démarrage. */
  splash: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: "dark",
  accent: "#f5b301",
  uiScale: 100,
  autosaveMinutes: 2,
  backups: true,
  splash: true,
};

const KEY = "ttsu.settings";

export function loadSettings(): Settings {
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    return DEFAULT_SETTINGS;
  }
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

export function applyTheme(s: Settings) {
  const theme = THEMES.find((t) => t.id === s.theme) ?? THEMES[0];
  const root = document.documentElement;
  for (const [k, v] of Object.entries(theme.vars)) root.style.setProperty(`--${k}`, v);
  root.style.setProperty("--accent", s.accent);
  root.style.setProperty("--accent-text", readableOn(s.accent));
  root.style.setProperty("color-scheme", theme.dark ? "dark" : "light");
  root.dataset.theme = theme.dark ? "dark" : "light";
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
