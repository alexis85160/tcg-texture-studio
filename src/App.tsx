import { getCurrentWebview } from "@tauri-apps/api/webview";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { ask, open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import CanvasView from "./components/CanvasView";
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
import TextureBrowser from "./components/TextureBrowser";
import { AdjustPanel, HistoryPanel, NEUTRAL, ToolOptions, Toolbar, TOOLS } from "./components/ToolPanel";
import {
  appDataDir,
  deleteAppFile,
  fileExists,
  isDesktop,
  joinPath,
  listFiles,
  listTextures,
  readFile,
  resolveMod,
  writeTexture,
  type FileEntry,
  type ModInfo,
  type TextureEntry,
} from "./lib/api";
import { bytesToImage, EditorDocument, type Adjustments, type Tool, type ToolSettings } from "./lib/editor";
import {
  applyTheme,
  loadSettings,
  pushRecentProject,
  recentProjects,
  removeRecentProject,
  saveSettings,
  THEMES,
  type Settings,
} from "./lib/settings";

const MOD_KEY = "ttsu.modPath";
const IMAGE_EXT = ["png", "jpg", "jpeg", "webp", "bmp", "gif", "svg"];

const DEFAULT_TOOL_SETTINGS: ToolSettings = {
  color: "#e63946",
  size: 24,
  opacity: 1,
  hardness: 0.8,
  tolerance: 32,
  text: "",
  font: "Arial",
  fontSize: 64,
  bold: true,
  fillShape: true,
};

interface Toast {
  id: number;
  text: string;
  kind: "ok" | "error";
}

type DialogName = null | "new" | "saveAs" | "resize" | "settings" | "backups" | "recovery";

const PANEL_IDS = ["textures", "tool", "layers", "colors", "history"];

const baseName = (p: string) => p.split(/[\\/]/).pop()!.replace(/\.[^.]+$/, "");
const ext = (p: string) => (p.split(".").pop() ?? "").toLowerCase();

export default function App() {
  // ---------- préférences ----------
  const [settings, setSettingsState] = useState<Settings>(loadSettings);
  const setSettings = useCallback((s: Settings) => {
    setSettingsState(s);
    saveSettings(s);
  }, []);
  useEffect(() => applyTheme(settings), [settings]);
  useEffect(() => {
    if (isDesktop) getCurrentWebview().setZoom(settings.uiScale / 100).catch(() => {});
  }, [settings.uiScale]);

  // ---------- démarrage ----------
  const [booting, setBooting] = useState(true);
  const [splashLeaving, setSplashLeaving] = useState(false);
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

  const [dialog, setDialog] = useState<DialogName>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [autosaves, setAutosaves] = useState<FileEntry[]>([]);
  const [autosaveDir, setAutosaveDir] = useState<string | null>(null);
  const [recent, setRecent] = useState<string[]>(recentProjects);
  const importRef = useRef<HTMLInputElement>(null);

  const dock = useDockLayout(PANEL_IDS);

  const notify = useCallback((text: string, kind: Toast["kind"] = "ok") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === "error" ? 7000 : 3500);
  }, []);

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

  const refreshTextures = useCallback(async () => {
    if (!mod) return;
    setLoadingTextures(true);
    try {
      setTextures(await listTextures(mod.texturesDir));
    } catch (e) {
      notify(String(e), "error");
    } finally {
      setLoadingTextures(false);
    }
  }, [mod, notify]);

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

  useEffect(() => {
    if (!isDesktop) return;
    const started = Date.now();
    (async () => {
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
      setBootStatus("Prêt");
      const minimum = settings.splash ? 1400 : 0;
      setTimeout(() => {
        setSplashLeaving(true);
        setTimeout(() => {
          setBooting(false);
          if (!ok) setSetupOpen(true);
          else if (found.length) setDialog("recovery");
        }, settings.splash ? 350 : 0);
      }, Math.max(0, minimum - (Date.now() - started)));
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------- document courant ----------

  useEffect(() => {
    if (!doc) return;
    return doc.subscribe(rerender);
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
    const ok = await ask(`« ${doc.name} » a des modifications non enregistrées. Les abandonner ?`, {
      title: "Modifications non enregistrées",
      kind: "warning",
      okLabel: "Abandonner",
      cancelLabel: "Garder",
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
  useEffect(() => {
    if (!isDesktop) return;
    const unlisten = getCurrentWindow().onCloseRequested(async (event) => {
      const d = docRef.current;
      if (!d?.dirty) return;
      const quit = await ask(
        `« ${d.name} » a des modifications non enregistrées. Quitter quand même ? (une sauvegarde automatique pourra être récupérée au prochain lancement)`,
        { title: "Quitter TCG Texture Studio", kind: "warning", okLabel: "Quitter", cancelLabel: "Rester" },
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
          const blob = new Blob([bytes as BlobPart], { type: ext(path) === "svg" ? "image/svg+xml" : undefined });
          const d = EditorDocument.fromImage(await createImageBitmap(blob), baseName(path));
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

  const openFileDialog = useCallback(async () => {
    const picked = await openDialog({
      title: "Ouvrir un projet ou une image",
      multiple: false,
      filters: [
        { name: "Projets et images", extensions: ["ttsu", ...IMAGE_EXT] },
        { name: "Projet TTSU", extensions: ["ttsu"] },
        { name: "Images", extensions: IMAGE_EXT },
      ],
    });
    if (typeof picked === "string") openPath(picked);
  }, [openPath]);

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
      const list = [...files].filter((f) => f.type.startsWith("image/") || f.name.toLowerCase().endsWith(".ttsu"));
      let target = doc;
      for (const file of list) {
        try {
          if (file.name.toLowerCase().endsWith(".ttsu")) {
            if (!(await confirmDiscard())) return;
            target = await EditorDocument.fromProject(new Uint8Array(await file.arrayBuffer()), null);
            replaceDoc(target);
            continue;
          }
          const img = await createImageBitmap(file);
          const name = file.name.replace(/\.[^.]+$/, "");
          if (!target) {
            target = EditorDocument.fromImage(img, name);
            replaceDoc(target);
          } else {
            target.importImage(img, name);
          }
        } catch {
          notify(`Fichier illisible : ${file.name}`, "error");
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

  /** Écrit la texture dans le mod (et met à jour le projet s'il existe). */
  const writeTo = useCallback(
    async (path: string) => {
      if (!doc) return;
      try {
        const backup = await writeTexture(path, await doc.toPng(), settings.backups);
        if (doc.projectPath) await writeProject(doc, doc.projectPath);
        doc.markSaved(path);
        dropAutosave(doc);
        notify(
          backup
            ? "Enregistré (ancienne version sauvegardée). Appuie sur F5 dans le jeu pour voir le résultat."
            : "Enregistré dans le mod. Appuie sur F5 dans le jeu pour voir le résultat.",
        );
        refreshTextures();
      } catch (e) {
        notify(`Échec de l'enregistrement : ${e}`, "error");
      }
    },
    [doc, settings.backups, writeProject, dropAutosave, notify, refreshTextures],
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

  const saveProject = useCallback(
    async (asNew: boolean) => {
      if (!doc) return;
      let path = doc.projectPath;
      if (!path || asNew) {
        const picked = await saveDialog({
          title: "Enregistrer le projet",
          defaultPath: `${doc.name}.ttsu`,
          filters: [{ name: "Projet TTSU", extensions: ["ttsu"] }],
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
    const path = await saveDialog({
      title: "Exporter une copie PNG",
      defaultPath: `${doc.name}.png`,
      filters: [{ name: "Image PNG", extensions: ["png"] }],
    });
    if (!path) return;
    try {
      await writeTexture(path, await doc.toPng(), settings.backups);
      notify("Copie exportée.");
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
      importFiles(e.dataTransfer.files);
    };
    const paste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])];
      if (files.length) importFiles(files);
    };
    window.addEventListener("dragover", over);
    window.addEventListener("drop", drop);
    window.addEventListener("paste", paste);
    return () => {
      window.removeEventListener("dragover", over);
      window.removeEventListener("drop", drop);
      window.removeEventListener("paste", paste);
    };
  }, [importFiles]);

  // ---------- thème ----------

  const toggleLightDark = useCallback(() => {
    const current = THEMES.find((t) => t.id === settings.theme);
    setSettings({ ...settings, theme: current?.dark ? "light" : "dark" });
  }, [settings, setSettings]);

  // ---------- raccourcis clavier ----------

  const modalOpen = dialog !== null || setupOpen || booting;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || modalOpen) return;
      const k = e.key.toLowerCase();
      if (e.ctrlKey || e.metaKey) {
        if (k === "z" && !e.shiftKey) doc?.undo();
        else if (k === "y" || (k === "z" && e.shiftKey)) doc?.redo();
        else if (k === "s" && e.shiftKey) saveProject(true);
        else if (k === "s" && e.altKey) saveProject(false);
        else if (k === "s") save();
        else if (k === "n") setDialog("new");
        else if (k === "o") openFileDialog();
        else if (k === "i") importRef.current?.click();
        else if (k === "0") setFitSignal((n) => n + 1);
        else if (k === ",") setDialog("settings");
        else if (k === "l" && e.shiftKey) toggleLightDark();
        else return;
        e.preventDefault();
        return;
      }
      const toolHit = TOOLS.find((x) => x.key.toLowerCase() === k);
      if (toolHit) setTool(toolHit.id);
      else if (k === "[") setToolSetting({ size: Math.max(1, Math.round(toolSettings.size / 1.2)) });
      else if (k === "]") setToolSetting({ size: Math.min(400, Math.round(toolSettings.size * 1.2) + 1) });
      else if (k === "x") setToolSetting({ color: toolSettings.color === "#ffffff" ? "#000000" : "#ffffff" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [doc, save, saveProject, openFileDialog, modalOpen, toolSettings, setToolSetting, toggleLightDark]);

  // ---------- panneaux du dock ----------

  const needDoc = (node: React.ReactNode) => (doc ? node : <p className="muted small pad">Ouvre une texture pour utiliser ce panneau.</p>);
  const panels: Record<string, PanelDef> = {
    textures: {
      id: "textures",
      title: "Textures du mod",
      grow: true,
      render: () => (
        <TextureBrowser
          textures={textures}
          loading={loadingTextures}
          activePath={doc?.filePath ?? null}
          onOpen={openTexture}
          onRefresh={refreshTextures}
          onReveal={() => mod && revealItemInDir(mod.texturesDir)}
        />
      ),
    },
    tool: { id: "tool", title: "Outil", render: () => <ToolOptions tool={tool} settings={toolSettings} set={setToolSetting} /> },
    layers: { id: "layers", title: "Calques", render: () => needDoc(doc && <LayersPanel doc={doc} />) },
    colors: { id: "colors", title: "Couleurs du calque", render: () => needDoc(doc && <AdjustPanel doc={doc} value={adjust} set={setAdjust} />) },
    history: { id: "history", title: "Historique", render: () => needDoc(doc && <HistoryPanel doc={doc} />) },
  };

  // ---------- menus ----------

  const menus: Menu[] = [
    {
      label: "Fichier",
      items: [
        { label: "Nouveau projet…", shortcut: "Ctrl+N", onClick: () => setDialog("new") },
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
        { label: "Exporter une copie PNG…", onClick: exportCopy, disabled: !doc },
        { separator: true },
        { label: "Importer une image…", shortcut: "Ctrl+I", onClick: () => importRef.current?.click() },
        { separator: true },
        { label: "Récupérer le travail non enregistré…", onClick: openRecovery },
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
        { label: "Miroir horizontal", onClick: () => doc?.flip("h", true), disabled: !doc },
        { label: "Miroir vertical", onClick: () => doc?.flip("v", true), disabled: !doc },
        { label: "Taille de l'image…", onClick: () => setDialog("resize"), disabled: !doc },
        { label: "Effacer le calque", onClick: () => doc?.clearLayer(), disabled: !doc },
      ],
    },
    {
      label: "Affichage",
      items: [
        { label: "Ajuster à la fenêtre", shortcut: "Ctrl+0", onClick: () => setFitSignal((n) => n + 1), disabled: !doc },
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
          submenu: THEMES.map((t) => ({
            label: t.name,
            checked: settings.theme === t.id,
            onClick: () => setSettings({ ...settings, theme: t.id }),
          })),
        },
        { label: "Basculer clair / sombre", shortcut: "Ctrl+Maj+L", onClick: toggleLightDark },
      ],
    },
    {
      label: "Outils",
      items: [{ label: "Paramètres…", shortcut: "Ctrl+,", onClick: () => setDialog("settings") }],
    },
  ];

  // ---------- rendu ----------

  if (!isDesktop) {
    return (
      <div className="center-screen">
        <h1>TCG Texture Studio Ultimate</h1>
        <p>Lance l'appli Windows pour accéder aux fichiers du jeu.</p>
      </div>
    );
  }

  const isDark = THEMES.find((t) => t.id === settings.theme)?.dark ?? true;

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="logo">◆</span> TTSU
        </div>
        <MenuBar menus={menus} />
        <div className="quick">
          <button disabled={!doc?.canUndo} onClick={() => doc?.undo()} title="Annuler (Ctrl+Z)">↶</button>
          <button disabled={!doc?.canRedo} onClick={() => doc?.redo()} title="Rétablir (Ctrl+Y)">↷</button>
          <button onClick={toggleLightDark} title="Basculer clair / sombre (Ctrl+Maj+L)">{isDark ? "☀" : "☾"}</button>
          <button onClick={() => setDialog("settings")} title="Paramètres (Ctrl+,)">⚙</button>
          <button className="primary" disabled={!doc} onClick={save} title="Ctrl+S">
            Enregistrer dans le mod
          </button>
        </div>
        <input
          ref={importRef}
          type="file"
          accept="image/*,.ttsu"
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

        <Toolbar tool={tool} setTool={setTool} />

        <main className="workspace">
          {doc ? (
            <>
              <div className="doc-tab">
                <strong>{doc.name}</strong>
                {doc.dirty ? " •" : ""}
                {doc.projectPath && <span className="muted small"> · projet : {doc.projectPath}</span>}
                {doc.filePath && <span className="muted small"> · texture : {doc.filePath}</span>}
              </div>
              <CanvasView
                doc={doc}
                tool={tool}
                settings={toolSettings}
                preview={adjust}
                onPickColor={(color) => setToolSetting({ color })}
                fitSignal={fitSignal}
                zoom={zoom}
                setZoom={setZoom}
              />
            </>
          ) : (
            <div className="welcome">
              <h1>Bienvenue dans TCG Texture Studio</h1>
              <p>Choisis une texture dans le panneau « Textures du mod », ouvre un projet, ou glisse une image dans la fenêtre.</p>
              <div className="row gap-s">
                <button className="primary" onClick={() => setDialog("new")}>Nouveau projet</button>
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
                <li>Après l'enregistrement, appuie sur <kbd>F5</kbd> dans le jeu pour recharger les textures.</li>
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
        <SettingsDialog value={settings} onChange={setSettings} onResetLayout={dock.reset} onClose={() => setDialog(null)} />
      )}
      {dialog === "backups" && (
        <BackupsDialog
          notify={notify}
          onClose={() => setDialog(null)}
          onRestored={refreshTextures}
          onOpen={(b) => {
            setDialog(null);
            openPath(b.path);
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

      {booting && settings.splash && <Splash status={bootStatus} leaving={splashLeaving} />}

      <div className="toasts">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`}>
            {t.text}
          </div>
        ))}
      </div>
    </div>
  );
}
