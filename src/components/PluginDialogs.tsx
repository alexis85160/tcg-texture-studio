// Gestionnaire de plugins et fenêtre des filtres de plugins (réglages + aperçu).

import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { AlertTriangle, CheckCircle2, Code2, FolderOpen, Plus, Power, RotateCcw, Terminal } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { defaultParams, type PluginAction, type PluginHost, type PluginInfo } from "../lib/plugins";
import { Modal } from "./Dialogs";

export function PluginManagerDialog({
  host,
  onReload,
  onCreate,
  onClose,
}: {
  host: PluginHost;
  onReload: () => void;
  onCreate: (name: string) => void;
  onClose: () => void;
}) {
  const [, force] = useState(0);
  useEffect(() => host.subscribe(() => force((n) => n + 1)), [host]);
  const [newName, setNewName] = useState("");
  const [logsFor, setLogsFor] = useState<string | null>(null);
  const list = host.plugins;

  const toggle = (p: PluginInfo) => {
    host.setEnabled(p.manifest.id, !p.enabled);
    onReload();
  };

  return (
    <Modal title="Plugins" onClose={onClose} wide>
      <p className="muted">
        Les plugins ajoutent des filtres et des commandes au menu Plugins. Ils sont écrits en JavaScript et tournent à part, sans accès à tes fichiers ni à
        Internet.
      </p>
      <div className="plugin-list">
        {list.length === 0 && <p className="muted">Aucun plugin installé.</p>}
        {list.map((p) => (
          <div key={p.dir} className={`plugin-row ${p.status}`}>
            <div className="plugin-icon">
              {p.status === "error" ? <AlertTriangle size={18} /> : p.status === "ready" ? <CheckCircle2 size={18} /> : <Power size={18} />}
            </div>
            <div className="grow plugin-main">
              <div className="plugin-title">
                <b data-no-i18n>{p.manifest.name}</b>
                {p.manifest.version && <span className="muted" data-no-i18n>v{p.manifest.version}</span>}
                {p.manifest.author && <span className="muted" data-no-i18n>· {p.manifest.author}</span>}
              </div>
              {p.manifest.description && (
                <div className="muted small" data-no-i18n>
                  {p.manifest.description}
                </div>
              )}
              {p.status === "error" && <div className="plugin-error">{p.error}</div>}
              {p.status === "ready" && (
                <div className="plugin-actions" data-no-i18n>
                  {p.actions.map((a) => (
                    <span key={a.key} className={`chip-mini ${a.kind}`} data-i18n-ok>
                      {a.label}
                    </span>
                  ))}
                </div>
              )}
              {logsFor === p.manifest.id && (
                <pre className="plugin-logs" data-no-i18n>
                  {p.logs.length ? p.logs.join("\n") : "—"}
                </pre>
              )}
            </div>
            <div className="plugin-buttons">
              <button className="icon-btn" title="Journal du plugin" onClick={() => setLogsFor(logsFor === p.manifest.id ? null : p.manifest.id)}>
                <Terminal size={14} />
              </button>
              <button className="icon-btn" title="Ouvrir le dossier du plugin" onClick={() => revealItemInDir(p.dir)}>
                <FolderOpen size={14} />
              </button>
              <button
                role="switch"
                aria-checked={p.enabled}
                className={`toggle ${p.enabled ? "on" : ""}`}
                title={p.enabled ? "Désactiver" : "Activer"}
                onClick={() => toggle(p)}
              >
                <span />
              </button>
            </div>
          </div>
        ))}
      </div>
      <div className="row gap-s wrap plugin-new">
        <input placeholder="Nom du nouveau plugin" value={newName} onChange={(e) => setNewName(e.target.value)} />
        <button disabled={!newName.trim()} onClick={() => (onCreate(newName.trim()), setNewName(""))}>
          <Plus size={14} /> Créer un plugin
        </button>
      </div>
      <div className="modal-actions">
        {host.dir && (
          <button onClick={() => revealItemInDir(host.dir!)}>
            <FolderOpen size={14} /> Dossier des plugins
          </button>
        )}
        <button onClick={onReload}>
          <RotateCcw size={14} /> Recharger
        </button>
        <span className="grow" />
        <button className="primary" onClick={onClose}>
          Fermer
        </button>
      </div>
    </Modal>
  );
}

const PREVIEW = 320;

