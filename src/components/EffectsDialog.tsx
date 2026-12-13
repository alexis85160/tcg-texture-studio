import { Dices, Eye, Sparkles } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { EditorDocument } from "../lib/editor";
import { defaults, EFFECTS, GROUPS, preview, runIn, type Effect, type Group, type ParamValue } from "../lib/effects";
import { Modal } from "./Dialogs";

const PREFS = "ttsu.effects";

function scaled(src: HTMLCanvasElement, max: number) {
  const k = Math.min(1, max / Math.max(src.width, src.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(src.width * k));
  c.height = Math.max(1, Math.round(src.height * k));
  const g = c.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  g.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

/** Vignette d'un effet, calculée après les autres pour ne pas figer l'interface. */
function EffectThumb({ src, effect, order }: { src: HTMLCanvasElement; effect: Effect; order: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const id = setTimeout(() => {
      if (ref.current) preview(src, effect, defaults(effect), 7, ref.current);
    }, 30 + order * 25);
    return () => clearTimeout(id);
  }, [src, effect, order]);
  return <canvas ref={ref} className="checker" />;
}

/** Phase 7 : effets en 1 clic. */
export function EffectsDialog({
  doc,
  initial,
  notify,
  onClose,
}: {
  doc: EditorDocument;
  initial?: string;
  notify: (text: string, kind?: "ok" | "error" | "warn") => void;
  onClose: () => void;
}) {
  const saved = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem(PREFS) ?? "{}") as { id?: string; params?: Record<string, Record<string, ParamValue>> };
    } catch {
      return {};
    }
  }, []);
  const [id, setId] = useState(initial ?? saved.id ?? "holo");
  const effect = EFFECTS.find((e) => e.id === id) ?? EFFECTS[0];
  const [group, setGroup] = useState<Group>(effect.group);
  const [params, setParams] = useState<Record<string, ParamValue>>(() => ({ ...defaults(effect), ...(saved.params?.[effect.id] ?? {}) }));
  const [seed, setSeed] = useState(7);
  const [source, setSource] = useState<"visible" | "layer">("visible");
  const [peek, setPeek] = useState(false);
  const [busy, setBusy] = useState(false);
  const big = useRef<HTMLCanvasElement>(null);
  const memo = useRef(saved.params ?? {});

  const src = useMemo(() => {
    const a = doc.active;
    if (source === "layer" && a?.type === "layer") {
      const c = document.createElement("canvas");
      c.width = doc.width;
      c.height = doc.height;
      c.getContext("2d")!.drawImage(a.canvas, 0, 0);
      return c;
    }
    return doc.flatten();
  }, [doc, source]);
  const small = useMemo(() => scaled(src, 520), [src]);
  // Zone touchée (sélection ou face) : l'effet est calculé à sa mesure.
  const bounds = useMemo(() => doc.selectionBounds(), [doc]);
  const smallBox = useMemo(() => {
    if (!bounds) return null;
    const k = small.width / doc.width;
    return { x: Math.floor(bounds.x * k), y: Math.floor(bounds.y * k), w: Math.max(1, Math.ceil(bounds.w * k)), h: Math.max(1, Math.ceil(bounds.h * k)) };
  }, [bounds, small, doc]);
  const tiny = useMemo(() => scaled(src, 110), [src]);

  const choose = (e: Effect) => {
    memo.current[effect.id] = params;
    setId(e.id);
    setParams({ ...defaults(e), ...(memo.current[e.id] ?? {}) });
  };

  // Aperçu (légèrement différé pendant qu'on glisse un curseur).
  useEffect(() => {
    const t = setTimeout(() => {
      const c = big.current;
      if (!c) return;
      if (peek) {
        c.width = small.width;
        c.height = small.height;
        const g = c.getContext("2d")!;
        g.clearRect(0, 0, c.width, c.height);
        g.drawImage(small, 0, 0);
      } else preview(small, effect, params, seed, c, smallBox);
      // Zone qui sera touchée : la sélection (ou la face choisie).
      if (doc.selection && !peek) {
        const g = c.getContext("2d")!;
        const m = document.createElement("canvas");
        m.width = c.width;
        m.height = c.height;
        const mg = m.getContext("2d")!;
        mg.drawImage(small, 0, 0);
        mg.globalCompositeOperation = "destination-out";
        mg.drawImage(doc.selection, 0, 0, c.width, c.height);
        g.drawImage(m, 0, 0);
      }
    }, 40);
    return () => clearTimeout(t);
  }, [small, effect, params, seed, peek, doc, smallBox]);

  const apply = () => {
    setBusy(true);
    localStorage.setItem(PREFS, JSON.stringify({ id: effect.id, params: { ...memo.current, [effect.id]: params } }));
    // On laisse l'interface afficher « En cours » avant le calcul.
    setTimeout(() => {
      try {
        const o = runIn(src, bounds, effect, params, seed);
        const sel = doc.selection;
        doc.addLayerWith(
          `Effet · ${effect.name}`,
          (g) => {
            g.drawImage(o.canvas, o.box.x, o.box.y);
            if (sel) {
              g.globalCompositeOperation = "destination-in";
              g.drawImage(sel, 0, 0);
              g.globalCompositeOperation = "source-over";
            }
          },
          `Effet ${effect.name}`,
          { blend: o.blend, opacity: o.opacity },
        );
        notify(`Effet « ${effect.name} » ajouté sur un nouveau calque. Règle son opacité ou supprime-le à tout moment.`);
        onClose();
      } catch (e) {
        notify(`Effet impossible : ${e instanceof Error ? e.message : e}`, "error");
        setBusy(false);
      }
    }, 30);
  };

  const list = EFFECTS.filter((e) => e.group === group);

  return (
    <Modal title="Effets en 1 clic" onClose={busy ? undefined : onClose} wide>
      <div className="fx">
        <div className="fx-gallery">
          <div className="gen-tabs">
            {GROUPS.map((g) => (
              <button key={g} className={group === g ? "on" : ""} onClick={() => setGroup(g)}>
                {g}
              </button>
            ))}
          </div>
          <div className="fx-grid">
            {list.map((e, i) => (
              <button key={e.id} className={`fx-card ${e.id === id ? "on" : ""}`} onClick={() => choose(e)} title={e.desc} data-fx={e.id}>
                <EffectThumb src={tiny} effect={e} order={i} />
                <span>{e.name}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="fx-preview">
          <canvas ref={big} className="checker" />
          <div className="fx-preview-bar">
            <button
              onPointerDown={() => setPeek(true)}
              onPointerUp={() => setPeek(false)}
              onPointerLeave={() => setPeek(false)}
              title="Maintiens pour voir l'image sans l'effet"
            >
              <Eye size={14} /> Avant
            </button>
            <button onClick={() => setSeed(Math.floor(Math.random() * 1e6))} title="Autre tirage (position des rayures, paillettes, usure…)">
              <Dices size={14} /> Varier
            </button>
          </div>
        </div>

        <div className="fx-options">
          <h3>{effect.name}</h3>
          <p className="muted small">{effect.desc}</p>
          {effect.params.map((p) =>
            p.type === "color" ? (
              <label key={p.key} className="gen-range">
                <span>{p.name}</span>
                <input type="color" value={String(params[p.key])} onChange={(e) => setParams({ ...params, [p.key]: e.target.value })} />
                <b />
              </label>
            ) : p.type === "check" ? (
              <label key={p.key} className="check">
                <input type="checkbox" checked={!!params[p.key]} onChange={(e) => setParams({ ...params, [p.key]: e.target.checked })} /> {p.name}
              </label>
            ) : (
              <label key={p.key} className="gen-range">
                <span>{p.name}</span>
                <input type="range" min={p.min} max={p.max} step={p.step ?? 1} value={Number(params[p.key])} onChange={(e) => setParams({ ...params, [p.key]: Number(e.target.value) })} />
                <b>
                  {Number(params[p.key])}
                  {p.unit ?? ""}
                </b>
              </label>
            ),
          )}
          <button className="link fx-reset" onClick={() => setParams(defaults(effect))}>
            Réglages par défaut
          </button>
          <label className="gen-field">
            <span>Appliquer à partir de</span>
            <select value={source} onChange={(e) => setSource(e.target.value as "visible" | "layer")}>
              <option value="visible">L'image visible (tous les calques)</option>
              <option value="layer" disabled={doc.active?.type !== "layer"}>
                Calque actif ({doc.active?.name})
              </option>
            </select>
          </label>
          <p className="muted small">
            {doc.selection ? "Seule la sélection (ou la face choisie) reçoit l'effet." : "Toute l'image reçoit l'effet. Sélectionne une zone ou choisis une face pour le limiter."} Le
            résultat arrive sur un nouveau calque.
          </p>
        </div>
      </div>
      <div className="modal-actions">
        <span className="muted small">
          {doc.width} × {doc.height} px
        </span>
        <span className="grow" />
        <button onClick={onClose} disabled={busy}>
          Annuler
        </button>
        <button className="primary" onClick={apply} disabled={busy}>
          <Sparkles size={15} /> {busy ? "Calcul…" : "Appliquer"}
        </button>
      </div>
    </Modal>
  );
}
