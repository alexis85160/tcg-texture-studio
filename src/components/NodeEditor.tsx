import { Download, Plus, RotateCcw, Trash2, Upload, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import type { EditorDocument } from "../lib/editor";
import { t, tr } from "../lib/i18n";
import {
  createsCycle,
  defaultGraph,
  evaluate,
  loadGraph,
  makeNode,
  NODE_DEFS,
  nodeDef,
  saveGraph,
  type EvalContext,
  type GNode,
  type Graph,
  type PValue,
} from "../lib/nodes";
import { Modal } from "./Dialogs";

const W = 170;
const HEAD = 26;
const THUMB = 92;
const ROW = 20;
const PREVIEW = 256;

const inPos = (n: GNode, i: number) => ({ x: n.x, y: n.y + HEAD + THUMB + 6 + i * ROW + ROW / 2 });
const outPos = (n: GNode) => ({ x: n.x + W, y: n.y + HEAD + THUMB / 2 });

function wire(a: { x: number; y: number }, b: { x: number; y: number }) {
  const dx = Math.max(40, Math.abs(b.x - a.x) / 2);
  return `M${a.x},${a.y} C${a.x + dx},${a.y} ${b.x - dx},${b.y} ${b.x},${b.y}`;
}

function scaledCopy(src: HTMLCanvasElement, w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  g.drawImage(src, 0, 0, w, h);
  return c;
}

function Thumb({ img }: { img?: HTMLCanvasElement }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const g = c.getContext("2d")!;
    if (!img) {
      g.clearRect(0, 0, c.width, c.height);
      return;
    }
    const k = Math.min(c.width / img.width, c.height / img.height);
    g.clearRect(0, 0, c.width, c.height);
    g.drawImage(img, (c.width - img.width * k) / 2, (c.height - img.height * k) / 2, img.width * k, img.height * k);
  }, [img]);
  return <canvas ref={ref} width={W * 2} height={THUMB * 2} />;
}

