import { getCurrentWebview } from "@tauri-apps/api/webview";
import { EXAMPLE_PLUGIN, NEW_PLUGIN, PLUGIN_TYPES, PluginHost, type PluginAction, type PluginHostApi } from "./lib/plugins";
import { MacroDialog } from "./components/MacroDialog";
import { AutoReplaceDialog, useAutoReplace } from "./components/AutoReplace";
import { loadMacros, runMacro, saveMacros, type Macro, type MacroContext, type MacroStep } from "./lib/macros";
import { PluginFilterDialog, PluginManagerDialog } from "./components/PluginDialogs";
import { type Language, mergeLanguages, parseLanguage, setLanguage, systemLanguage, t, tr, translationTemplate } from "./lib/i18n";
import { Moon, Redo2, RefreshCw, Save, Search, Settings as SettingsIcon, ShieldCheck, SplitSquareHorizontal, Sun, Undo2 } from "lucide-react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { ask, open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { openUrl, revealItemInDir } from "@tauri-apps/plugin-opener";
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from "react";
import CanvasView, { type Guides } from "./components/CanvasView";
import type { UvLayout } from "./lib/scene3d";
import {
  BackupsDialog,
  DEFAULT_MOD_PATH,
  NewTextureDialog,
  RecoveryDialog,
  ResizeDialog,
  SaveAsDialog,
  SettingsDialog,
  SetupDialog,
} from "./components/Dialogs";
import { DockColumn, useDockLayout, type PanelDef } from "./components/Dock";
import LayersPanel from "./components/LayersPanel";
import MenuBar, { type Menu } from "./components/MenuBar";
import Splash from "./components/Splash";
import WindowControls from "./components/WindowControls";
import { celebrate, motionAtLeast, viewTransition } from "./lib/motion";
import Tour from "./components/Tour";
import { AboutDialog, BugReportDialog } from "./components/HelpDialogs";
import { logError, REPO_URL } from "./lib/diagnostics";
import { NotifCenter, ToastItem, type Toast } from "./components/Notifications";
import logoUrl from "./assets/logo.webp";
import ThemeEditor from "./components/ThemeEditor";
import TextureBrowser, { type BrowserTab } from "./components/TextureBrowser";
import LibraryPanel from "./components/LibraryPanel";
import { ModCheckDialog } from "./components/ModCheck";
import { PackDialog } from "./components/Packs";
import { BatchDialog } from "./components/Batch";
import { GeneratorDialog, type GeneratedResult } from "./components/Generator";
import CommandPalette from "./components/CommandPalette";
import { AdjustPanel, HistoryPanel, NEUTRAL, ToolOptions, Toolbar, TOOLS } from "./components/ToolPanel";
import {
  appDataDir,
  assetsRootFor,
  checkMod,
  checkTextureName,
  type ModIssue,
  deleteAppFile,
  fileExists,
  isDesktop,
  reloadGame,
  gameRunning,
  saveTemp,
  pruneBackups,
  toggleTexture,
  joinPath,
  listFiles,
  listTextures,
  readFile,
  resolveMod,
  writeTexture,
  type FileEntry,
  convertImage,
  fileUrl,
  type GameTexture,
  type ModInfo,
  type TextureEntry,
} from "./lib/api";
import { EXPORT_FORMATS, flattenLoaded, IMAGE_EXT, isImageName, loadImage } from "./lib/formats";
import { bytesToImage, EditorDocument, type Adjustments, type Rect, type Tool, type ToolSettings } from "./lib/editor";
import { faceRect } from "./lib/faces";
import { FacesPanel } from "./components/FacesPanel";
import { AiDialog, type AiTool } from "./components/AiDialog";
import { EffectsDialog } from "./components/EffectsDialog";
import { WhatsNewDialog } from "./components/WhatsNew";
import { findUpdate, UpdateDialog } from "./components/Updater";
import type { Update } from "@tauri-apps/plugin-updater";
import { EFFECTS, GROUPS as FX_GROUPS } from "./lib/effects";
import { FILTERS, type FilterDef } from "./lib/kernels";
import { FilterDialog } from "./components/FilterDialog";
import { PbrDialog } from "./components/PbrDialog";
import { NodeEditor } from "./components/NodeEditor";
import { API_ROUTES, DEFAULT_API_PORT, listenApi, startApi, stopApi, type ApiRequest, type ApiResponse } from "./lib/localApi";
import { OptimizeDialog } from "./components/OptimizeDialog";
import { setSmartPng } from "./lib/png";
import { comboFromEvent, flattenMenus, resolveShortcut, withShortcuts } from "./lib/shortcuts";
import { clearPbr } from "./lib/pbr";
import { setWorkersEnabled } from "./lib/compute";
import { setGpuEnabled } from "./lib/gpu";
import { applyFilter } from "./lib/macros";
import {
  activeTheme,
  applyTheme,
  BUILTIN_THEMES,
  onSystemThemeChange,
  parseTheme,
  setUserThemes,
  themeToJson,
  type Theme,
  loadSettings,
  pushRecentProject,
  recentProjects,
  removeRecentProject,
  saveSettings,
  THEMES,
  type Settings,
} from "./lib/settings";

const MOD_KEY = "ttsu.modPath";
const VIEW_KEY = "ttsu.view";
const Viewer3D = lazy(() => import("./components/Viewer3D"));

type ViewMode = "2d" | "3d" | "split";
interface ViewPrefs {
  mode: ViewMode;
  guides: Guides;
}
const DEFAULT_VIEW: ViewPrefs = { mode: "2d", guides: { center: false, thirds: false, margin: false, uv: true, seams: true } };
function loadView(): ViewPrefs {
  try {
    const v = JSON.parse(localStorage.getItem(VIEW_KEY) ?? "{}");
    return { mode: v.mode ?? DEFAULT_VIEW.mode, guides: { ...DEFAULT_VIEW.guides, ...(v.guides ?? {}) } };
  } catch {
    return DEFAULT_VIEW;
  }
}

const DEFAULT_TOOL_SETTINGS: ToolSettings = {
  color: "#e63946",
  color2: "#ffffff",
  size: 24,
  opacity: 1,
  hardness: 0.8,
  flow: 0.5,
  strength: 0.5,
  tolerance: 32,
  contiguous: true,
  sampleAll: false,
  text: "",
  font: "Arial",
  fontSize: 64,
  bold: true,
  fillShape: true,
  gradientType: "linear",
  gradientToTransparent: false,
  feather: 0,
  selectionMode: "replace",
  stampScale: 100,
};


type DialogName = null | "bug" | "about" | "nodes" | "pbr" | "optimize" | "new" | "saveAs" | "resize" | "settings" | "backups" | "recovery" | "themes" | "check" | "packExport" | "packImport" | "packInstalled" | "batch" | "generator" | "ai" | "effects" | "whatsnew" | "update" | "plugins" | "macros" | "autoReplace";

const PANEL_IDS = ["textures", "library", "tool", "layers", "faces", "colors", "history"];

const SESSION_KEY = "ttsu.session";
const baseName = (p: string) => p.split(/[\\/]/).pop()!.replace(/\.[^.]+$/, "");
const ext = (p: string) => (p.split(".").pop() ?? "").toLowerCase();