/** Réglages d'un filtre de plugin avec aperçu en direct sur une copie réduite du calque. */
export function PluginFilterDialog({
  host,
  action,
  source,
  onApply,
  onClose,
}: {
  host: PluginHost;
  action: PluginAction;
  /** Pixels du calque actif. */
  source: ImageData;
  onApply: (result: ImageData, params: Record<string, unknown>) => void;
  onClose: () => void;
}) {
  const [params, setParams] = useState<Record<string, unknown>>(() => defaultParams(action.params));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [split, setSplit] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);

  // Copie réduite pour l'aperçu.
  const small = useMemo(() => {
    const k = Math.min(1, PREVIEW / Math.max(source.width, source.height));
    const w = Math.max(1, Math.round(source.width * k));
    const h = Math.max(1, Math.round(source.height * k));
    const full = new OffscreenCanvas(source.width, source.height);
    full.getContext("2d")!.putImageData(source, 0, 0);
    const c = new OffscreenCanvas(w, h);
    const g = c.getContext("2d")!;
    g.imageSmoothingQuality = "high";
    g.drawImage(full, 0, 0, w, h);
    return g.getImageData(0, 0, w, h);
  }, [source]);

  useEffect(() => {
    let live = true;
    const t = setTimeout(async () => {
      try {
        const out = await host.runFilter(action, small, params);
        if (!live || !canvas.current) return;
        const c = canvas.current;
        c.width = out.width;
        c.height = out.height;
        const g = c.getContext("2d")!;
        g.putImageData(out, 0, 0);
        if (split) {
          const half = new OffscreenCanvas(small.width, small.height);
          half.getContext("2d")!.putImageData(small, 0, 0);
          g.drawImage(half, 0, 0, Math.floor(small.width / 2), small.height, 0, 0, Math.floor(small.width / 2), small.height);
          g.fillStyle = "rgba(255,255,255,0.85)";
          g.fillRect(Math.floor(small.width / 2), 0, 1, small.height);
        }
        setError(null);
      } catch (e) {
        if (live) setError(e instanceof Error ? e.message : String(e));
      }
    }, 120);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [host, action, small, params, split]);

  const apply = async () => {
    setBusy(true);
    try {
      onApply(await host.runFilter(action, source, params), params);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <Modal title={action.label} onClose={onClose}>
      <div className="muted small plugin-from">
        <Code2 size={13} /> <span data-no-i18n>{action.pluginName}</span>
        {action.description && <span data-no-i18n>· {action.description}</span>}
      </div>
      <div className="plugin-preview checker">
        <canvas ref={canvas} />
      </div>
      <label className="check">
        <input type="checkbox" checked={split} onChange={(e) => setSplit(e.target.checked)} /> Avant / après (moitié gauche : original)
      </label>
      {(action.params ?? []).map((p) => (
        <label key={p.id} className={p.type === "checkbox" ? "check" : p.type === "range" ? "slider" : "field"}>
          {p.type === "checkbox" ? (
            <>
              <input type="checkbox" checked={!!params[p.id]} onChange={(e) => setParams({ ...params, [p.id]: e.target.checked })} />{" "}
              <span>{p.label}</span>
            </>
          ) : (
            <>
              <span>
                {p.label}
                {p.type === "range" ? ` ${params[p.id]}` : ""}
              </span>
              {p.type === "range" && (
                <input
                  type="range"
                  min={p.min ?? 0}
                  max={p.max ?? 100}
                  step={p.step ?? 1}
                  value={Number(params[p.id])}
                  onChange={(e) => setParams({ ...params, [p.id]: Number(e.target.value) })}
                />
              )}
              {p.type === "color" && <input type="color" value={String(params[p.id])} onChange={(e) => setParams({ ...params, [p.id]: e.target.value })} />}
              {p.type === "select" && (
                <select value={String(params[p.id])} onChange={(e) => setParams({ ...params, [p.id]: e.target.value })} data-no-i18n>
                  {(p.options ?? []).map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              )}
            </>
          )}
        </label>
      ))}
      {error && <div className="plugin-error">{error}</div>}
      <div className="modal-actions">
        <button onClick={() => setParams(defaultParams(action.params))}>
          <RotateCcw size={14} /> Valeurs par défaut
        </button>
        <span className="grow" />
        <button onClick={onClose}>Annuler</button>
        <button className="primary" disabled={busy} onClick={apply}>
          {busy ? "Application…" : "Appliquer"}
        </button>
      </div>
    </Modal>
  );
}
