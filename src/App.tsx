import { ask, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import CanvasView from "./components/CanvasView";
import { DEFAULT_MOD_PATH, NewTextureDialog, ResizeDialog, SaveAsDialog, SetupDialog } from "./components/Dialogs";
import LayersPanel from "./components/LayersPanel";
import TextureBrowser from "./components/TextureBrowser";
import { AdjustPanel, HistoryPanel, NEUTRAL, ToolOptions, Toolbar, TOOLS } from "./components/ToolPanel";
import {
  isDesktop,
  joinPath,
  listTextures,
  readFile,
  resolveMod,
  writeTexture,
  type ModInfo,
  type TextureEntry,
} from "./lib/api";
import { bytesToImage, EditorDocument, type Adjustments, type Tool, type ToolSettings } from "./lib/editor";

const STORAGE_KEY = "ttsu.modPath";

const DEFAULT_SETTINGS: ToolSettings = {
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

export default function App() {
  const [modPath, setModPath] = useState(() => localStorage.getItem(STORAGE_KEY) ?? "");
  const [mod, setMod] = useState<ModInfo | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const [setupError, setSetupError] = useState<string | null>(null);

  const [textures, setTextures] = useState<TextureEntry[]>([]);
  const [loadingTextures, setLoadingTextures] = useState(false);

  const [doc, setDoc] = useState<EditorDocument | null>(null);
  const [, rerender] = useReducer((x: number) => x + 1, 0);
  const [tool, setTool] = useState<Tool>("brush");
  const [settings, setSettings] = useState<ToolSettings>(DEFAULT_SETTINGS);
  const [adjust, setAdjust] = useState<Adjustments>(NEUTRAL);
  const [zoom, setZoom] = useState(1);
  const [fitSignal, setFitSignal] = useState(0);

  const [dialog, setDialog] = useState<null | "new" | "saveAs" | "resize">(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const importRef = useRef<HTMLInputElement>(null);

  const notify = useCallback((text: string, kind: Toast["kind"] = "ok") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === "error" ? 7000 : 3500);
  }, []);

  const setSetting = useCallback((patch: Partial<ToolSettings>) => setSettings((s) => ({ ...s, ...patch })), []);

  // ---------- mod et liste des textures ----------

  const connectMod = useCallback(async (path: string) => {
    try {
      const info = await resolveMod(path);
      setMod(info);
      setModPath(info.modDir);
      localStorage.setItem(STORAGE_KEY, info.modDir);
      setSetupOpen(false);
      setSetupError(null);
    } catch (e) {
      setSetupError(String(e));
      setSetupOpen(true);
    }
  }, []);

  useEffect(() => {
    if (!isDesktop) return;
    connectMod(modPath || DEFAULT_MOD_PATH);
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  // ---------- document ----------

  useEffect(() => {
    if (!doc) return;
    return doc.subscribe(rerender);
  }, [doc]);

  const confirmDiscard = useCallback(async () => {
    if (!doc?.dirty) return true;
    return ask(`« ${doc.name} » a des modifications non enregistrées. Les abandonner ?`, {
      title: "Modifications non enregistrées",
      kind: "warning",
      okLabel: "Abandonner",
      cancelLabel: "Garder",
    });
  }, [doc]);

  const openTexture = useCallback(
    async (t: TextureEntry) => {
      if (doc?.filePath === t.path) return;
      if (!(await confirmDiscard())) return;
      try {
        const img = await bytesToImage(await readFile(t.path));
        const d = EditorDocument.fromImage(img, t.name);
        d.filePath = t.path;
        setDoc(d);
        setAdjust(NEUTRAL);
      } catch (e) {
        notify(`Impossible d'ouvrir ${t.relPath} : ${e}`, "error");
      }
    },
    [doc, confirmDiscard, notify],
  );

  const createTexture = useCallback(
    async (o: { name: string; width: number; height: number; background: string | null }) => {
      if (!(await confirmDiscard())) return;
      setDoc(EditorDocument.blank(o.width, o.height, o.name, o.background));
      setAdjust(NEUTRAL);
      setDialog(null);
    },
    [confirmDiscard],
  );

  const writeTo = useCallback(
    async (path: string) => {
      if (!doc) return;
      try {
        const backup = await writeTexture(path, await doc.toPng());
        doc.markSaved(path);
        notify(
          backup
            ? "Enregistré. L'ancienne version est sauvegardée. Appuie sur F5 dans le jeu pour voir le résultat."
            : "Enregistré dans le mod. Appuie sur F5 dans le jeu pour voir le résultat.",
        );
        refreshTextures();
      } catch (e) {
        notify(`Échec de l'enregistrement : ${e}`, "error");
      }
    },
    [doc, notify, refreshTextures],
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

  const exportCopy = useCallback(async () => {
    if (!doc) return;
    const path = await saveDialog({
      title: "Exporter une copie PNG",
      defaultPath: `${doc.name}.png`,
      filters: [{ name: "Image PNG", extensions: ["png"] }],
    });
    if (!path) return;
    try {
      await writeTexture(path, await doc.toPng());
      notify("Copie exportée.");
    } catch (e) {
      notify(`Échec de l'export : ${e}`, "error");
    }
  }, [doc, notify]);

  const importFiles = useCallback(
    async (files: FileList | File[]) => {
      const list = [...files].filter((f) => f.type.startsWith("image/"));
      if (!list.length) return;
      let target = doc;
      for (const file of list) {
        try {
          const img = await createImageBitmap(file);
          const name = file.name.replace(/\.[^.]+$/, "");
          if (!target) {
            target = EditorDocument.fromImage(img, name);
            setDoc(target);
          } else {
            target.importImage(img, name);
          }
        } catch {
          notify(`Image illisible : ${file.name}`, "error");
        }
      }
    },
    [doc, notify],
  );

  // Glisser-déposer d'images depuis l'Explorateur.
  useEffect(() => {
    const over = (e: DragEvent) => e.preventDefault();
    const drop = (e: DragEvent) => {
      e.preventDefault();
      if (e.dataTransfer?.files.length) importFiles(e.dataTransfer.files);
    };
    window.addEventListener("dragover", over);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragover", over);
      window.removeEventListener("drop", drop);
    };
  }, [importFiles]);

  // Coller une image depuis le presse-papiers.
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])];
      if (files.length) importFiles(files);
    };
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  }, [importFiles]);

  // ---------- raccourcis clavier ----------

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || dialog || setupOpen) return;
      const k = e.key.toLowerCase();
      if (e.ctrlKey || e.metaKey) {
        if (k === "z" && !e.shiftKey) doc?.undo();
        else if (k === "y" || (k === "z" && e.shiftKey)) doc?.redo();
        else if (k === "s" && e.shiftKey) doc && setDialog("saveAs");
        else if (k === "s") save();
        else if (k === "n") setDialog("new");
        else if (k === "o") importRef.current?.click();
        else if (k === "0") setFitSignal((n) => n + 1);
        else return;
        e.preventDefault();
        return;
      }
      const toolHit = TOOLS.find((x) => x.key.toLowerCase() === k);
      if (toolHit) setTool(toolHit.id);
      else if (k === "[") setSetting({ size: Math.max(1, Math.round(settings.size / 1.2)) });
      else if (k === "]") setSetting({ size: Math.min(400, Math.round(settings.size * 1.2) + 1) });
      else if (k === "x") setSetting({ color: settings.color === "#ffffff" ? "#000000" : "#ffffff" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [doc, save, dialog, setupOpen, settings, setSetting]);

  // ---------- rendu ----------

  if (!isDesktop) {
    return (
      <div className="center-screen">
        <h1>TCG Texture Studio Ultimate</h1>
        <p>Lance l'appli Windows pour accéder aux fichiers du jeu.</p>
      </div>
    );
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="logo">◆</span> TCG Texture Studio <span className="tag">Ultimate</span>
        </div>
        <div className="menu">
          <button onClick={() => setDialog("new")} title="Ctrl+N">Nouvelle texture</button>
          <button onClick={() => importRef.current?.click()} title="Ctrl+O, ou glisse une image dans la fenêtre">
            Importer une image
          </button>
          <span className="sep" />
          <button disabled={!doc} onClick={() => doc?.undo()} title="Ctrl+Z">↶</button>
          <button disabled={!doc} onClick={() => doc?.redo()} title="Ctrl+Y">↷</button>
          <span className="sep" />
          <button disabled={!doc} onClick={() => doc?.flip("h", true)} title="Miroir horizontal">⇋</button>
          <button disabled={!doc} onClick={() => doc?.flip("v", true)} title="Miroir vertical">⇵</button>
          <button disabled={!doc} onClick={() => setDialog("resize")}>Taille…</button>
          <button disabled={!doc} onClick={() => setFitSignal((n) => n + 1)} title="Ctrl+0">Ajuster</button>
          <span className="sep" />
          <button disabled={!doc} onClick={exportCopy}>Exporter une copie…</button>
          <button disabled={!doc} onClick={() => setDialog("saveAs")} title="Ctrl+Maj+S">Enregistrer sous…</button>
          <button className="primary" disabled={!doc} onClick={save} title="Ctrl+S">
            Enregistrer dans le mod
          </button>
        </div>
        <input
          ref={importRef}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files) importFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </header>

      <div className="main">
        <TextureBrowser
          textures={textures}
          loading={loadingTextures}
          activePath={doc?.filePath ?? null}
          onOpen={openTexture}
          onRefresh={refreshTextures}
          onReveal={() => mod && revealItemInDir(mod.texturesDir)}
        />

        <Toolbar tool={tool} setTool={setTool} />

        <main className="workspace">
          {doc ? (
            <>
              <div className="doc-tab">
                {doc.name}
                {doc.dirty ? " •" : ""}
                {doc.filePath && <span className="muted small"> · {doc.filePath}</span>}
              </div>
              <CanvasView
                doc={doc}
                tool={tool}
                settings={settings}
                preview={adjust}
                onPickColor={(color) => setSetting({ color })}
                fitSignal={fitSignal}
                zoom={zoom}
                setZoom={setZoom}
              />
            </>
          ) : (
            <div className="welcome">
              <h1>Bienvenue dans TCG Texture Studio</h1>
              <p>Choisis une texture à gauche, crée-en une nouvelle, ou glisse une image dans la fenêtre.</p>
              <div className="row gap-s">
                <button className="primary" onClick={() => setDialog("new")}>Nouvelle texture</button>
                <button onClick={() => importRef.current?.click()}>Importer une image</button>
              </div>
              <ul className="tips muted small">
                <li>Le nom du fichier doit être celui de l'asset du jeu (ex. <code>T_PaperBagAlbedoClosed</code>).</li>
                <li>Après l'enregistrement, appuie sur <kbd>F5</kbd> dans le jeu pour recharger les textures.</li>
                <li>Raccourcis : B pinceau, E gomme, G remplissage, I pipette, T texte, V déplacer, [ ] taille, Espace + glisser pour bouger la vue.</li>
              </ul>
            </div>
          )}
        </main>

        <aside className="panel inspector">
          {doc ? (
            <>
              <ToolOptions tool={tool} settings={settings} set={setSetting} />
              <LayersPanel doc={doc} />
              <AdjustPanel doc={doc} value={adjust} set={setAdjust} />
              <HistoryPanel doc={doc} />
            </>
          ) : (
            <p className="muted small pad">Ouvre une texture pour afficher les outils.</p>
          )}
        </aside>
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
        {doc && <span>Calque : {doc.active?.name}</span>}
      </footer>

      {setupOpen && (
        <SetupDialog
          initial={modPath}
          error={setupError}
          onSubmit={connectMod}
          onClose={mod ? () => setSetupOpen(false) : undefined}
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