export default function App() {
  // ---------- préférences ----------
  const [settings, setSettingsState] = useState<Settings>(loadSettings);
  const setSettings = useCallback((s: Settings) => {
    setSettingsState(s);
    saveSettings(s);
  }, []);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const [themesVersion, setThemesVersion] = useState(0);
  // Langue de l'interface (intégrées + fichiers perso du dossier « languages »).
  const [userLanguages, setUserLanguages] = useState<Language[]>([]);
  const [languagesDir, setLanguagesDir] = useState<string | null>(null);
  const languages = useMemo(() => mergeLanguages(userLanguages), [userLanguages]);
  const languageCode = !settings.language || settings.language === "auto" ? systemLanguage(languages) : settings.language;
  useLayoutEffect(() => {
    setLanguage(languages.find((l) => l.code === languageCode) ?? languages[0]);
  }, [languages, languageCode]);
  const [themesDir, setThemesDir] = useState<string | null>(null);
  useEffect(() => applyTheme(settings), [settings, themesVersion]);
  useEffect(() => {
    setWorkersEnabled(settings.useWorkers !== false);
    setGpuEnabled(settings.useGpu !== false);
    setSmartPng(settings.smartPng !== false);
  }, [settings.useWorkers, settings.useGpu, settings.smartPng]);
  // En mode "Auto", on suit les changements clair/sombre de Windows.
  useEffect(() => onSystemThemeChange(() => applyTheme(settings)), [settings]);

  useEffect(() => {
    if (isDesktop) getCurrentWebview().setZoom(settings.uiScale / 100).catch(() => {});
  }, [settings.uiScale]);

  // ---------- démarrage ----------
  const [booting, setBooting] = useState(true);
  const [splashLeaving, setSplashLeaving] = useState(false);
  const [entering, setEntering] = useState(false);
  const [tourOn, setTourOn] = useState(false);
  const [bootStatus, setBootStatus] = useState("Démarrage…");

  // ---------- mod ----------
  const [modPath, setModPath] = useState(() => localStorage.getItem(MOD_KEY) ?? "");
  const [mod, setMod] = useState<ModInfo | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [textures, setTextures] = useState<TextureEntry[]>([]);
  const [loadingTextures, setLoadingTextures] = useState(false);

  // ---------- document ----------
  const [doc, setDoc] = useState<EditorDocument | null>(null);
  const [, rerender] = useReducer((x: number) => x + 1, 0);
  const [tool, setTool] = useState<Tool>("brush");
  const [toolSettings, setToolSettings] = useState<ToolSettings>(DEFAULT_TOOL_SETTINGS);
  const [adjust, setAdjust] = useState<Adjustments>(NEUTRAL);
  const [zoom, setZoom] = useState(1);
  const [fitSignal, setFitSignal] = useState(0);
  const [view, setViewState] = useState<ViewPrefs>(loadView);
  const setView = useCallback((v: Partial<ViewPrefs>) => {
    setViewState((old) => {
      const next = { ...old, ...v, guides: { ...old.guides, ...(v.guides ?? {}) } };
      localStorage.setItem(VIEW_KEY, JSON.stringify(next));
      return next;
    });
  }, []);
  // Recadre l'image 2D quand la place disponible change (2D, 3D, côte à côte).
  useEffect(() => setFitSignal((n) => n + 1), [view.mode]);
  const toggleGuide = (k: keyof Guides) => setView({ guides: { ...view.guides, [k]: !view.guides[k] } });
  const [uvLayout, setUvLayout] = useState<{ layout: UvLayout; flipY: boolean } | null>(null);
  const onUvLayout = useCallback((layout: UvLayout | null, flipY: boolean) => setUvLayout(layout ? { layout, flipY } : null), []);
  // Face du modèle choisie pour être modifiée seule.
  const [activeFace, setActiveFace] = useState<string | null>(null);
  const [focusRect, setFocusRect] = useState<{ r: Rect; n: number } | null>(null);
  const faceObj = uvLayout?.layout.faces.find((f) => f.name === activeFace) ?? null;
  const pickFace = useCallback(
    (name: string | null) => {
      setActiveFace(name);
      if (!doc) return;
      const f = name ? uvLayout?.layout.faces.find((x) => x.name === name) : null;
      if (!f || !uvLayout) {
        if (doc.selection) doc.deselect();
        return;
      }
      const r = faceRect(f, doc.width, doc.height, uvLayout.flipY);
      doc.selectRect(r.x, r.y, r.w, r.h, `Face « ${f.name} »`);
    },
    [doc, uvLayout],
  );
  // La face choisie disparaît si sa sélection est retirée, ou si le modèle change.
  useEffect(() => {
    if (!doc || !activeFace) return;
    if (!uvLayout?.layout.faces.some((f) => f.name === activeFace)) setActiveFace(null);
    return doc.subscribe(() => {
      if (!doc.selection) setActiveFace(null);
    });
  }, [doc, activeFace, uvLayout]);
  useEffect(() => {
    setActiveFace(null);
    // En 2D seule, le patron du modèle précédent ne correspond plus à la nouvelle texture.
    if (view.mode === "2d") setUvLayout(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc]);

  const [dialog, setDialog] = useState<DialogName>(null);
  /** Pack .zip glissé dans la fenêtre, ouvert dans l'installateur. */
  const [dropZip, setDropZip] = useState<string | null>(null);
  /** Version utilisée avant la mise à jour (pour « Quoi de neuf »). */
  const [newsSince, setNewsSince] = useState<string | null>(null);
  const [update, setUpdate] = useState<Update | null>(null);

  /** Texture dont on regarde les versions précédentes (sinon : toutes les sauvegardes). */
  const [historyFor, setHistoryFor] = useState<TextureEntry | null>(null);
  const [aiTool, setAiTool] = useState<AiTool>("generate");
  const [fxInitial, setFxInitial] = useState<string | undefined>(undefined);
  const openEffects = (id?: string) => {
    if (!doc) return;
    setFxInitial(id);
    setDialog("effects");
  };
  const openAi = (t: AiTool) => {
    setAiTool(t);
    setDialog("ai");
  };
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [browserTab, setBrowserTab] = useState<BrowserTab>("mod");
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [notifs, setNotifs] = useState<Toast[]>([]);
  const [notifSeen, setNotifSeen] = useState(0);
  const [autosaves, setAutosaves] = useState<FileEntry[]>([]);
  const [autosaveDir, setAutosaveDir] = useState<string | null>(null);
  const [recent, setRecent] = useState<string[]>(recentProjects);
  const importRef = useRef<HTMLInputElement>(null);
  const stampRef = useRef<HTMLInputElement>(null);

  const dock = useDockLayout(PANEL_IDS);

  const notify = useCallback((text: string, kind: Toast["kind"] = "ok") => {
    const id = Date.now() + Math.random();
    const base = (settingsRef.current.toastSeconds ?? 3.5) * 1000;
    const ms = kind === "ok" ? base : Math.max(base * 2, 6000);
    const toast: Toast = { id, text, kind, ms, at: Date.now() };
    setToasts((t) => [...t.slice(-4), toast]);
    setNotifs((n) => [...n.slice(-59), toast]);
    if (kind === "error") logError(text);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), ms);
  }, []);

  /** Cherche une nouvelle version. `manual` : on dit aussi quand tout est à jour ou en cas d'erreur. */
  const checkUpdates = useCallback(
    async (manual = false) => {
      try {
        const u = await findUpdate();
        if (u) {
          setUpdate(u);
          setDialog((d) => (d === null || manual ? "update" : d));
          if (!manual) notify(`Version ${u.version} disponible. Outils › Mise à jour pour l'installer.`);
        } else if (manual) notify(`Tu as la dernière version (${__APP_VERSION__}).`);
      } catch (e) {
        // Pas encore de version publiée (latest.json absent) : pas une vraie erreur.
        if (manual && /valid release JSON|404/i.test(String(e))) notify(`Aucune version publiée en ligne pour l'instant. Tu as la ${__APP_VERSION__}.`, "warn");
        else if (manual) notify(`Vérification impossible : ${e}`, "error");
      }
    },
    [notify],
  );

  /** Lit les thèmes perso (fichiers JSON) depuis le dossier de l'appli. */
  const reloadThemes = useCallback(async () => {
    if (!isDesktop) return;
    try {
      const dir = await appDataDir("themes");
      setThemesDir(dir);
      let files = await listFiles(dir, "json");
      if (!files.length) {
        // Un exemple pour montrer le format aux utilisateurs.
        const example = { ...BUILTIN_THEMES.find((t) => t.id === "hybrid")!, id: "exemple", name: "Exemple (à modifier)" };
        await writeTexture(joinPath(dir, "exemple.json"), new TextEncoder().encode(themeToJson(example)), false);
        files = await listFiles(dir, "json");
      }
      const loaded: Theme[] = [];
      for (const f of files) {
        try {
          const t = parseTheme(new TextDecoder().decode(await readFile(f.path)), f.name);
          loaded.push({ ...t, path: f.path });
        } catch (e) {
          notify(`Thème ignoré (${f.name}.json) : ${e instanceof Error ? e.message : e}`, "error");
        }
      }
      setUserThemes(loaded);
      setThemesVersion((v) => v + 1);
    } catch {
      /* pas bloquant */
    }
  }, [notify]);

  /** Lit les langues perso (fichiers JSON) depuis le dossier de l'appli. */
  const reloadLanguages = useCallback(async () => {
    if (!isDesktop) return;
    try {
      const dir = await appDataDir("languages");
      setLanguagesDir(dir);
      const loaded: Language[] = [];
      for (const f of await listFiles(dir, "json")) {
        try {
          loaded.push(parseLanguage(new TextDecoder().decode(await readFile(f.path)), f.name, f.path));
        } catch (e) {
          notify(`Langue ignorée (${f.name}.json) : ${e instanceof Error ? e.message : e}`, "error");
        }
      }
      setUserLanguages(loaded);
    } catch {
      /* pas bloquant */
    }
  }, [notify]);

  /** Écrit un modèle de traduction dans le dossier des langues et l'affiche dans l'explorateur. */
  const exportLanguageTemplate = useCallback(async () => {
    try {
      const dir = languagesDir ?? (await appDataDir("languages"));
      const base = languages.find((l) => l.code === languageCode);
      const path = joinPath(dir, "modele-traduction.json");
      await writeTexture(path, new TextEncoder().encode(translationTemplate(base)), false);
      notify("Modèle écrit : modele-traduction.json. Renomme-le (ex. it.json), traduis les phrases, puis « Recharger » dans les paramètres.");
      revealItemInDir(path).catch(() => {});
    } catch (e) {
      notify(`Export impossible : ${e instanceof Error ? e.message : e}`, "error");
    }
  }, [languagesDir, languages, languageCode, notify]);

  const setToolSetting = useCallback((patch: Partial<ToolSettings>) => setToolSettings((s) => ({ ...s, ...patch })), []);

  // ---------- mod et textures ----------

  const connectMod = useCallback(async (path: string) => {
    try {
      const info = await resolveMod(path);
      setMod(info);
      setModPath(info.modDir);
      localStorage.setItem(MOD_KEY, info.modDir);
      setSetupOpen(false);
      setSetupError(null);
      return true;
    } catch (e) {
      setSetupError(String(e));
      return false;
    }
  }, []);

  const refreshTextures = useCallback(
    async (quiet = false) => {
      if (!mod) return;
      if (!quiet) setLoadingTextures(true);
      try {
        setTextures(await listTextures(mod.texturesDir));
      } catch (e) {
        if (!quiet) notify(String(e), "error");
      } finally {
        if (!quiet) setLoadingTextures(false);
      }
    },
    [mod, notify],
  );

  // Retour dans l'appli : la liste est relue sans bruit (fichiers ajoutés ou modifiés ailleurs).
  useEffect(() => {
    const onFocus = () => refreshTextures(true);
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refreshTextures]);

  // Le jeu est-il ouvert ? (pastille de la barre d'état)
  const [gameOpen, setGameOpen] = useState<boolean | null>(null);
  const watchGame = settings.watchGame !== false;
  useEffect(() => {
    if (!isDesktop || !watchGame) {
      setGameOpen(null);
      return;
    }
    let live = true;
    const tick = () => gameRunning().then((v) => live && setGameOpen(v)).catch(() => {});
    tick();
    const id = window.setInterval(tick, 5000);
    return () => {
      live = false;
      window.clearInterval(id);
    };
  }, [watchGame]);

  useEffect(() => {
    refreshTextures();
  }, [refreshTextures]);

  const folders = useMemo(() => {
    const set = new Set<string>();
    textures.forEach((t) => {
      const i = t.relPath.lastIndexOf("/");
      if (i > 0) set.add(t.relPath.slice(0, i));
    });
    return [...set].sort();
  }, [textures]);

  // ---------- démarrage : mod, sauvegardes automatiques, splash ----------
  const openPathRef = useRef<((p: string) => void) | null>(null);

  useEffect(() => {
    if (!isDesktop) return;
    const started = Date.now();
    (async () => {
      setBootStatus("Chargement des thèmes…");
      await reloadThemes();
      await reloadLanguages();
      setBootStatus("Chargement des plugins…");
      await reloadPlugins();
      setBootStatus("Recherche du mod TextureReplacer…");
      const ok = await connectMod(modPath || DEFAULT_MOD_PATH);
      setBootStatus("Recherche de travail non enregistré…");
      let found: FileEntry[] = [];
      try {
        const dir = await appDataDir("autosave");
        setAutosaveDir(dir);
        found = await listFiles(dir, "ttsu");
        setAutosaves(found);
      } catch {
        /* pas bloquant */
      }
      // Ménage des vieilles sauvegardes selon les paramètres (silencieux).
      const keep = settings.backupKeep ?? 20;
      const days = settings.backupMaxDays ?? 0;
      if (keep || days) pruneBackups(keep, days).catch(() => {});
      // Nouvelle version depuis le dernier lancement ? (pas au tout premier lancement)
      const prevVersion = settings.seenVersion ?? (localStorage.getItem(SESSION_KEY) ? "0.0.0" : undefined);
      const showNews = !!prevVersion && prevVersion !== __APP_VERSION__;
      if (settings.seenVersion !== __APP_VERSION__) setSettings({ ...settings, seenVersion: __APP_VERSION__ });
      setNewsSince(prevVersion ?? null);
      if (settings.autoUpdate !== false) setTimeout(() => checkUpdates(false), 4000);
      setBootStatus("Prêt");
      const minimum = settings.splash ? 1400 : 0;
      setTimeout(() => {
        setSplashLeaving(true);
        setEntering(true);
        setTimeout(() => setEntering(false), 1800);
        setTimeout(() => {
          setBooting(false);
          if (!ok) setSetupOpen(true);
          else if (found.length) setDialog("recovery");
          else if (showNews) setDialog("whatsnew");
          else if (settings.restoreSession !== false) {
            // Reprend là où on s'était arrêté (fichier toujours présent).
            const last = localStorage.getItem(SESSION_KEY);
            if (last) fileExists(last).then((ex) => ex && openPathRef.current?.(last)).catch(() => {});
          }
        }, settings.splash ? 350 : 0);
      }, Math.max(0, minimum - (Date.now() - started)));
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------- document courant ----------

  // Mémorise la dernière texture / le dernier projet pour le prochain lancement.
  const sessionPath = doc ? (doc.projectPath ?? doc.filePath) : null;
  useEffect(() => {
    if (sessionPath) localStorage.setItem(SESSION_KEY, sessionPath);
  }, [sessionPath]);

  useEffect(() => {
    if (!doc) return;
    return doc.subscribe(() => {
      // Tolérance réglée en glissant avec la baguette : on la garde dans les options.
      if (doc.lastWandTolerance !== null) {
        const tolerance = doc.lastWandTolerance;
        doc.lastWandTolerance = null;
        setToolSettings((ts) => ({ ...ts, tolerance }));
      }
      rerender();
    });
  }, [doc]);

  const autosavePath = useCallback(
    (d: EditorDocument) =>
      autosaveDir ? joinPath(autosaveDir, `${d.name.replace(/[<>:"\\/|?*]/g, "_")}__${d.sessionId}.ttsu`) : null,
    [autosaveDir],
  );

  const dropAutosave = useCallback(
    (d: EditorDocument | null) => {
      const p = d && autosavePath(d);
      if (p) deleteAppFile(p).catch(() => {});
    },
    [autosavePath],
  );

  const confirmDiscard = useCallback(async () => {
    if (!doc?.dirty) return true;
    const ok = await ask(tr(`« ${doc.name} » a des modifications non enregistrées. Les abandonner ?`), {
      title: tr("Modifications non enregistrées"),
      kind: "warning",
      okLabel: tr("Abandonner"),
      cancelLabel: tr("Garder"),
    });
    if (ok) dropAutosave(doc);
    return ok;
  }, [doc, dropAutosave]);

  const replaceDoc = useCallback((d: EditorDocument) => {
    setDoc(d);
    setAdjust(NEUTRAL);
  }, []);

  // Sauvegarde automatique périodique dans %APPDATA%\com.ttsu.studio\autosave.
  const lastAutosave = useRef<{ id: string; count: number }>({ id: "", count: -1 });
  useEffect(() => {
    if (!doc || !settings.autosaveMinutes) return;
    const timer = setInterval(async () => {
      const path = autosavePath(doc);
      if (!path || !doc.dirty) return;
      const last = lastAutosave.current;
      if (last.id === doc.sessionId && last.count === doc.changeCount) return;
      try {
        await writeTexture(path, doc.toProject(), false);
        lastAutosave.current = { id: doc.sessionId, count: doc.changeCount };
      } catch {
        /* on réessaiera au prochain tour */
      }
    }, settings.autosaveMinutes * 60_000);
    return () => clearInterval(timer);
  }, [doc, settings.autosaveMinutes, autosavePath]);

  // Demande confirmation avant de fermer la fenêtre avec du travail non enregistré.
  const docRef = useRef(doc);
  docRef.current = doc;

  // ---------- macros ----------
  const [macros, setMacrosState] = useState<Macro[]>(loadMacros);
  const setMacros = useCallback((m: Macro[]) => {
    setMacrosState(m);
    saveMacros(m);
  }, []);
  const [recording, setRecording] = useState<MacroStep[] | null>(null);
  const [pendingMacro, setPendingMacro] = useState<MacroStep[] | null>(null);
  const startRecording = useCallback(() => {
    setRecording([]);
    EditorDocument.recorder = (step) => setRecording((r) => (r ? [...r, step] : r));
    notify("Enregistrement de la macro : fais tes réglages, puis Outils › Arrêter l'enregistrement.");
  }, [notify]);
  const stopRecording = useCallback(() => {
    EditorDocument.recorder = null;
    setPendingMacro(recording ?? []);
    setRecording(null);
    setDialog("macros");
  }, [recording]);
  useEffect(() => () => void (EditorDocument.recorder = null), []);

  // ---------- plugins ----------
  const pluginApi = useRef<PluginHostApi | null>(null);
  /** Document visé par les plugins pendant une macro en lot (sinon : la texture ouverte). */
  const pluginDoc = useRef<EditorDocument | null>(null);
  const targetDoc = () => pluginDoc.current ?? docRef.current;
  pluginApi.current = {
    info: () => {
      const d = targetDoc();
      return d
        ? { name: d.name, width: d.width, height: d.height, textureName: d.filePath ? baseName(d.filePath) : null, layer: d.active?.name ?? null, hasSelection: !!d.selection }
        : null;
    },
    pixels: () => targetDoc()?.pluginPixels() ?? null,
    composite: () => targetDoc()?.pluginComposite() ?? null,
    selection: () => targetDoc()?.pluginSelection() ?? null,
    setPixels: (img, label) => {
      const d = targetDoc();
      if (!d) throw new Error("Aucune texture ouverte.");
      return d.pluginSetPixels(img, label);
    },
    addLayer: (img, name) => {
      const d = targetDoc();
      if (!d) throw new Error("Aucune texture ouverte.");
      d.pluginAddLayer(img, name);
    },
    notify: (text, kind) => notify(text, kind),
  };
  const pluginHost = useMemo(() => new PluginHost(() => pluginApi.current!), []);
  const [pluginActions, setPluginActions] = useState<PluginAction[]>([]);
  useEffect(() => pluginHost.subscribe(() => setPluginActions(pluginHost.actions)), [pluginHost]);
  useEffect(() => () => pluginHost.stopAll(), [pluginHost]);
  const [pluginFilter, setPluginFilter] = useState<{ action: PluginAction; source: ImageData } | null>(null);
  // Phase 15 : les cartes PBR suivent le document ouvert.
  useEffect(() => clearPbr(), [doc]);
  const [heavyFilter, setHeavyFilter] = useState<{ filter: FilterDef; source: ImageData } | null>(null);
  const openFilter = useCallback(
    (f: FilterDef) => {
      const src = docRef.current?.pluginPixels();
      if (!src) return notify("Ouvre une texture et choisis un calque d'image.", "warn");
      setHeavyFilter({ filter: f, source: src });
    },
    [notify],
  );

  /** Relit les plugins (et installe l'exemple et les types de l'API au premier lancement). */
  const reloadPlugins = useCallback(async () => {
    if (!isDesktop) return;
    try {
      const dir = await appDataDir("plugins");
      pluginHost.dir = dir;
      const enc = new TextEncoder();
      await writeTexture(joinPath(dir, "ttsu.d.ts"), enc.encode(PLUGIN_TYPES), false);
      if (!localStorage.getItem("ttsu.pluginsInit")) {
        const ex = joinPath(dir, EXAMPLE_PLUGIN.manifest.id);
        await writeTexture(joinPath(ex, "plugin.json"), enc.encode(JSON.stringify(EXAMPLE_PLUGIN.manifest, null, 2)), false);
        await writeTexture(joinPath(ex, "main.js"), enc.encode(EXAMPLE_PLUGIN.code), false);
        localStorage.setItem("ttsu.pluginsInit", "1");
      }
      await pluginHost.reload();
      const broken = pluginHost.plugins.filter((p) => p.status === "error");
      if (broken.length) notify(`Plugin en erreur : ${broken.map((p) => p.manifest.name).join(", ")} (Plugins › Gestionnaire de plugins).`, "warn");
    } catch (e) {
      notify(`Plugins indisponibles : ${e instanceof Error ? e.message : e}`, "error");
    }
  }, [pluginHost, notify]);

  const createPlugin = useCallback(
    async (name: string) => {
      const id = name.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "mon-plugin";
      if (pluginHost.plugins.some((p) => p.manifest.id === id)) return notify(`Un plugin « ${id} » existe déjà.`, "error");
      try {
        const dir = joinPath(pluginHost.dir ?? (await appDataDir("plugins")), id);
        const p = NEW_PLUGIN(id, name);
        const enc = new TextEncoder();
        await writeTexture(joinPath(dir, "plugin.json"), enc.encode(JSON.stringify(p.manifest, null, 2)), false);
        await writeTexture(joinPath(dir, "main.js"), enc.encode(p.code), false);
        await pluginHost.reload();
        notify(`Plugin « ${name} » créé. Modifie main.js puis clique « Recharger ».`);
        revealItemInDir(joinPath(dir, "main.js")).catch(() => {});
      } catch (e) {
        notify(`Création impossible : ${e instanceof Error ? e.message : e}`, "error");
      }
    },
    [pluginHost, notify],
  );

  const runPluginAction = useCallback(
    async (a: PluginAction) => {
      if (a.kind === "filter") {
        const src = docRef.current?.pluginPixels();
        if (!src) return notify("Ouvre une texture et choisis un calque pour utiliser ce filtre.", "warn");
        setPluginFilter({ action: a, source: src });
        return;
      }
      try {
        await pluginHost.runCommand(a);
        EditorDocument.recorder?.({ type: "plugin", key: a.key, kind: "command", label: a.label });
      } catch (e) {
        notify(`${a.pluginName} : ${e instanceof Error ? e.message : e}`, "error");
      }
    },
    [pluginHost, notify],
  );

  const macroCtx: MacroContext = useMemo(
    () => ({
      pluginFilter: async (key, image, params) => {
        const a = pluginHost.actions.find((x) => x.key === key);
        if (!a) throw new Error(t("Plugin introuvable ou désactivé : {0}", key));
        return pluginHost.runFilter(a, image, params);
      },
      pluginCommand: async (key, d) => {
        const a = pluginHost.actions.find((x) => x.key === key);
        if (!a) throw new Error(t("Plugin introuvable ou désactivé : {0}", key));
        pluginDoc.current = d;
        try {
          await pluginHost.runCommand(a);
        } finally {
          pluginDoc.current = null;
        }
      },
    }),
    [pluginHost],
  );
  const autoReplace = useAutoReplace({
    settings,
    texturesDir: mod?.texturesDir ?? null,
    textures,
    gameRoot: assetsRootFor(mod?.gameDir),
    macros,
    macroCtx,
    onWritten: () => {
      refreshTextures(true);
      if (settings.autoReloadGame) reloadInGame(true);
    },
    notify,
  });
  const runMacroHere = useCallback(
    async (m: Macro) => {
      const d = docRef.current;
      if (!d) return notify("Ouvre une texture d'abord.", "warn");
      try {
        await runMacro(d, m, macroCtx);
        notify(`Macro « ${m.name} » appliquée (${m.steps.length} action(s)). Ctrl+Z pour annuler.`);
      } catch (e) {
        notify(`Macro interrompue : ${e instanceof Error ? e.message : e}`, "error");
      }
    },
    [macroCtx, notify],
  );
  useEffect(() => {
    if (!isDesktop) return;
    const unlisten = getCurrentWindow().onCloseRequested(async (event) => {
      const d = docRef.current;
      if (!d?.dirty || settingsRef.current.confirmQuit === false) return;
      const quit = await ask(
        tr(`« ${d.name} » a des modifications non enregistrées. Quitter quand même ? (une sauvegarde automatique pourra être récupérée au prochain lancement)`),
        { title: tr("Quitter TCG Texture Studio"), kind: "warning", okLabel: tr("Quitter"), cancelLabel: tr("Rester") },
      );
      if (!quit) event.preventDefault();
    });
    return () => {
      unlisten.then((f) => f());
    };
  }, []);

  // ---------- ouvrir ----------

  const openTexture = useCallback(
    async (t: TextureEntry) => {
      if (doc?.filePath === t.path && !doc.projectPath) return;
      if (!(await confirmDiscard())) return;
      try {
        const d = EditorDocument.fromImage(await bytesToImage(await readFile(t.path)), t.name);
        d.filePath = t.path;
        replaceDoc(d);
      } catch (e) {
        notify(`Impossible d'ouvrir ${t.relPath} : ${e}`, "error");
      }
    },
    [doc, confirmDiscard, replaceDoc, notify],
  );

  const openPath = useCallback(
    async (path: string) => {
      if (!(await confirmDiscard())) return;
      try {
        const bytes = await readFile(path);
        if (ext(path) === "ttsu") {
          const d = await EditorDocument.fromProject(bytes, path);
          replaceDoc(d);
          pushRecentProject(path);
          setRecent(recentProjects());
        } else {
          const img = await loadImage(bytes, path);
          const d = EditorDocument.fromLayers(img.width, img.height, baseName(path), img.layers);
          if (img.layers.length > 1) notify(`${img.layers.length} calques importés depuis ${baseName(path)}.`);
          if (mod && path.toLowerCase().startsWith(mod.texturesDir.toLowerCase())) d.filePath = path;
          replaceDoc(d);
        }
      } catch (e) {
        notify(`Impossible d'ouvrir ${path} : ${e instanceof Error ? e.message : e}`, "error");
        if (ext(path) === "ttsu" && !(await fileExists(path).catch(() => true))) {
          removeRecentProject(path);
          setRecent(recentProjects());
        }
      }
    },
    [confirmDiscard, replaceDoc, mod, notify],
  );
  openPathRef.current = openPath;

  const openFileDialog = useCallback(async () => {
    const picked = await openDialog({
      title: tr("Ouvrir un projet ou une image"),
      multiple: false,
      filters: [
        { name: tr("Projets et images"), extensions: ["ttsu", ...IMAGE_EXT] },
        { name: "Projet TTSU", extensions: ["ttsu"] },
        { name: "Images", extensions: IMAGE_EXT },
      ],
    });
    if (typeof picked === "string") openPath(picked);
  }, [openPath]);

  // Nouveau projet à partir d'une texture d'origine du jeu (export AssetRipper).
  const createFromGame = useCallback(
    async (t: GameTexture) => {
      const existing = textures.find((x) => x.name.toLowerCase() === t.name.toLowerCase());
      if (existing) {
        const fresh = await ask(
          tr(`Le mod contient déjà « ${existing.relPath} ». Repartir de la texture d'origine du jeu ? (Annuler ouvre la version du mod)`),
          { title: tr("Texture déjà dans le mod"), kind: "info", okLabel: tr("Repartir de l'original"), cancelLabel: tr("Ouvrir la version du mod") },
        );
        if (!fresh) {
          openTexture(existing);
          return;
        }
      }
      if (!(await confirmDiscard())) return;
      try {
        const img = await bytesToImage(await readFile(t.path));
        const d = EditorDocument.fromImage(img, t.name, "Original du jeu");
        d.addLayer("Modifications");
        d.filePath = existing ? existing.path : mod ? joinPath(mod.texturesDir, t.name + ".png") : null;
        d.dirty = true;
        replaceDoc(d);
        notify(
          `Nouveau projet « ${t.name} » (${img.width}×${img.height}). ${
            t.hasModel ? "Le modèle 3D du jeu est chargé dans la vue 3D. " : ""
          }Ctrl+S l'enregistre dans le mod sous ce nom.`,
        );
      } catch (e) {
        notify(`Impossible de lire ${t.path} : ${e instanceof Error ? e.message : e}`, "error");
      }
    },
    [textures, openTexture, confirmDiscard, replaceDoc, mod, notify],
  );

  // ---------- générateurs (phase 5) ----------
  const [modelRequest, setModelRequest] = useState<{ id: string; n: number } | null>(null);
  const createGenerated = useCallback(
    async (r: GeneratedResult) => {
      const { width: w, height: h } = r.options;
      const layers = r.layers.map((l) => ({
        name: l.name,
        opacity: l.opacity,
        visible: l.visible,
        blend: l.blend,
        source: l.canvas.getContext("2d")!.getImageData(0, 0, w, h),
      }));
      const old = doc;
      // Sur le patron : l'image d'avant reste dans le calque « Original (référence) ».
      if (!(r.replaceOpen && old) && !(await confirmDiscard())) return;
      const d = EditorDocument.fromLayers(w, h, r.name, layers);
      if (r.replaceOpen && old) {
        d.filePath = old.filePath;
        d.projectPath = old.projectPath;
      }
      d.dirty = true;
      replaceDoc(d);
      setDialog(null);
      if (r.model) {
        setModelRequest((m) => ({ id: r.model!, n: (m?.n ?? 0) + 1 }));
        if (view.mode === "2d") setView({ mode: "split" });
      }
      notify(
        r.replaceOpen
          ? "Texture générée sur le patron du modèle. Ctrl+S l'enregistre à la place de l'ancienne."
          : `« ${r.name} » créé avec ${layers.length} calques modifiables. Enregistre-le sous le nom d'une texture du jeu pour l'utiliser.`,
      );
    },
    [doc, confirmDiscard, replaceDoc, notify, view.mode, setView],
  );

  const createTexture = useCallback(
    async (o: { name: string; width: number; height: number; background: string | null }) => {
      if (!(await confirmDiscard())) return;
      replaceDoc(EditorDocument.blank(o.width, o.height, o.name, o.background));
      setDialog(null);
    },
    [confirmDiscard, replaceDoc],
  );

  const importFiles = useCallback(
    async (files: FileList | File[]) => {
      const list = [...files].filter((f) => f.type.startsWith("image/") || isImageName(f.name) || f.name.toLowerCase().endsWith(".ttsu"));
      let target = doc;
      for (const file of list) {
        try {
          if (file.name.toLowerCase().endsWith(".ttsu")) {
            if (!(await confirmDiscard())) return;
            target = await EditorDocument.fromProject(new Uint8Array(await file.arrayBuffer()), null);
            replaceDoc(target);
            continue;
          }
          const img = await loadImage(new Uint8Array(await file.arrayBuffer()), file.name);
          const name = file.name.replace(/\.[^.]+$/, "");
          if (!target) {
            target = EditorDocument.fromLayers(img.width, img.height, name, img.layers);
            replaceDoc(target);
          } else {
            target.importImage(await flattenLoaded(img), name);
          }
        } catch (e) {
          notify(`Fichier illisible : ${file.name}${e instanceof Error || typeof e === "string" ? ` (${e})` : ""}`, "error");
        }
      }
    },
    [doc, confirmDiscard, replaceDoc, notify],
  );

  // ---------- enregistrer ----------

  const writeProject = useCallback(
    async (d: EditorDocument, path: string) => {
      await writeTexture(path, d.toProject(), settings.backups);
      pushRecentProject(path);
      setRecent(recentProjects());
    },
    [settings.backups],
  );

  // ---------- vérification du mod en arrière-plan (pastilles du panneau Textures) ----------
  const [modIssues, setModIssues] = useState<Map<string, ModIssue[]>>(new Map());
  useEffect(() => {
    if (!mod || !textures.length) {
      setModIssues(new Map());
      return;
    }
    let live = true;
    const t = setTimeout(async () => {
      const root = assetsRootFor(mod.gameDir);
      const report = await checkMod(mod.texturesDir, root).catch(() => checkMod(mod.texturesDir, null)).catch(() => null);
      if (!live || !report) return;
      const m = new Map<string, ModIssue[]>();
      for (const i of report.issues) {
        const k = i.path.toLowerCase();
        m.set(k, [...(m.get(k) ?? []), i]);
      }
      setModIssues(m);
    }, 1200);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [mod, textures]);

  // ---------- comparaison avec l'original du jeu ----------
  const [compareOn, setCompareOn] = useState(false);
  const [comparePos, setComparePos] = useState(0.5);
  const [originalPath, setOriginalPath] = useState<string | null>(null);
  const docKey = doc ? (doc.filePath ? baseName(doc.filePath) : doc.name) : "";
  useEffect(() => {
    setOriginalPath(null);
    setCompareOn(false);
    const root = assetsRootFor(mod?.gameDir);
    if (!docKey || !root) return;
    let live = true;
    checkTextureName(root, docKey)
      .then((c) => live && setOriginalPath(c.original))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [docKey, mod]);
  const originalUrl = originalPath ? fileUrl(originalPath) : null;
  // Coup d'œil : maintenir « ² » (ou « < ») affiche l'original en entier.
  const [peek, setPeek] = useState(false);
  useEffect(() => {
    const isPeekKey = (e: KeyboardEvent) => e.code === "Backquote" || e.code === "IntlBackslash";
    const down = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (!isPeekKey(e) || e.ctrlKey || e.altKey || t.tagName === "INPUT" || t.tagName === "TEXTAREA") return;
      e.preventDefault();
      setPeek(true);
    };
    const up = (e: KeyboardEvent) => isPeekKey(e) && setPeek(false);
    const blur = () => setPeek(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, []);
  const toggleCompare = useCallback(() => {
    if (!originalPath) {
      notify("Pas d'original du jeu pour cette texture (le nom doit être celui d'une texture du jeu).", "warn");
      return;
    }
    setCompareOn((v) => !v);
    setComparePos(0.5);
  }, [originalPath, notify]);

  /** Après l'enregistrement : prévient si le jeu ne connaît pas ce nom ou si la taille diffère. */
  const warnIfMismatch = useCallback(
    async (path: string, w: number, h: number) => {
      const root = assetsRootFor(mod?.gameDir);
      if (!root) return;
      const name = baseName(path).replace(/\.png$/i, "");
      try {
        const c = await checkTextureName(root, name);
        if (!c.known) {
          notify(
            `Attention : aucune texture du jeu ne s'appelle « ${name} », le mod l'ignorera.${
              c.suggestions.length ? ` Vouliez-vous dire « ${c.suggestions[0]} » ?` : ""
            } (Outils › Vérifier le mod)`,
            "warn",
          );
        } else if (c.originalSize && (c.originalSize[0] !== w || c.originalSize[1] !== h)) {
          const [ow, oh] = c.originalSize;
          const deformed = Math.abs(w / h - ow / oh) > 0.01;
          notify(
            `Taille ${w}×${h} alors que l'original fait ${ow}×${oh}.${
              deformed ? " Les proportions diffèrent : elle sera déformée en jeu." : ""
            }`,
            "warn",
          );
        }
      } catch {
        /* pas d'export du jeu : rien à comparer */
      }
    },
    [mod, notify],
  );

  // ---------- texture modifiée par un autre logiciel ----------
  const diskStamp = useRef<{ path: string; modified: number } | null>(null);
  const ownWrite = useRef<string | null>(null);

  /** Relit la texture ouverte depuis le disque (version modifiée ailleurs). */
  const reloadFromDisk = useCallback(
    async (auto = false) => {
      const path = doc?.filePath;
      if (!doc || !path) return;
      if (!auto && !(await confirmDiscard())) return;
      try {
        const d = EditorDocument.fromImage(await bytesToImage(await readFile(path)), doc.name);
        d.filePath = path;
        replaceDoc(d);
        notify(auto ? `${doc.name} a changé sur le disque : nouvelle version chargée.` : "Texture rechargée depuis le disque.");
      } catch (e) {
        notify(`Relecture impossible : ${e}`, "error");
      }
    },
    [doc, confirmDiscard, replaceDoc, notify],
  );

  useEffect(() => {
    const path = doc?.filePath;
    if (!doc || !path) {
      diskStamp.current = null;
      return;
    }
    const t = textures.find((x) => x.path === path);
    if (!t) return;
    const base = diskStamp.current;
    if (!base || base.path !== path || ownWrite.current === path) {
      diskStamp.current = { path, modified: t.modified };
      ownWrite.current = null;
      return;
    }
    if (t.modified === base.modified) return;
    diskStamp.current = { path, modified: t.modified };
    if (doc.dirty || doc.projectPath || doc.nodes.length > 1)
      notify(`${t.name} a changé sur le disque (autre logiciel ou restauration). Fichier › Recharger depuis le disque pour prendre cette version.`, "warn");
    else reloadFromDisk(true);
  }, [textures, doc, notify, reloadFromDisk]);

  /** Met une texture du mod en pause (`.png.off`, ignorée par le jeu) ou la réactive. */
  const toggleModTexture = useCallback(
    async (t: TextureEntry) => {
      if (!mod) return;
      try {
        const next = await toggleTexture(mod.texturesDir, t.path, t.disabled);
        if (doc?.filePath === t.path) doc.filePath = next;
        notify(t.disabled ? `${t.name} réactivée. F5 dans le jeu pour la revoir.` : `${t.name} désactivée : le jeu utilisera la texture d'origine après F5.`);
        refreshTextures();
      } catch (e) {
        notify(`Impossible : ${e}`, "error");
      }
    },
    [mod, doc, notify, refreshTextures],
  );

  /** Envoie la touche de rechargement au jeu (TextureReplacer relit les textures). */
  const reloadInGame = useCallback(
    async (afterSave = false) => {
      const key = settings.gameReloadKey || "F5";
      try {
        await reloadGame(key);
        notify(afterSave ? `Enregistré et rechargé dans le jeu (${key} envoyé).` : `Textures rechargées dans le jeu (${key} envoyé).`);
      } catch (e) {
        notify(afterSave ? `Enregistré. Rechargement automatique impossible : ${e}` : String(e), afterSave ? "warn" : "error");
      }
    },
    [settings.gameReloadKey, notify],
  );

  /** Écrit la texture dans le mod (et met à jour le projet s'il existe). */
  const writeTo = useCallback(
    async (path: string) => {
      if (!doc) return;
      try {
        ownWrite.current = path;
        const first = !doc.filePath;
        const backup = await writeTexture(path, await doc.toPng(), settings.backups);
        // 1.0 : petite fête au premier enregistrement (et à chaque fois en animations maximales).
        const btn = document.querySelector(".quick button.primary")?.getBoundingClientRect();
        if (first || motionAtLeast("max")) celebrate(btn ? btn.left + btn.width / 2 : undefined, btn ? btn.bottom : undefined, first ? 1 : 0.45);
        document.querySelector(".quick button.primary")?.classList.add("saved-flash");
        setTimeout(() => document.querySelector(".quick button.primary")?.classList.remove("saved-flash"), 900);
        if (doc.projectPath) await writeProject(doc, doc.projectPath);
        doc.markSaved(path);
        dropAutosave(doc);
        if (settings.autoReloadGame) reloadInGame(true);
        else notify(
          backup
            ? "Enregistré (ancienne version sauvegardée). Appuie sur F5 dans le jeu pour voir le résultat."
            : "Enregistré dans le mod. Appuie sur F5 dans le jeu pour voir le résultat.",
        );
        refreshTextures();
        warnIfMismatch(path, doc.width, doc.height);
      } catch (e) {
        notify(`Échec de l'enregistrement : ${e}`, "error");
      }
    },
    [doc, settings.backups, settings.autoReloadGame, reloadInGame, writeProject, dropAutosave, notify, refreshTextures, warnIfMismatch],
  );

  const save = useCallback(() => {
    if (!doc) return;
    if (!mod) {
      setSetupOpen(true);
      return;
    }
    if (doc.filePath && doc.filePath.toLowerCase().startsWith(mod.texturesDir.toLowerCase())) writeTo(doc.filePath);
    else setDialog("saveAs");
  }, [doc, mod, writeTo]);

  // ---------- phase 15 : API REST locale ----------

  const apiHandler = useRef<(r: ApiRequest) => Promise<ApiResponse>>(async () => ({ status: 503, body: { ok: false } }));
  apiHandler.current = async (r) => {
    const route = `${r.method} ${r.path}`;
    const d = docRef.current;
    const notFound = (what: string): ApiResponse => ({ status: 404, body: { ok: false, error: what } });
    if (route === "GET /api") return { body: { app: "TCG Texture Studio", version: __APP_VERSION__, routes: API_ROUTES.map(([m, p, desc]) => ({ method: m, path: p, description: desc })) } };
    if (route === "GET /api/status")
      return {
        body: {
          ok: true,
          app: "TCG Texture Studio",
          version: __APP_VERSION__,
          mod: mod ? { texturesDir: mod.texturesDir, textures: textures.length } : null,
          document: d ? { name: d.name, width: d.width, height: d.height, file: d.filePath, modified: d.dirty } : null,
        },
      };
    if (route === "GET /api/textures") return { body: textures.map((x) => ({ name: x.name, path: x.path, relPath: x.relPath, size: x.size, disabled: x.disabled })) };
    if (route === "GET /api/document.png") {
      if (!d) return notFound("Aucun document ouvert.");
      return { contentType: "image/png", body: await d.toPng() };
    }
    if (route === "POST /api/open") {
      const name = (r.query.get("name") ?? "").toLowerCase();
      const tex = textures.find((x) => x.name.toLowerCase() === name || x.relPath.toLowerCase() === name);
      if (!tex) return notFound(`Texture introuvable dans le mod : ${name}`);
      await openTexture(tex);
      return { body: { ok: true, opened: tex.name } };
    }
    if (r.method === "PUT" && r.path.startsWith("/api/textures/")) {
      if (!mod) return notFound("Mod introuvable.");
      const name = decodeURIComponent(r.path.slice("/api/textures/".length)).replace(/\.(png|jpe?g|psd|tga|dds|webp|bmp)$/i, "");
      if (!name || /[\\/:*?"<>|]/.test(name)) return { status: 400, body: { ok: false, error: "Nom invalide." } };
      if (!r.body.length) return { status: 400, body: { ok: false, error: "Corps vide : envoie l'image." } };
      const extOf = /jpe?g/.test(r.contentType) ? "jpg" : /psd|photoshop/.test(r.contentType) ? "psd" : /tga/.test(r.contentType) ? "tga" : /webp/.test(r.contentType) ? "webp" : "png";
      const img = await loadImage(r.body, `${name}.${extOf}`);
      const out = EditorDocument.fromLayers(img.width, img.height, name, img.layers);
      const existing = textures.find((x) => x.name.toLowerCase() === name.toLowerCase() && !x.disabled);
      const dest = existing?.path ?? joinPath(mod.texturesDir, `${name}.png`);
      await writeTexture(dest, await out.toPng(), settings.backups);
      refreshTextures(true);
      notify(t("API : {0} écrite dans le mod.", name));
      return { body: { ok: true, path: dest, width: img.width, height: img.height } };
    }
    if (route === "POST /api/save") {
      if (!d) return notFound("Aucun document ouvert.");
      if (!mod || !d.filePath) return { status: 409, body: { ok: false, error: "Le document n'a pas encore de fichier dans le mod." } };
      save();
      return { body: { ok: true, path: d.filePath } };
    }
    if (route === "POST /api/macro") {
      const name = r.query.get("name") ?? "";
      const m = macros.find((x) => x.name.toLowerCase() === name.toLowerCase());
      if (!m) return notFound(`Macro introuvable : ${name}`);
      if (!d) return notFound("Aucun document ouvert.");
      await runMacroHere(m);
      return { body: { ok: true, macro: m.name, steps: m.steps.length } };
    }
    if (route === "POST /api/reload-game") {
      await reloadInGame();
      return { body: { ok: true } };
    }
    return { status: 404, body: { ok: false, error: `Route inconnue : ${route}. GET /api liste les routes.` } };
  };

  useEffect(() => {
    if (!isDesktop) return;
    const off = listenApi((r) => apiHandler.current(r));
    return () => {
      off.then((f) => f());
    };
  }, []);

  useEffect(() => {
    if (!isDesktop) return;
    if (!settings.apiEnabled || !settings.apiToken) {
      stopApi().catch(() => {});
      return;
    }
    startApi(settings.apiPort ?? DEFAULT_API_PORT, settings.apiToken).catch((e) => notify(t("API locale : {0}", String(e)), "error"));
    return () => {
      stopApi().catch(() => {});
    };
  }, [settings.apiEnabled, settings.apiPort, settings.apiToken, notify]);

  const saveProject = useCallback(
    async (asNew: boolean) => {
      if (!doc) return;
      let path = doc.projectPath;
      if (!path || asNew) {
        const picked = await saveDialog({
          title: tr("Enregistrer le projet"),
          defaultPath: `${doc.name}.ttsu`,
          filters: [{ name: tr("Projet TTSU"), extensions: ["ttsu"] }],
        });
        if (!picked) return;
        path = picked.toLowerCase().endsWith(".ttsu") ? picked : `${picked}.ttsu`;
      }
      try {
        await writeProject(doc, path);
        doc.markProjectSaved(path);
        dropAutosave(doc);
        notify("Projet enregistré.");
      } catch (e) {
        notify(`Échec de l'enregistrement du projet : ${e}`, "error");
      }
    },
    [doc, writeProject, dropAutosave, notify],
  );

  const exportCopy = useCallback(async () => {
    if (!doc) return;
    const picked = await saveDialog({
      title: tr("Exporter une copie"),
      defaultPath: `${doc.name}.png`,
      filters: EXPORT_FORMATS.map((f) => ({ name: f.name, extensions: f.ext === "jpg" ? ["jpg", "jpeg"] : f.ext === "tif" ? ["tif", "tiff"] : [f.ext] })),
    });
    if (!picked) return;
    let format = ext(picked);
    if (!EXPORT_FORMATS.some((f) => f.ext === format || (format === "jpeg" && f.ext === "jpg") || (format === "tiff" && f.ext === "tif"))) format = "png";
    const path = ext(picked) === format ? picked : `${picked}.${format}`;
    try {
      const png = await doc.toPng();
      await writeTexture(path, format === "png" ? png : await convertImage(png, format), settings.backups);
      notify(`Copie exportée (${format.toUpperCase()}).`);
    } catch (e) {
      notify(`Échec de l'export : ${e}`, "error");
    }
  }, [doc, settings.backups, notify]);

  // ---------- récupération ----------

  const recover = useCallback(
    async (f: FileEntry) => {
      if (!(await confirmDiscard())) return;
      try {
        const d = await EditorDocument.fromProject(await readFile(f.path), null);
        d.dirty = true;
        replaceDoc(d);
        await deleteAppFile(f.path);
        const rest = autosaves.filter((a) => a.path !== f.path);
        setAutosaves(rest);
        if (!rest.length) setDialog(null);
        notify("Document récupéré. Pense à l'enregistrer.");
      } catch (e) {
        notify(`Récupération impossible : ${e instanceof Error ? e.message : e}`, "error");
      }
    },
    [autosaves, confirmDiscard, replaceDoc, notify],
  );

  const openRecovery = useCallback(async () => {
    if (autosaveDir) setAutosaves(await listFiles(autosaveDir, "ttsu").catch(() => []));
    setDialog("recovery");
  }, [autosaveDir]);

  // ---------- glisser-déposer et presse-papiers ----------

  useEffect(() => {
    const over = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes("Files")) e.preventDefault();
    };
    const drop = (e: DragEvent) => {
      if (!e.dataTransfer?.files.length) return;
      e.preventDefault();
      const files = [...e.dataTransfer.files];
      const zip = files.find((f) => /\.(zip|7z)$/i.test(f.name));
      if (!zip && files.some((f) => /\.rar$/i.test(f.name))) {
        notify("Les .rar ne sont pas gérés : ouvre-le avec 7-Zip ou WinRAR et refais un .zip ou un .7z.", "warn");
        return;
      }
      if (zip) {
        if (!mod) {
          notify("Choisis d'abord le dossier du mod, puis glisse à nouveau le pack.", "warn");
          setSetupOpen(true);
          return;
        }
        saveTemp(zip)
          .then((p) => {
            setDropZip(p);
            setDialog("packImport");
          })
          .catch((err) => notify(`Pack illisible : ${err}`, "error"));
        return;
      }
      importFiles(files);
    };
    const paste = (e: ClipboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" || t.tagName === "TEXTAREA") return;
      const files = [...(e.clipboardData?.files ?? [])];
      if (files.length) importFiles(files);
      else if (doc?.hasClipboard) doc.paste();
    };
    window.addEventListener("dragover", over);
    window.addEventListener("drop", drop);
    window.addEventListener("paste", paste);
    return () => {
      window.removeEventListener("dragover", over);
      window.removeEventListener("drop", drop);
      window.removeEventListener("paste", paste);
    };
  }, [importFiles, doc, mod, notify]);

  // Messages du moteur (outil impossible sur ce calque, etc.) affichés en bulle.
  useEffect(() => {
    if (!doc) return;
    return doc.subscribe(() => {
      const m = doc.takeMessage();
      if (m) notify(m, "error");
    });
  }, [doc, notify]);

  // ---------- thème ----------

  const lastPointer = useRef<{ x: number; y: number } | undefined>(undefined);
  useEffect(() => {
    const f = (e: PointerEvent) => (lastPointer.current = { x: e.clientX, y: e.clientY });
    window.addEventListener("pointerdown", f, true);
    return () => window.removeEventListener("pointerdown", f, true);
  }, []);
  const toggleLightDark = useCallback(() => {
    const dark = activeTheme(settings).base === "dark";
    // 1.0 : le nouveau thème se dévoile en cercle depuis le bouton cliqué.
    viewTransition(() => setSettings({ ...settings, themeMode: "fixed", theme: dark ? "studio-light" : "studio" }), lastPointer.current, "reveal");
  }, [settings, setSettings]);

  // ---------- raccourcis clavier ----------

  const modalOpen = dialog !== null || setupOpen || booting || paletteOpen;
  // Phase 15 : raccourcis personnalisés, vérifiés avant les raccourcis par défaut.
  const menusRef = useRef<Menu[]>([]);
  const shortcutsRef = useRef(settings.shortcuts);
  shortcutsRef.current = settings.shortcuts;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const custom = shortcutsRef.current;
      if (modalOpen || !custom || !Object.keys(custom).length) return;
      const t = e.target as HTMLElement;
      const textTypes = ["text", "search", "number", "email", "url", "password", ""];
      if (t.tagName === "TEXTAREA" || t.isContentEditable || (t.tagName === "INPUT" && textTypes.includes((t as HTMLInputElement).type))) return;
      const combo = comboFromEvent(e);
      if (!combo) return;
      const r = resolveShortcut(combo, flattenMenus(menusRef.current), custom);
      if (!r) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (r.action === "run" && !r.item.disabled) r.item.run?.();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [modalOpen]);
  // 1.0 : visite guidée proposée une fois, quand plus rien n'est ouvert après le démarrage.
  useEffect(() => {
    if (booting || settings.tourDone || dialog !== null || setupOpen || paletteOpen || tourOn) return;
    const t = setTimeout(() => {
      setSettings({ ...settingsRef.current, tourDone: true });
      setTourOn(true);
    }, 1800);
    return () => clearTimeout(t);
  }, [booting, settings.tourDone, dialog, setupOpen, paletteOpen, tourOn, setSettings]);

  // Ctrl+K : palette de commandes, même depuis un champ de texte.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k" && dialog === null && !setupOpen && !booting) {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if (e.key === "F1" && !e.ctrlKey && !e.altKey && dialog === null && !setupOpen && !booting) {
        e.preventDefault();
        sessionStorage.setItem("ttsu.settingsTab", "shortcuts");
        setDialog("settings");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dialog, setupOpen, booting]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (modalOpen) return;
      // Seuls les vrais champs de texte gardent leurs raccourcis (Ctrl+Z du texte, etc.).
      // Curseurs, cases à cocher, couleurs et listes ne bloquent plus les raccourcis.
      const textTypes = ["text", "search", "number", "email", "url", "password", ""];
      const isTextField =
        t.tagName === "TEXTAREA" || t.isContentEditable || (t.tagName === "INPUT" && textTypes.includes((t as HTMLInputElement).type));
      if (isTextField) return;
      if (t.tagName === "SELECT" && !(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (e.ctrlKey || e.metaKey) {
        if (k === "z" && !e.shiftKey && !e.altKey) doc?.undo();
        else if (k === "y" || (k === "z" && e.shiftKey)) doc?.redo();
        // Ctrl+Alt+Z : comme dans Photoshop, une étape en arrière de plus.
        else if (k === "z" && e.altKey) doc?.undo();
        else if (k === "s" && e.shiftKey) saveProject(true);
        else if (k === "s" && e.altKey) saveProject(false);
        else if (k === "s") save();
        else if (k === "n" && !e.shiftKey) setDialog("new");
        else if (k === "o") openFileDialog();
        else if (k === "i" && !e.shiftKey) importRef.current?.click();
        else if (k === "0") setFitSignal((n) => n + 1);
        else if (k === ",") setDialog("settings");
        else if (k === "l" && e.shiftKey) toggleLightDark();
        else if (k === "c" && e.shiftKey) toggleCompare();
        else if (k === "n" && e.shiftKey) setDialog("generator");
        else if (k === "a" && e.shiftKey) openAi("generate");
        else if (k === "r" && e.shiftKey) reloadInGame();
        else if (k === "e" && e.shiftKey) openEffects();
        else if (k === "b" && e.shiftKey) {
          if (mod) setDialog("batch");
        }
        else if (k === "v" && e.shiftKey) {
          if (mod) setDialog("check");
        }
        else if (k === "a") doc?.selectAll();
        else if (k === "d") doc?.deselect();
        else if (k === "i" && e.shiftKey) doc?.invertSelection();
        else if (k === "j") doc?.layerFromSelection();
        else if (k === "c") doc?.copy();
        else if (k === "x") doc?.copy(true);
        else if (k === "g") doc?.addGroup();
        else if (k === "e") doc?.mergeDown();
        else if (k === "u") setView({ guides: { ...view.guides, uv: !view.guides.uv } });
        else if (k === "backspace" || k === "delete") doc?.fillSelection(toolSettings.color2);
        else return;
        e.preventDefault();
        return;
      }
      if (doc && (k === "enter" || k === "escape" || k === "backspace" || k === "delete")) {
        if (doc.polyInProgress && (tool === "polygon" || tool === "polyLasso")) {
          if (k === "enter") doc.finishPoly(tool, toolSettings, { shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey });
          else if (k === "escape") doc.cancelOverlay();
          else doc.popPolyPoint();
          e.preventDefault();
          return;
        }
        if (tool === "pen" && doc.penPath.length) {
          if (k === "enter") doc.penAction(e.ctrlKey ? "select" : "stroke", toolSettings);
          else if (k === "escape") doc.penAction("clear", toolSettings);
          e.preventDefault();
          return;
        }
        if (k === "escape") doc.deselect();
        else if (k === "delete" || k === "backspace") doc.clearLayer();
        e.preventDefault();
        return;
      }
      if (k === "f2" || k === "f3" || k === "f4") {
        setView({ mode: k === "f2" ? "2d" : k === "f3" ? "3d" : "split" });
        e.preventDefault();
        return;
      }
      const toolHit = TOOLS.find((x) => (settings.toolKeys?.[x.id] ?? x.key).toLowerCase() === k);
      if (toolHit) setTool(toolHit.id);
      else if (k === "[") setToolSetting({ size: Math.max(1, Math.round(toolSettings.size / 1.2)) });
      else if (k === "]") setToolSetting({ size: Math.min(400, Math.round(toolSettings.size * 1.2) + 1) });
      else if (k === "x") setToolSetting({ color: toolSettings.color2, color2: toolSettings.color });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [doc, tool, save, saveProject, openFileDialog, modalOpen, toolSettings, setToolSetting, toggleLightDark, view, setView, mod, toggleCompare, reloadInGame, settings.toolKeys]);

  // ---------- panneaux du dock ----------

  const showGameTextures = () => {
    if (!mod) {
      setSetupOpen(true);
      return;
    }
    setBrowserTab("game");
    if (dock.layout.hidden.textures) dock.toggle("hidden", "textures");
    if (dock.layout.collapsed?.textures) dock.toggle("collapsed", "textures");
  };

  const needDoc = (node: React.ReactNode) => (doc ? node : <p className="muted small pad">Ouvre une texture pour utiliser ce panneau.</p>);
  const panels: Record<string, PanelDef> = {
    textures: {
      id: "textures",
      title: "Textures",
      grow: true,
      render: () => (
        <TextureBrowser
          textures={textures}
          loading={loadingTextures}
          activePath={doc?.filePath ?? null}
          onOpen={openTexture}
          onRefresh={() => refreshTextures()}
          onReveal={() => mod && revealItemInDir(mod.texturesDir)}
          tab={browserTab}
          onTab={setBrowserTab}
          gameDir={mod?.gameDir ?? null}
          onCreateFromGame={createFromGame}
          issues={modIssues}
          onCheck={() => setDialog("check")}
          onToggle={toggleModTexture}
          onHistory={(t) => {
            setHistoryFor(t);
            setDialog("backups");
          }}
        />
      ),
    },
    library: {
      id: "library",
      title: "Bibliothèque",
      grow: true,
      render: () => (
        <LibraryPanel
          doc={doc}
          notify={notify}
          onOpenPath={openPath}
          onNewDocument={async (canvas, name) => {
            if (!(await confirmDiscard())) return;
            replaceDoc(EditorDocument.fromImage(canvas, name));
          }}
        />
      ),
    },
    tool: { id: "tool", title: "Outil", render: () => <ToolOptions tool={tool} settings={toolSettings} set={setToolSetting} doc={doc} onLoadStamp={() => stampRef.current?.click()} /> },
    layers: { id: "layers", title: "Calques", render: () => needDoc(doc && <LayersPanel doc={doc} />) },
    colors: { id: "colors", title: "Couleurs du calque", render: () => needDoc(doc && <AdjustPanel doc={doc} value={adjust} set={setAdjust} />) },
    faces: {
      id: "faces",
      title: "Faces",
      render: () =>
        needDoc(
          doc && (
            <FacesPanel
              doc={doc}
              uv={uvLayout}
              active={activeFace}
              onPick={pickFace}
              onFocus={(r) => setFocusRect((f) => ({ r, n: (f?.n ?? 0) + 1 }))}
              color={toolSettings.color}
              notify={notify}
            />
          ),
        ),
    },
    history: { id: "history", title: "Historique", render: () => needDoc(doc && <HistoryPanel doc={doc} />) },
  };

  // ---------- menus ----------

  const menus: Menu[] = [
    {
      label: "Fichier",
      items: [
        { label: "Nouveau projet…", shortcut: "Ctrl+N", onClick: () => setDialog("new") },
        { label: "Nouveau projet depuis une texture du jeu…", onClick: showGameTextures },
        { label: "Générateur (carte, booster, box, display…)…", shortcut: "Ctrl+Maj+N", onClick: () => setDialog("generator") },
        { label: "Ouvrir…", shortcut: "Ctrl+O", onClick: openFileDialog },
        {
          label: "Projets récents",
          submenu: recent.map((p) => ({ label: p, onClick: () => openPath(p) })),
        },
        { separator: true },
        { label: "Enregistrer dans le mod", shortcut: "Ctrl+S", onClick: save, disabled: !doc },
        { label: "Enregistrer la texture sous…", onClick: () => (mod ? setDialog("saveAs") : setSetupOpen(true)), disabled: !doc },
        { label: "Enregistrer le projet", shortcut: "Ctrl+Alt+S", onClick: () => saveProject(false), disabled: !doc },
        { label: "Enregistrer le projet sous…", shortcut: "Ctrl+Maj+S", onClick: () => saveProject(true), disabled: !doc },
        { label: "Exporter une copie (PNG, JPG, TGA…)…", onClick: exportCopy, disabled: !doc },
        { separator: true },
        { label: "Recharger les textures dans le jeu", shortcut: "Ctrl+Maj+R", onClick: () => reloadInGame() },
        { label: "Recharger depuis le disque", onClick: () => reloadFromDisk(), disabled: !doc?.filePath },
        { separator: true },
        { label: "Importer une image…", shortcut: "Ctrl+I", onClick: () => importRef.current?.click() },
        { separator: true },
        { label: "Partager mon mod (pack .zip)…", onClick: () => (mod ? setDialog("packExport") : setSetupOpen(true)) },
        { label: "Installer un pack de textures…", onClick: () => (mod ? setDialog("packImport") : setSetupOpen(true)) },
        { label: "Packs installés (activer / désactiver)…", onClick: () => (mod ? setDialog("packInstalled") : setSetupOpen(true)) },
        { separator: true },
        { label: "Récupérer le travail non enregistré…", onClick: openRecovery },
        {
          label: "Versions précédentes de cette texture…",
          onClick: () => {
            const t = textures.find((x) => x.path === doc?.filePath);
            if (t) {
              setHistoryFor(t);
              setDialog("backups");
            }
          },
          disabled: !doc?.filePath || !textures.some((x) => x.path === doc?.filePath),
        },
        { label: "Sauvegardes des fichiers…", onClick: () => setDialog("backups") },
        { separator: true },
        { label: "Changer le dossier du mod…", onClick: () => setSetupOpen(true) },
      ],
    },
    {
      label: "Édition",
      items: [
        { label: "Annuler", shortcut: "Ctrl+Z", onClick: () => doc?.undo(), disabled: !doc?.canUndo },
        { label: "Rétablir", shortcut: "Ctrl+Y", onClick: () => doc?.redo(), disabled: !doc?.canRedo },
        { separator: true },
        { label: "Miroir horizontal", onClick: () => doc?.flip("h"), disabled: !doc },
        { label: "Miroir vertical", onClick: () => doc?.flip("v"), disabled: !doc },
        { label: "Taille de l'image…", onClick: () => setDialog("resize"), disabled: !doc },
        { label: "Effacer le calque", onClick: () => doc?.clearLayer(), disabled: !doc },
      ],
    },
    {
      label: "Affichage",
      items: [
        { label: "Ajuster à la fenêtre", shortcut: "Ctrl+0", onClick: () => setFitSignal((n) => n + 1), disabled: !doc },
        { label: "Comparer avec l'original du jeu", shortcut: "Ctrl+Maj+C", checked: compareOn && !!originalPath, onClick: toggleCompare, disabled: !doc },
        { separator: true },
        { label: "Vue 2D", shortcut: "F2", checked: view.mode === "2d", onClick: () => setView({ mode: "2d" }) },
        { label: "Vue 3D", shortcut: "F3", checked: view.mode === "3d", onClick: () => setView({ mode: "3d" }) },
        { label: "2D + 3D côte à côte", shortcut: "F4", checked: view.mode === "split", onClick: () => setView({ mode: "split" }) },
        {
          label: "Repères",
          submenu: [
            { label: "Centre", checked: view.guides.center, onClick: () => toggleGuide("center") },
            { label: "Tiers", checked: view.guides.thirds, onClick: () => toggleGuide("thirds") },
            { label: "Marges (5 %)", checked: view.guides.margin, onClick: () => toggleGuide("margin") },
          ],
        },
        {
          label: "UV",
          submenu: [
            { label: "Afficher le maillage UV", shortcut: "Ctrl+U", checked: view.guides.uv, onClick: () => toggleGuide("uv") },
            { label: "Afficher les coutures", checked: view.guides.seams, onClick: () => toggleGuide("seams") },
          ],
        },
        { separator: true },
        ...PANEL_IDS.map((id) => ({
          label: panels[id].title,
          checked: !dock.layout.hidden[id],
          onClick: () => dock.toggle("hidden", id),
        })),
        { label: "Réinitialiser la disposition", onClick: dock.reset },
        { separator: true },
        {
          label: "Thème",
          submenu: [
            {
              label: "Auto (suit Windows)",
              checked: settings.themeMode === "system",
              onClick: () => setSettings({ ...settings, themeMode: "system" }),
            },
            { separator: true },
            ...THEMES.map((t) => ({
              label: t.user ? `${t.name} ★` : t.name,
              checked: settings.themeMode === "fixed" && settings.theme === t.id,
              onClick: () => setSettings({ ...settings, themeMode: "fixed", theme: t.id }),
            })),
          ],
        },
        { label: "Éditeur de thèmes…", onClick: () => setDialog("themes") },
        { label: "Basculer clair / sombre", shortcut: "Ctrl+Maj+L", onClick: toggleLightDark },
      ],
    },
    {
      label: "Sélection",
      items: [
        { label: "Tout sélectionner", shortcut: "Ctrl+A", onClick: () => doc?.selectAll(), disabled: !doc },
        { label: "Désélectionner", shortcut: "Ctrl+D", onClick: () => doc?.deselect(), disabled: !doc?.selection },
        { label: "Intervertir", shortcut: "Ctrl+Maj+I", onClick: () => doc?.invertSelection(), disabled: !doc },
        { label: "Sélectionner les pixels du calque", onClick: () => doc?.selectLayerPixels(), disabled: !doc },
        { separator: true },
        ...[2, 5, 10, 25].map((r) => ({
          label: `Contour progressif ${r} px`,
          onClick: () => doc?.featherSelection(r),
          disabled: !doc?.selection,
        })),
        { separator: true },
        {
          label: "Agrandir",
          disabled: !doc?.selection,
          submenu: [1, 2, 5, 10, 20].map((r) => ({ label: `${r} px`, onClick: () => doc?.modifySelection("grow", r) })),
        },
        {
          label: "Réduire",
          disabled: !doc?.selection,
          submenu: [1, 2, 5, 10, 20].map((r) => ({ label: `${r} px`, onClick: () => doc?.modifySelection("shrink", r) })),
        },
        { label: "Lisser les bords", onClick: () => doc?.modifySelection("smooth", 3), disabled: !doc?.selection },
        { label: "Boucher les trous", onClick: () => doc?.modifySelection("fill"), disabled: !doc?.selection },
        { separator: true },
        { label: "Copier", shortcut: "Ctrl+C", onClick: () => doc?.copy(), disabled: !doc },
        { label: "Couper", shortcut: "Ctrl+X", onClick: () => doc?.copy(true), disabled: !doc },
        { label: "Coller", shortcut: "Ctrl+V", onClick: () => doc?.paste(), disabled: !doc?.hasClipboard },
        { label: "Calque par copier", shortcut: "Ctrl+J", onClick: () => doc?.layerFromSelection(), disabled: !doc },
        { label: "Effacer", shortcut: "Suppr", onClick: () => doc?.clearLayer(), disabled: !doc },
        { label: "Remplir avec la couleur secondaire", shortcut: "Ctrl+Suppr", onClick: () => doc?.fillSelection(toolSettings.color2), disabled: !doc },
      ],
    },
    {
      label: "Calque",
      items: [
        { label: "Nouveau calque", onClick: () => doc?.addLayer(), disabled: !doc },
        { label: "Grouper", shortcut: "Ctrl+G", onClick: () => doc?.addGroup(), disabled: !doc },
        { label: "Dissocier le groupe", onClick: () => doc?.ungroup(), disabled: doc?.active?.type !== "group" },
        { label: "Dupliquer", onClick: () => doc?.duplicateNode(), disabled: !doc },
        { label: "Fusionner vers le bas / aplatir le groupe", shortcut: "Ctrl+E", onClick: () => doc?.mergeDown(), disabled: !doc },
        { label: "Aplatir l'image", onClick: () => doc?.flattenAll(), disabled: !doc },
        { separator: true },
        { label: "Ajouter un masque", onClick: () => doc?.addMask(false), disabled: !doc || !!doc.active?.mask },
        { label: "Masque depuis la sélection", onClick: () => doc?.addMask(true), disabled: !doc?.selection || !!doc.active?.mask },
        { label: "Masque d'écrêtage", onClick: () => doc?.toggleClip(), disabled: !doc, checked: !!doc?.active?.clip },
        { separator: true },
        { label: "Supprimer", onClick: () => doc?.deleteNode(), disabled: !doc },
      ],
    },
    {
      label: "Effets",
      items: [
        { label: "Galerie d'effets…", shortcut: "Ctrl+Maj+E", onClick: () => openEffects(), disabled: !doc },
        { separator: true },
        ...FILTERS.filter((f) => f.group === "Filtres").map((f) => ({ label: `${f.name}…`, onClick: () => openFilter(f), disabled: !doc })),
        { separator: true },
        { label: "Matériau PBR (normal, roughness, AO…)…", onClick: () => setDialog("pbr"), disabled: !doc },
        { label: "Éditeur nodal…", onClick: () => setDialog("nodes"), disabled: !doc },
        { separator: true },
        ...FX_GROUPS.map((g) => ({
          label: g,
          disabled: !doc,
          submenu: EFFECTS.filter((e) => e.group === g).map((e) => ({ label: `${e.name}…`, onClick: () => openEffects(e.id) })),
        })),
      ],
    },
    {
      label: "IA",
      items: [
        { label: "Atelier IA…", shortcut: "Ctrl+Maj+A", onClick: () => openAi("generate") },
        { separator: true },
        { label: "Générer une image…", onClick: () => openAi("generate") },
        { label: "Effacer la sélection (texte, logo, défaut)…", onClick: () => openAi("erase"), disabled: !doc?.selection },
        { label: "Remplir la sélection par une description…", onClick: () => openAi("inpaint"), disabled: !doc?.selection },
        { label: "Remplacer un objet…", onClick: () => openAi("replace"), disabled: !doc },
        { label: "Recolorer un objet…", onClick: () => openAi("recolor"), disabled: !doc },
        { separator: true },
        { label: "Supprimer le fond…", onClick: () => openAi("removeBg"), disabled: !doc },
        { label: "Sélectionner le sujet…", onClick: () => openAi("subject"), disabled: !doc },
        { label: "Agrandir ou rendre plus net…", onClick: () => openAi("upscale"), disabled: !doc },
        { label: "Étendre l'image…", onClick: () => openAi("outpaint"), disabled: !doc },
        { separator: true },
        { label: "Clé API et crédits…", onClick: () => openAi("key") },
      ],
    },
    {
      label: "Plugins",
      items: [
        ...pluginActions
          .filter((a) => a.kind === "filter")
          .map((a) => ({ label: `${a.label}…`, onClick: () => runPluginAction(a), disabled: !doc })),
        ...(pluginActions.some((a) => a.kind === "filter") ? [{ separator: true as const }] : []),
        ...pluginActions.filter((a) => a.kind === "command").map((a) => ({ label: a.label, onClick: () => runPluginAction(a) })),
        ...(pluginActions.some((a) => a.kind === "command") ? [{ separator: true as const }] : []),
        { label: "Gestionnaire de plugins…", onClick: () => setDialog("plugins") },
        { label: "Recharger les plugins", onClick: () => reloadPlugins().then(() => notify("Plugins rechargés.")) },
      ],
    },
    {
      label: "Outils",
      items: [
        { label: "Palette de commandes…", shortcut: "Ctrl+K", onClick: () => setPaletteOpen(true) },
        { label: "Traitement par lot…", shortcut: "Ctrl+Maj+B", onClick: () => (mod ? setDialog("batch") : setSetupOpen(true)) },
        { label: "Vérifier le mod…", shortcut: "Ctrl+Maj+V", onClick: () => (mod ? setDialog("check") : setSetupOpen(true)) },
        { separator: true },
        recording
          ? { label: `Arrêter l'enregistrement (${recording.length})`, onClick: stopRecording }
          : { label: "Enregistrer une macro", onClick: startRecording },
        { label: "Macros…", onClick: () => setDialog("macros") },
        { label: "Optimiser les PNG du mod…", onClick: () => setDialog("optimize"), disabled: !mod },
        { label: "Remplacement automatique…", onClick: () => (mod ? setDialog("autoReplace") : setSetupOpen(true)) },
        { separator: true },
        { label: "Paramètres…", shortcut: "Ctrl+,", onClick: () => setDialog("settings") },
      ],
    },
    {
      label: "Aide",
      items: [
        { label: "Visite guidée", onClick: () => setTourOn(true) },
        {
          label: "Raccourcis clavier…",
          shortcut: "F1",
          onClick: () => {
            sessionStorage.setItem("ttsu.settingsTab", "shortcuts");
            setDialog("settings");
          },
        },
        { label: "Guide de l'API locale", onClick: () => openUrl(`${REPO_URL}/blob/main/docs/API.md`) },
        { separator: true },
        { label: "Quoi de neuf…", onClick: () => setDialog("whatsnew") },
        {
          label: update ? `Installer la version ${update.version}…` : "Rechercher des mises à jour…",
          onClick: () => (update ? setDialog("update") : checkUpdates(true)),
        },
        { separator: true },
        { label: "Signaler un bug…", onClick: () => setDialog("bug") },
        { label: "À propos…", onClick: () => setDialog("about") },
      ],
    },
  ];
  menusRef.current = menus;


  // ---------- rendu ----------

  if (!isDesktop) {
    return (
      <div className="center-screen">
        <h1>TCG Texture Studio Ultimate</h1>
        <p>Lance l'appli Windows pour accéder aux fichiers du jeu.</p>
      </div>
    );
  }

  const isDark = activeTheme(settings).base === "dark";

  return (
    <div className={entering ? "app entering" : "app"}>
      <header className="topbar titlebar" data-tauri-drag-region>
        <div className="brand" data-tauri-drag-region title={`TCG Texture Studio Ultimate v${__APP_VERSION__}`}>
          <img className="logo" src={logoUrl} alt="" draggable={false} data-tauri-drag-region />
          <span className="brand-name" data-tauri-drag-region>TCG Texture Studio</span>
          <span className="brand-ver" data-tauri-drag-region>v{__APP_VERSION__}</span>
        </div>
        <MenuBar menus={withShortcuts(menus, settings.shortcuts)} />
        <div className="title-center" data-tauri-drag-region>
          {doc && (
            <span className="title-doc" data-tauri-drag-region>
              {doc.name}
              {doc.dirty ? " •" : ""}
            </span>
          )}
        </div>
        <div className="quick">
          <button className="quick-search" onClick={() => setPaletteOpen(true)} title="Palette de commandes (Ctrl+K)">
            <Search size={14} />
            <span>Rechercher</span>
            <kbd>Ctrl K</kbd>
          </button>
          {doc && originalPath && (
            <button className={compareOn ? "on" : ""} onClick={toggleCompare} title="Comparer avec l'original du jeu (Ctrl+Maj+C)">
              <SplitSquareHorizontal size={16} />
            </button>
          )}
          <NotifCenter
            items={notifs}
            unread={Math.max(0, notifs.length - notifSeen)}
            onOpen={() => setNotifSeen(notifs.length)}
            onClear={() => {
              setNotifs([]);
              setNotifSeen(0);
            }}
          />
          <button onClick={() => reloadInGame()} title={`Recharger les textures dans le jeu (Ctrl+Maj+R, envoie ${settings.gameReloadKey || "F5"} au jeu)`}><RefreshCw size={16} /></button>
          <button disabled={!mod} onClick={() => setDialog("check")} title="Vérifier le mod (Ctrl+Maj+V)"><ShieldCheck size={16} /></button>
          <button className="opt-narrow" disabled={!doc?.canUndo} onClick={() => doc?.undo()} title="Annuler (Ctrl+Z)"><Undo2 size={16} /></button>
          <button className="opt-narrow" disabled={!doc?.canRedo} onClick={() => doc?.redo()} title="Rétablir (Ctrl+Y)"><Redo2 size={16} /></button>
          <button onClick={toggleLightDark} title="Basculer clair / sombre (Ctrl+Maj+L)">{isDark ? <Sun size={16} /> : <Moon size={16} />}</button>
          <button onClick={() => setDialog("settings")} title="Paramètres (Ctrl+,)"><SettingsIcon size={16} /></button>
          <button className="primary" disabled={!doc} onClick={save} title="Enregistrer dans le mod (Ctrl+S)">
            <Save size={15} /> <span className="save-label">Enregistrer dans le mod</span>
          </button>
        </div>
        <WindowControls />
        <input
          ref={stampRef}
          type="file"
          accept="image/*"
          hidden
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f || !doc) return;
            try {
              doc.stampImage = await createImageBitmap(f);
              doc.emit();
            } catch {
              notify(`Image illisible : ${f.name}`, "error");
            }
          }}
        />
        <input
          ref={importRef}
          type="file"
          accept={`image/*,.ttsu,${IMAGE_EXT.map((e) => "." + e).join(",")}`}
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files) importFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </header>

      <div className="main">
        <DockColumn
          side="left"
          ids={dock.layout.left}
          width={dock.layout.leftWidth}
          panels={panels}
          layout={dock.layout}
          onMove={dock.move}
          onToggle={dock.toggle}
          onResize={dock.setWidth}
        />

        <Toolbar tool={tool} setTool={setTool} settings={toolSettings} set={setToolSetting} />

        <main className="workspace">
          {doc ? (
            <>
              <div className="doc-tab">
                <strong>{doc.name}</strong>
                {doc.dirty ? " •" : ""}
                {doc.projectPath && <span className="muted small"> · projet : {doc.projectPath}</span>}
                {doc.filePath && <span className="muted small"> · texture : {doc.filePath}</span>}
                <span className="view-switch">
                  {(["2d", "3d", "split"] as ViewMode[]).map((m) => (
                    <button key={m} className={view.mode === m ? "active-btn" : ""} onClick={() => viewTransition(() => setView({ mode: m }))}>
                      {m === "2d" ? "2D" : m === "3d" ? "3D" : "2D + 3D"}
                    </button>
                  ))}
                </span>
              </div>
<div className="view-split">
                {view.mode !== "3d" && (
                  <div className="pane">
                  <CanvasView
                    doc={doc}
                    tool={tool}
                    settings={toolSettings}
                    preview={adjust}
                    onPickColor={(color) => setToolSetting({ color })}
                    fitSignal={fitSignal}
                    zoom={zoom}
                    setZoom={setZoom}
                    guides={view.guides}
                    uv={uvLayout}
                    activeFace={faceObj}
                    focus={focusRect}
                    compare={
                      originalUrl && (peek || compareOn)
                        ? { url: originalUrl, pos: peek ? 1 : comparePos, setPos: setComparePos, onClose: () => setCompareOn(false), peek }
                        : null
                    }
                  />
                  </div>
                )}
                {view.mode !== "2d" && (
                  <div className="pane">
                    <Suspense fallback={<div className="welcome muted">Chargement de la vue 3D…</div>}>
                      <Viewer3D
                        doc={doc}
                        tool={tool}
                        toolSettings={toolSettings}
                        meshesDir={mod?.meshesDir ?? null}
                        gameDir={mod?.gameDir ?? null}
                        onPickColor={(color) => setToolSetting({ color })}
                        onUvLayout={onUvLayout}
                        notify={notify}
                        requestModel={modelRequest}
                        activeFace={activeFace}
                        onPickFace={pickFace}
                        quality={settings.quality3d ?? "auto"}
                        onOpenPbr={() => setDialog("pbr")}
                      />
                    </Suspense>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="welcome">
              <div className="welcome-hero">
                <img className="welcome-logo" src={logoUrl} alt="" draggable={false} />
              </div>
              <h1>
                Bienvenue dans <span className="brand-gradient">TCG Texture Studio</span>
              </h1>
              <p>Pars d'une texture d'origine du jeu (onglet « Jeu » du panneau Textures), reprends une texture du mod, ouvre un projet, ou glisse une image dans la fenêtre.</p>
              <div className="row gap-s">
                <button className="primary" onClick={showGameTextures}>Partir d'une texture du jeu</button>
                <button onClick={() => setDialog("generator")}>Générateur</button>
                <button onClick={() => setDialog("new")}>Nouveau projet vide</button>
                <button onClick={openFileDialog}>Ouvrir…</button>
                <button onClick={() => importRef.current?.click()}>Importer une image</button>
              </div>
              {recent.length > 0 && (
                <div className="recent">
                  <h3>Projets récents</h3>
                  {recent.slice(0, 5).map((p) => (
                    <button key={p} className="link" onClick={() => openPath(p)} title={p}>
                      {baseName(p)} <span className="muted small">{p}</span>
                    </button>
                  ))}
                </div>
              )}
              <ul className="tips muted small">
                <li>Le nom du fichier doit être celui de l'asset du jeu (ex. <code>T_PaperBagAlbedoClosed</code>).</li>
                <li>Après l'enregistrement, appuie sur <kbd>F5</kbd> dans le jeu (ou <kbd>Ctrl+Maj+R</kbd> ici) pour recharger les textures.</li>
                <li>Les panneaux se déplacent par glisser-déposer de leur titre, et se réaffichent via le menu Affichage.</li>
              </ul>
            </div>
          )}
        </main>

        <DockColumn
          side="right"
          ids={dock.layout.right}
          width={dock.layout.rightWidth}
          panels={panels}
          layout={dock.layout}
          onMove={dock.move}
          onToggle={dock.toggle}
          onResize={dock.setWidth}
        />
      </div>

      <footer className="statusbar">
        {mod ? (
          <>
            <span className={mod.hasDll ? "ok" : "warn"}>{mod.hasDll ? "● TextureReplacer trouvé" : "● TextureReplacer.dll introuvable"}</span>
            <button className="link" onClick={() => setSetupOpen(true)} title="Changer de dossier">
              {mod.texturesDir}
            </button>
            {autoReplace.active && (
              <button className="link drop-pill" onClick={() => setDialog("autoReplace")} title={settings.dropFolder}>
                <span className="rec-dot drop" /> Remplacement auto
              </button>
            )}
            {recording && (
              <button className="link rec-pill" onClick={stopRecording} title="Clic : arrêter l'enregistrement">
                <span className="rec-dot" /> {`Macro : ${recording.length} action(s)`}
              </button>
            )}
            {gameOpen !== null && (
              <button
                className={`link game-state ${gameOpen ? "ok" : "off"}`}
                onClick={() => gameOpen && reloadInGame()}
                title={gameOpen ? "Le jeu est ouvert. Clic : recharger les textures (Ctrl+Maj+R)." : "Le jeu n'est pas lancé."}
              >
                {gameOpen ? "● Jeu ouvert" : "○ Jeu fermé"}
              </button>
            )}
          </>
        ) : (
          <button className="link" onClick={() => setSetupOpen(true)}>Choisir le dossier du mod…</button>
        )}
        <span className="grow" />
        {settings.autosaveMinutes > 0 && <span>Autosave : {settings.autosaveMinutes} min</span>}
        {doc && <span>Calque : {doc.active?.name}</span>}
      </footer>

      {setupOpen && !booting && (
        <SetupDialog
          initial={modPath}
          error={setupError}
          onSubmit={connectMod}
          onClose={mod ? () => setSetupOpen(false) : () => setSetupOpen(false)}
        />
      )}
      {dialog === "new" && <NewTextureDialog onCreate={createTexture} onClose={() => setDialog(null)} />}
      {dialog === "saveAs" && doc && mod && (
        <SaveAsDialog
          initialName={doc.name}
          folders={folders}
          onClose={() => setDialog(null)}
          onSave={(rel) => {
            setDialog(null);
            doc.name = rel.split("/").pop()!.replace(/\.png$/i, "");
            writeTo(joinPath(mod.texturesDir, ...rel.split("/")));
          }}
        />
      )}
      {dialog === "resize" && doc && (
        <ResizeDialog
          width={doc.width}
          height={doc.height}
          onClose={() => setDialog(null)}
          onResize={(w, h) => {
            doc.resize(w, h);
            setDialog(null);
            setFitSignal((n) => n + 1);
          }}
        />
      )}
      {dialog === "settings" && (
        <SettingsDialog
          shortcutItems={flattenMenus(menus).map(({ id, path, def }) => ({ id, path, def }))}
          tools={TOOLS.map((x) => ({ id: x.id, label: x.label, key: x.key }))}
          value={settings}
          onChange={setSettings}
          onResetLayout={dock.reset}
          onOpenThemeEditor={() => setDialog("themes")}
          languages={languages}
          languageCode={languageCode}
          onReloadLanguages={reloadLanguages}
          onOpenLanguagesFolder={() => languagesDir && revealItemInDir(languagesDir)}
          onExportLanguageTemplate={exportLanguageTemplate}
          modPath={mod?.modDir ?? modPath}
          onChangeMod={() => {
            setDialog(null);
            setSetupOpen(true);
          }}
          onCheckUpdates={() => (update ? setDialog("update") : checkUpdates(true))}
          onWhatsNew={() => setDialog("whatsnew")}
          onOpenBackups={() => setDialog("backups")}
          notify={notify}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "autoReplace" && (
        <AutoReplaceDialog
          settings={settings}
          setSettings={setSettings}
          macros={macros}
          log={autoReplace.log}
          onScanAll={() => autoReplace.scan(true)}
          onMarkExisting={autoReplace.markExisting}
          onClearLog={autoReplace.clearLog}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "macros" && (
        <MacroDialog
          macros={macros}
          setMacros={setMacros}
          pending={pendingMacro}
          onDiscardPending={() => setPendingMacro(null)}
          canRun={!!doc}
          onRun={(m) => {
            setDialog(null);
            runMacroHere(m);
          }}
          notify={notify}
          onClose={() => {
            setPendingMacro(null);
            setDialog(null);
          }}
        />
      )}
      {dialog === "plugins" && (
        <PluginManagerDialog host={pluginHost} onReload={() => reloadPlugins()} onCreate={createPlugin} onClose={() => setDialog(null)} />
      )}
      {pluginFilter && (
        <PluginFilterDialog
          host={pluginHost}
          action={pluginFilter.action}
          source={pluginFilter.source}
          onClose={() => setPluginFilter(null)}
          onApply={(img, params) => {
            const ok = docRef.current?.pluginSetPixels(img, pluginFilter.action.label);
            if (ok) EditorDocument.recorder?.({ type: "plugin", key: pluginFilter.action.key, kind: "filter", label: pluginFilter.action.label, params });
            setPluginFilter(null);
            if (ok) notify(`${pluginFilter.action.label} appliqué.`);
          }}
        />
      )}
      {dialog === "optimize" && <OptimizeDialog textures={textures} onDone={() => refreshTextures(true)} onClose={() => setDialog(null)} />}
      {dialog === "nodes" && doc && <NodeEditor doc={doc} notify={notify} onClose={() => setDialog(null)} />}
      {dialog === "pbr" && doc && (
        <PbrDialog
          doc={doc}
          notify={notify}
          onShow3d={() => {
            setDialog(null);
            if (view.mode === "2d") setView({ mode: "split" });
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {heavyFilter && (
        <FilterDialog
          filter={heavyFilter.filter}
          source={heavyFilter.source}
          onClose={() => setHeavyFilter(null)}
          onApply={async (params) => {
            const d = docRef.current;
            if (!d) return;
            await applyFilter(d, heavyFilter.filter.id, params);
            setHeavyFilter(null);
            notify(t("{0} appliqué.", t(heavyFilter.filter.name)));
          }}
        />
      )}
      {dialog === "themes" && (
        <ThemeEditor
          settings={settings}
          setSettings={setSettings}
          themesDir={themesDir}
          reload={reloadThemes}
          notify={notify}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "backups" && (
        <BackupsDialog
          notify={notify}
          forTexture={historyFor}
          keep={settings.backupKeep ?? 20}
          maxDays={settings.backupMaxDays ?? 0}
          onClose={() => {
            setDialog(null);
            setHistoryFor(null);
          }}
          onRestored={() => refreshTextures()}
          onOpen={(b) => {
            setDialog(null);
            setHistoryFor(null);
            openPath(b.path);
          }}
        />
      )}
      {(dialog === "packExport" || dialog === "packImport" || dialog === "packInstalled") && mod && (
        <PackDialog
          texturesDir={mod.texturesDir}
          textures={textures}
          initialTab={dialog === "packImport" ? "import" : dialog === "packInstalled" ? "installed" : "export"}
          initialZip={dialog === "packImport" ? dropZip : null}
          notify={notify}
          onInstalled={() => refreshTextures()}
          onClose={() => {
            setDialog(null);
            setDropZip(null);
          }}
        />
      )}
      {dialog === "generator" && (
        <GeneratorDialog doc={doc} uv={uvLayout} onCreate={createGenerated} onClose={() => setDialog(null)} />
      )}
      {dialog === "update" && update && <UpdateDialog update={update} notify={notify} onClose={() => setDialog(null)} />}
      {dialog === "whatsnew" && <WhatsNewDialog since={newsSince ?? undefined} onClose={() => setDialog(null)} />}
      {dialog === "effects" && doc && <EffectsDialog doc={doc} initial={fxInitial} notify={notify} onClose={() => setDialog(null)} />}
      {dialog === "ai" && (
        <AiDialog
          doc={doc}
          initial={aiTool}
          face={faceObj && uvLayout && doc ? { name: faceObj.name, rect: faceRect(faceObj, doc.width, doc.height, uvLayout.flipY) } : null}
          onNewProject={async (canvas, name) => {
            if (!(await confirmDiscard())) return;
            replaceDoc(EditorDocument.fromImage(canvas, name));
          }}
          notify={notify}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "batch" && mod && (
        <BatchDialog
          texturesDir={mod.texturesDir}
          textures={textures}
          gameRoot={assetsRootFor(mod.gameDir)}
          macros={macros}
          macroCtx={macroCtx}
          notify={notify}
          onDone={() => refreshTextures()}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "check" && mod && (
        <ModCheckDialog
          texturesDir={mod.texturesDir}
          assetsRoot={assetsRootFor(mod.gameDir)}
          notify={notify}
          onChanged={refreshTextures}
          onClose={() => setDialog(null)}
          onOpen={(p) => {
            setDialog(null);
            openPath(p);
          }}
          onOpenOriginal={(p, name) => {
            setDialog(null);
            createFromGame({ name, path: p, size: 0, hasModel: false, models: [] });
          }}
        />
      )}
      {dialog === "recovery" && (
        <RecoveryDialog
          items={autosaves}
          onRecover={recover}
          onDiscard={async (f) => {
            await deleteAppFile(f.path).catch(() => {});
            const rest = autosaves.filter((a) => a.path !== f.path);
            setAutosaves(rest);
            if (!rest.length) setDialog(null);
          }}
          onClose={() => setDialog(null)}
        />
      )}

      {dialog === "bug" && <BugReportDialog onClose={() => setDialog(null)} />}
      {dialog === "about" && (
        <AboutDialog
          onClose={() => setDialog(null)}
          onWhatsNew={() => setDialog("whatsnew")}
          onTour={() => {
            setDialog(null);
            setTourOn(true);
          }}
        />
      )}
      {tourOn && <Tour onClose={() => setTourOn(false)} />}

      {paletteOpen && (
        <CommandPalette
          menus={withShortcuts(menus, settings.shortcuts)}
          textures={textures}
          gameRoot={assetsRootFor(mod?.gameDir)}
          onOpenTexture={openTexture}
          onOpenGame={createFromGame}
          onClose={() => setPaletteOpen(false)}
        />
      )}
      {booting && settings.splash && <Splash status={bootStatus} leaving={splashLeaving} />}

      <div className="toasts">
        {toasts.map((t) => (
          <ToastItem key={t.id} t={t} onDismiss={() => setToasts((l) => l.filter((x) => x.id !== t.id))} />
        ))}
      </div>
    </div>
  );
}
