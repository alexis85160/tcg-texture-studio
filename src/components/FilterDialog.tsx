import { Cpu, RotateCcw, Zap } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ENGINE_LABEL, runFilter, type Engine } from "../lib/compute";
import { t } from "../lib/i18n";
import { filterDefaults, type FilterDef, type FilterParams } from "../lib/kernels";
import { Modal } from "./Dialogs";

const PREFS = "ttsu.filters";

/**
 * Phase 14 : filtre lourd avec aperçu en taille réelle. Le calcul passe par la
 * carte graphique (WebGPU) ou, à défaut, par un worker : l'interface ne fige pas.
 */
export function FilterDialog({
  filter,
  source,
  onApply,
  onClose,
}: {
  filter: FilterDef;
  /** Pixels du calque actif. */
  source: ImageData;
  onApply: (params: FilterParams) => Promise<void>;
  onClose: () => void;
}) {
  const [params, setParams] = useState<FilterParams>(() => {
    try {
      return { ...filterDefaults(filter), ...(JSON.parse(localStorage.getItem(PREFS) ?? "{}")[filter.id] ?? {}) };
    } catch {
      return filterDefaults(filter);
    }
  });
  const [busy, setBusy] = useState(false);
  const [computing, setComputing] = useState(false);
  const [split, setSplit] = useState(false);
  const [stat, setStat] = useState<{ engine: Engine; ms: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let live = true;
    const tm = setTimeout(async () => {
      setComputing(true);
      try {
        const r = await runFilter(source, filter.id, params);
        if (!live || !canvas.current) return;
        const c = canvas.current;
        c.width = r.image.width;
        c.height = r.image.height;
        const g = c.getContext("2d")!;
        g.putImageData(r.image, 0, 0);
        if (split) {
          const half = Math.floor(source.width / 2);
          g.putImageData(source, 0, 0, 0, 0, half, source.height);
          g.fillStyle = "rgba(255,255,255,0.85)";
          g.fillRect(half, 0, Math.max(1, source.width / 400), source.height);
        }
        setStat({ engine: r.engine, ms: r.ms });
        setError(null);
      } catch (e) {
        if (live) setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (live) setComputing(false);
      }
    }, 90);
    return () => {
      live = false;
      clearTimeout(tm);
    };
  }, [source, filter, params, split]);

  const apply = async () => {
    setBusy(true);
    try {
      const all = JSON.parse(localStorage.getItem(PREFS) ?? "{}");
      localStorage.setItem(PREFS, JSON.stringify({ ...all, [filter.id]: params }));
    } catch {
      /* préférences facultatives */
    }
    try {
      await onApply(params);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <Modal title={filter.name} onClose={busy ? undefined : onClose}>
      <div className="muted small">{filter.desc}</div>
      <div className="plugin-preview checker filter-preview">
        <canvas ref={canvas} />
      </div>
      <div className="filter-stat muted small">
        {stat?.engine === "gpu" ? <Zap size={13} /> : <Cpu size={13} />}{" "}
        {computing ? <span>Calcul…</span> : stat ? <span data-no-i18n>{t("Calculé par : {0}, {1} ms", t(ENGINE_LABEL[stat.engine]), Math.round(stat.ms))}</span> : null}
      </div>
      <label className="check">
        <input type="checkbox" checked={split} onChange={(e) => setSplit(e.target.checked)} /> Avant / après (moitié gauche : original)
      </label>
      {filter.params.map((p) => (
        <label key={p.key} className="slider">
          <span>
            {p.name} <b data-no-i18n>{params[p.key]}{p.unit ? ` ${p.unit}` : ""}</b>
          </span>
          <input type="range" min={p.min} max={p.max} step={p.step ?? 1} value={params[p.key]} onChange={(e) => setParams({ ...params, [p.key]: Number(e.target.value) })} />
        </label>
      ))}
      {error && <div className="plugin-error">{error}</div>}
      <div className="modal-actions">
        <button onClick={() => setParams(filterDefaults(filter))}>
          <RotateCcw size={14} /> Valeurs par défaut
        </button>
        <span className="grow" />
        <button onClick={onClose} disabled={busy}>
          Annuler
        </button>
        <button className="primary" disabled={busy} onClick={apply}>
          {busy ? "Application…" : "Appliquer"}
        </button>
      </div>
    </Modal>
  );
}
