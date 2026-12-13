// Remplacement automatique : un « dossier de dépôt » surveillé. Chaque image qui y apparaît
// (ou y est modifiée) et qui porte le nom d'une texture du jeu est convertie en PNG, mise à la
// taille du jeu si demandé, passée dans une macro au choix, puis écrite dans le mod.

import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { FolderOpen, Inbox } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { checkTextureName, joinPath, listFiles, readFile, writeTexture, type FileEntry, type TextureEntry } from "../lib/api";
import { EditorDocument } from "../lib/editor";
import { IMAGE_EXT, loadImage } from "../lib/formats";
import { t, tr } from "../lib/i18n";
import { runMacro, type Macro, type MacroContext } from "../lib/macros";
import type { Settings } from "../lib/settings";
import { Modal } from "./Dialogs";

const SEEN_KEY = "ttsu.dropSeen";
const LOG_KEY = "ttsu.dropLog";

export interface DropLogEntry {
  time: number;
  file: string;
  ok: boolean;
  text: string;
}

const loadSeen = (): Record<string, number> => {
  try {
    return JSON.parse(localStorage.getItem(SEEN_KEY) ?? "{}");
  } catch {
    return {};
  }
};
export const loadDropLog = (): DropLogEntry[] => {
  try {
    return JSON.parse(localStorage.getItem(LOG_KEY) ?? "[]");
  } catch {
    return [];
  }
};

async function listImages(dir: string): Promise<FileEntry[]> {
  const out: FileEntry[] = [];
  for (const e of IMAGE_EXT.filter((x) => x !== "svg" && x !== "ico")) out.push(...(await listFiles(dir, e)));
  return out;
}