/** Phase 15 : éditeur nodal (recettes de texture). */
export function NodeEditor({
  doc,
  notify,
  onClose,
}: {
  doc: EditorDocument;
  notify: (text: string, kind?: "ok" | "error" | "warn") => void;
  onClose: () => void;
}) {
  const [graph, setGraph] = useState<Graph>(() => loadGraph());
  const [sel, setSel] = useState<string | null>(() => graph.nodes.find((n) => n.type === "output")?.id ?? null);
  const [results, setResults] = useState<Map<string, HTMLCanvasElement>>(new Map());
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState<{ from: string; x: number; y: number } | null>(null);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [adding, setAdding] = useState(false);
  const area = useRef<HTMLDivElement>(null);
  const cache = useRef(new Map());
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => saveGraph(graph), [graph]);

  // Image de travail réduite pour l'aperçu.
  const ctx = useMemo<EvalContext>(() => {
    const k = Math.min(1, PREVIEW / Math.max(doc.width, doc.height));
    const w = Math.max(1, Math.round(doc.width * k));
    const h = Math.max(1, Math.round(doc.height * k));
    const a = doc.active;
    return { w, h, visible: scaledCopy(doc.flatten(), w, h), layer: a?.type === "layer" ? scaledCopy(a.canvas, w, h) : null, version: Date.now() };
  }, [doc]);

  useEffect(() => {
    let live = true;
    const tm = setTimeout(async () => {
      setBusy(true);
      try {
        const r = await evaluate(graph, ctx, cache.current);
        if (live) setResults(r);
      } catch (e) {
        if (live) notify(t("Calcul du graphe impossible : {0}", e instanceof Error ? e.message : String(e)), "error");
      } finally {
        if (live) setBusy(false);
      }
    }, 80);
    return () => {
      live = false;
      clearTimeout(tm);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [graph, ctx]);

  const update = (fn: (g: Graph) => Graph) => setGraph((g) => fn(g));
  const setParam = (id: string, key: string, v: PValue) =>
    update((g) => ({ ...g, nodes: g.nodes.map((n) => (n.id === id ? { ...n, params: { ...n.params, [key]: v } } : n)) }));

  const local = (e: { clientX: number; clientY: number }) => {
    const r = area.current!.getBoundingClientRect();
    return { x: e.clientX - r.left - pan.x, y: e.clientY - r.top - pan.y };
  };

  // Déplacer un nœud par son titre.
  const startMove = (e: RPointerEvent, n: GNode) => {
    if ((e.target as HTMLElement).closest("button")) return;
    e.preventDefault();
    setSel(n.id);
    const start = { x: e.clientX, y: e.clientY, nx: n.x, ny: n.y };
    const move = (ev: PointerEvent) =>
      update((g) => ({ ...g, nodes: g.nodes.map((m) => (m.id === n.id ? { ...m, x: start.nx + ev.clientX - start.x, y: start.ny + ev.clientY - start.y } : m)) }));
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  // Faire glisser le fond : déplace la vue.
  const startPan = (e: RPointerEvent) => {
    if (e.target !== e.currentTarget && !(e.target as HTMLElement).classList.contains("ng-wires")) return;
    setAdding(false);
    const start = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
    const move = (ev: PointerEvent) => setPan({ x: start.px + ev.clientX - start.x, y: start.py + ev.clientY - start.y });
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  // Tirer un lien depuis une sortie jusqu'à une entrée.
  const startWire = (e: RPointerEvent, from: string) => {
    e.preventDefault();
    e.stopPropagation();
    const p = local(e);
    setDrag({ from, ...p });
    const move = (ev: PointerEvent) => setDrag({ from, ...local(ev) });
    const up = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setDrag(null);
      const el = (document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null)?.closest("[data-in]") as HTMLElement | null;
      if (!el) return;
      const to = el.dataset.node!;
      const port = Number(el.dataset.in);
      setGraph((g) => {
        if (to === from || createsCycle(g, from, to)) {
          notify(tr("Ce lien ferait une boucle."), "warn");
          return g;
        }
        return { ...g, edges: [...g.edges.filter((x) => !(x.to === to && x.port === port)), { from, to, port }] };
      });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const addNode = (type: string) => {
    // Place libre dans la partie visible, sans recouvrir un autre nœud.
    const r = area.current?.getBoundingClientRect();
    const vw = r?.width ?? 600;
    const vh = r?.height ?? 500;
    const busyAt = (px: number, py: number) => graph.nodes.some((m) => Math.abs(m.x - px) < W + 16 && Math.abs(m.y - py) < 165);
    // Cherche d'abord dans la vue, puis de plus en plus à droite.
    let x = -pan.x + 15;
    let y = -pan.y + 40;
    search: for (let col = 0; col < 12; col++) {
      for (let row = 0; row * 40 < Math.max(vh - 175, 40); row++) {
        const cx = -pan.x + 15 + col * (W + 20);
        const cy = -pan.y + 40 + row * 40;
        if (!busyAt(cx, cy)) {
          x = cx;
          y = cy;
          break search;
        }
      }
    }
    // Si la place trouvée sort de la vue, on déplace la vue pour la montrer.
    if (x + W + pan.x > vw) setPan((p) => ({ x: vw - W - 20 - x, y: p.y }));
    const n = makeNode(type, x, y);
    update((g) => ({ ...g, nodes: [...g.nodes, n] }));
    setSel(n.id);
    setAdding(false);
  };

  const removeNode = (id: string) => {
    update((g) => ({ nodes: g.nodes.filter((n) => n.id !== id), edges: g.edges.filter((e) => e.from !== id && e.to !== id) }));
    if (sel === id) setSel(null);
  };

  const output = graph.nodes.find((n) => n.type === "output");
  const outImg = output ? results.get(output.id) : undefined;

  const apply = async () => {
    if (!output) return notify(tr("Ajoute un nœud Sortie."), "warn");
    setBusy(true);
    try {
      const a = doc.active;
      const full: EvalContext = { w: doc.width, h: doc.height, visible: doc.flatten(), layer: a?.type === "layer" ? a.canvas : null, version: Date.now() };
      const r = await evaluate(graph, full, new Map());
      const img = r.get(output.id);
      if (!img) throw new Error("Sortie vide");
      doc.addLayerWith(tr("Graphe nodal"), (g) => g.drawImage(img, 0, 0), "Éditeur nodal");
      notify(tr("Résultat du graphe ajouté sur un nouveau calque."));
      onClose();
    } catch (e) {
      notify(t("Calcul du graphe impossible : {0}", e instanceof Error ? e.message : String(e)), "error");
      setBusy(false);
    }
  };

  const exportGraph = () => {
    const blob = new Blob([JSON.stringify({ app: "TCG Texture Studio", graph }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "ttsu-graphe.json";
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const importGraph = async (f: File) => {
    try {
      const d = JSON.parse(await f.text());
      const g = d?.graph ?? d;
      if (!Array.isArray(g?.nodes) || !Array.isArray(g?.edges) || g.nodes.some((n: GNode) => !nodeDef(n.type))) throw new Error(tr("Ce fichier n'est pas un graphe."));
      cache.current.clear();
      setGraph(g);
      notify(tr("Graphe importé."));
    } catch (e) {
      notify(e instanceof Error ? e.message : String(e), "error");
    }
  };

  const node = graph.nodes.find((n) => n.id === sel);
  const def = node && nodeDef(node.type);
  const groups = ["Sources", "Traitements", "Mélanges", "Sortie"] as const;

  return (
    <Modal title="Éditeur nodal" onClose={busy ? undefined : onClose} wide>
      <div className="ng">
        <div className="ng-area" ref={area} onPointerDown={startPan}>
          <div className="ng-toolbar">
            <button onClick={() => setAdding((v) => !v)}>
              <Plus size={14} /> Ajouter un nœud
            </button>
            {busy && <span className="fx-computing">Calcul…</span>}
          </div>
          {adding && (
            <div className="ng-add">
              {groups.map((gr) => (
                <div key={gr}>
                  <h4>{gr}</h4>
                  {NODE_DEFS.filter((d) => d.group === gr).map((d) => (
                    <button key={d.type} onClick={() => addNode(d.type)} disabled={d.type === "output" && !!output}>
                      {d.name}
                    </button>
                  ))}
                </div>
              ))}
            </div>
          )}
          <svg className="ng-wires">
            <g transform={`translate(${pan.x},${pan.y})`}>
              {graph.edges.map((e, i) => {
                const a = graph.nodes.find((n) => n.id === e.from);
                const b = graph.nodes.find((n) => n.id === e.to);
                if (!a || !b) return null;
                return <path key={i} d={wire(outPos(a), inPos(b, e.port))} />;
              })}
              {drag && (() => {
                const a = graph.nodes.find((n) => n.id === drag.from);
                return a ? <path className="live" d={wire(outPos(a), drag)} /> : null;
              })()}
            </g>
          </svg>
          <div className="ng-nodes" style={{ transform: `translate(${pan.x}px, ${pan.y}px)` }}>
            {graph.nodes.map((n) => {
              const d = nodeDef(n.type);
              if (!d) return null;
              return (
                <div key={n.id} className={`ng-node ${sel === n.id ? "on" : ""} ng-${d.group === "Sortie" ? "out" : d.group === "Sources" ? "src" : d.group === "Mélanges" ? "mix" : "fx"}`} style={{ left: n.x, top: n.y, width: W }} data-node-id={n.id} onPointerDown={() => setSel(n.id)}>
                  <div className="ng-head" onPointerDown={(e) => startMove(e, n)}>
                    <span>{d.name}</span>
                    {d.type !== "output" && (
                      <button className="icon-btn" title="Supprimer le nœud" onClick={() => removeNode(n.id)}>
                        <X size={12} />
                      </button>
                    )}
                  </div>
                  <div className="ng-thumb checker" style={{ height: THUMB }}>
                    <Thumb img={results.get(n.id)} />
                  </div>
                  <div className="ng-ports">
                    {d.inputs.map((label, i) => {
                      const linked = graph.edges.some((e) => e.to === n.id && e.port === i);
                      return (
                        <div
                          key={i}
                          className={`ng-in ${linked ? "linked" : ""}`}
                          data-in={i}
                          data-node={n.id}
                          title={linked ? tr("Clic : retirer le lien") : tr("Tire un lien depuis une sortie")}
                          onClick={() => linked && update((g) => ({ ...g, edges: g.edges.filter((e) => !(e.to === n.id && e.port === i)) }))}
                        >
                          <i />
                          {label}
                        </div>
                      );
                    })}
                  </div>
                  {d.type !== "output" && <div className="ng-out" style={{ top: HEAD + THUMB / 2 - 7 }} onPointerDown={(e) => startWire(e, n.id)} title="Tire jusqu'à l'entrée d'un autre nœud" data-out={n.id} />}
                </div>
              );
            })}
          </div>
        </div>
        <div className="ng-side">
          <div className="ng-preview checker">
            <Thumb img={outImg} />
          </div>
          {node && def ? (
            <>
              <h3>{def.name}</h3>
              {def.params.length === 0 && <p className="muted small">Pas de réglage pour ce nœud.</p>}
              {def.params.map((p) =>
                p.kind === "range" ? (
                  <label key={p.key} className="slider">
                    <span>
                      {p.name} <b data-no-i18n>{String(node.params[p.key])}</b>
                    </span>
                    <input type="range" min={p.min} max={p.max} step={p.step ?? 1} value={Number(node.params[p.key])} onChange={(e) => setParam(node.id, p.key, Number(e.target.value))} />
                  </label>
                ) : p.kind === "select" ? (
                  <label key={p.key} className="field">
                    <span>{p.name}</span>
                    <select value={String(node.params[p.key])} onChange={(e) => setParam(node.id, p.key, e.target.value)}>
                      {p.options!.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : p.kind === "color" ? (
                  <label key={p.key} className="te-color">
                    <input type="color" value={String(node.params[p.key])} onChange={(e) => setParam(node.id, p.key, e.target.value)} /> {p.name}
                  </label>
                ) : (
                  <label key={p.key} className="check">
                    <input type="checkbox" checked={!!node.params[p.key]} onChange={(e) => setParam(node.id, p.key, e.target.checked)} /> {p.name}
                  </label>
                ),
              )}
            </>
          ) : (
            <p className="muted small">Clique sur un nœud pour voir ses réglages.</p>
          )}
          <p className="muted small">Tire depuis le rond de droite d'un nœud vers une entrée d'un autre. Glisse le fond pour te déplacer.</p>
          <div className="btn-grid">
            <button onClick={exportGraph}>
              <Upload size={14} /> Exporter
            </button>
            <button onClick={() => fileRef.current?.click()}>
              <Download size={14} /> Importer
            </button>
            <button
              onClick={() => {
                cache.current.clear();
                setGraph(defaultGraph());
                setPan({ x: 0, y: 0 });
              }}
            >
              <RotateCcw size={14} /> Exemple
            </button>
            <button onClick={() => update(() => ({ nodes: graph.nodes.filter((n) => n.type === "output"), edges: [] }))}>
              <Trash2 size={14} /> Vider
            </button>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) importGraph(f);
              e.target.value = "";
            }}
          />
        </div>
      </div>
      <div className="modal-actions">
        <span className="grow" />
        <button onClick={onClose} disabled={busy}>
          Fermer
        </button>
        <button className="primary" onClick={apply} disabled={busy || !outImg}>
          Appliquer en nouveau calque
        </button>
      </div>
    </Modal>
  );
}