/** Surveille le dossier de dépôt tant que le remplacement automatique est actif. */
export function useAutoReplace({
  settings,
  texturesDir,
  textures,
  gameRoot,
  macros,
  macroCtx,
  onWritten,
  notify,
}: {
  settings: Settings;
  texturesDir: string | null;
  textures: TextureEntry[];
  gameRoot: string | null;
  macros: Macro[];
  macroCtx: MacroContext;
  onWritten: (count: number) => void;
  notify: (text: string, kind?: "ok" | "error" | "warn") => void;
}) {
  const [log, setLog] = useState<DropLogEntry[]>(loadDropLog);
  const busy = useRef(false);
  const live = useRef({ textures, macros, macroCtx, settings, gameRoot, onWritten, notify });
  live.current = { textures, macros, macroCtx, settings, gameRoot, onWritten, notify };

  const push = useCallback((e: DropLogEntry) => {
    setLog((l) => {
      const next = [e, ...l].slice(0, 40);
      localStorage.setItem(LOG_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  /** Marque les fichiers déjà présents comme traités (on ne prend que les nouveaux). */
  const markExisting = useCallback(async (dir: string) => {
    const seen: Record<string, number> = {};
    for (const f of await listImages(dir)) seen[f.path] = f.modified;
    localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
  }, []);

  const scan = useCallback(
    async (force = false) => {
      const { settings: s, textures: tx, macros: ms, macroCtx: ctx, gameRoot: root, onWritten: written, notify: say } = live.current;
      const dir = s.dropFolder;
      if (!dir || !texturesDir || busy.current) return;
      busy.current = true;
      try {
        const seen = force ? {} : loadSeen();
        const files = await listImages(dir);
        const todo = files.filter((f) => seen[f.path] !== f.modified);
        let count = 0;
        for (const f of todo) {
          seen[f.path] = f.modified;
          const name = f.name;
          try {
            const inMod = tx.find((x) => x.name.toLowerCase() === name.toLowerCase());
            let dest = inMod?.path ?? null;
            let size: [number, number] | null = null;
            if (root) {
              const check = await checkTextureName(root, name).catch(() => null);
              if (check?.known) {
                size = check.originalSize;
                if (!dest) dest = joinPath(texturesDir, `${(check.original ?? name).split(/[\\/]/).pop()!.replace(/\.[^.]+$/, "")}.png`);
              }
            }
            if (!dest) {
              push({ time: Date.now(), file: name, ok: false, text: t("ignorée : aucune texture du jeu ne s'appelle « {0} »", name) });
              continue;
            }
            const img = await loadImage(await readFile(f.path), f.path);
            const d = EditorDocument.fromLayers(img.width, img.height, name, img.layers);
            if (s.dropFitSize !== false && size && (d.width !== size[0] || d.height !== size[1])) d.resize(size[0], size[1]);
            const macro = s.dropMacro ? ms.find((m) => m.id === s.dropMacro) : null;
            if (macro) await runMacro(d, macro, ctx);
            await writeTexture(dest, await d.toPng(), s.backups);
            count++;
            push({
              time: Date.now(),
              file: name,
              ok: true,
              text: t("→ {0}{1}", dest.split(/[\\/]/).pop()!, macro ? ` · ${macro.name}` : ""),
            });
          } catch (e) {
            push({ time: Date.now(), file: name, ok: false, text: e instanceof Error ? e.message : String(e) });
          }
        }
        localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
        if (count) {
          say(t("Remplacement automatique : {0} texture(s) mise(s) dans le mod.", count));
          written(count);
        }
      } catch (e) {
        live.current.notify(t("Dossier de dépôt illisible : {0}", e instanceof Error ? e.message : String(e)), "error");
      } finally {
        busy.current = false;
      }
    },
    [texturesDir, push],
  );

  const active = !!settings.dropEnabled && !!settings.dropFolder && !!texturesDir;
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => scan(), 2500);
    return () => window.clearInterval(id);
  }, [active, scan]);

  return { log, active, scan, markExisting, clearLog: () => (setLog([]), localStorage.removeItem(LOG_KEY)) };
}

export function AutoReplaceDialog({
  settings,
  setSettings,
  macros,
  log,
  onScanAll,
  onMarkExisting,
  onClearLog,
  onClose,
}: {
  settings: Settings;
  setSettings: (s: Settings) => void;
  macros: Macro[];
  log: DropLogEntry[];
  onScanAll: () => void;
  onMarkExisting: (dir: string) => Promise<void>;
  onClearLog: () => void;
  onClose: () => void;
}) {
  const set = (p: Partial<Settings>) => setSettings({ ...settings, ...p });
  const pick = async () => {
    const d = await openDialog({ directory: true, title: tr("Dossier de dépôt") });
    if (typeof d !== "string") return;
    await onMarkExisting(d);
    set({ dropFolder: d });
  };
  const toggle = async (on: boolean) => {
    if (on && settings.dropFolder) await onMarkExisting(settings.dropFolder);
    set({ dropEnabled: on });
  };

  return (
    <Modal title="Remplacement automatique" onClose={onClose} wide>
      <p className="muted">
        Choisis un dossier de dépôt. Dès qu'une image y est enregistrée (depuis Photoshop, Krita, GIMP…) avec le nom d'une texture du jeu, elle est
        convertie en PNG et mise dans le mod. L'ancienne version va dans les sauvegardes.
      </p>
      <div className="set-line">
        <div className="set-text">
          <span className="set-label">Dossier de dépôt</span>
          <small className="set-hint" data-no-i18n>
            {settings.dropFolder || tr("Aucun dossier choisi")}
          </small>
        </div>
        <div className="set-control">
          {settings.dropFolder && (
            <button className="icon-btn" title="Ouvrir le dossier" onClick={() => revealItemInDir(settings.dropFolder!)}>
              <FolderOpen size={14} />
            </button>
          )}
          <button onClick={pick}>Choisir…</button>
        </div>
      </div>
      <div className="set-line">
        <div className="set-text">
          <span className="set-label">Surveiller le dossier</span>
          <small className="set-hint">Seuls les fichiers ajoutés ou modifiés après l'activation sont pris.</small>
        </div>
        <div className="set-control">
          <button
            role="switch"
            aria-checked={!!settings.dropEnabled}
            disabled={!settings.dropFolder}
            className={`toggle ${settings.dropEnabled ? "on" : ""}`}
            onClick={() => toggle(!settings.dropEnabled)}
          >
            <span />
          </button>
        </div>
      </div>
      <div className="set-line">
        <div className="set-text">
          <span className="set-label">Mettre à la taille du jeu</span>
          <small className="set-hint">Redimensionne l'image à la taille de la texture d'origine.</small>
        </div>
        <div className="set-control">
          <button role="switch" aria-checked={settings.dropFitSize !== false} className={`toggle ${settings.dropFitSize !== false ? "on" : ""}`} onClick={() => set({ dropFitSize: settings.dropFitSize === false })}>
            <span />
          </button>
        </div>
      </div>
      <div className="set-line">
        <div className="set-text">
          <span className="set-label">Macro à appliquer</span>
          <small className="set-hint">Optionnel : rejouée sur chaque image avant l'écriture.</small>
        </div>
        <div className="set-control">
          <select value={settings.dropMacro ?? ""} onChange={(e) => set({ dropMacro: e.target.value || undefined })}>
            <option value="">Aucune</option>
            {macros.map((m) => (
              <option key={m.id} value={m.id} data-no-i18n>
                {m.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="drop-log">
        <div className="row gap-s">
          <b className="grow">Derniers remplacements</b>
          {log.length > 0 && <button onClick={onClearLog}>Vider</button>}
        </div>
        {log.length ? (
          <ul>
            {log.map((e, i) => (
              <li key={i} className={e.ok ? "ok" : "bad"}>
                <span className="muted">{new Date(e.time).toLocaleTimeString()}</span> <b data-no-i18n>{e.file}</b> {e.text}
              </li>
            ))}
          </ul>
        ) : (
          <div className="batch-empty muted small">
            <Inbox size={24} />
            Rien pour l'instant.
          </div>
        )}
      </div>
      <div className="modal-actions">
        <button disabled={!settings.dropFolder} onClick={onScanAll} title="Traite toutes les images du dossier, même celles déjà présentes">
          Traiter tout le dossier maintenant
        </button>
        <span className="grow" />
        <button className="primary" onClick={onClose}>
          Fermer
        </button>
      </div>
    </Modal>
  );
}
