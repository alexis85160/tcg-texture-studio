// Système de dock : les panneaux vivent dans une colonne gauche ou droite.
// On peut les glisser d'une colonne à l'autre ou les réordonner, les replier,
// les masquer, et redimensionner chaque colonne. La disposition est mémorisée.

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeftToLine, ArrowRightToLine, ChevronDown, ChevronRight, X } from "lucide-react";

export type Side = "left" | "right";

export interface DockLayout {
  left: string[];
  right: string[];
  leftWidth: number;
  rightWidth: number;
  collapsed: Record<string, boolean>;
  hidden: Record<string, boolean>;
}

export const DEFAULT_LAYOUT: DockLayout = {
  left: ["textures", "library"],
  right: ["tool", "layers", "colors", "history"],
  leftWidth: 270,
  rightWidth: 300,
  collapsed: {},
  hidden: {},
};

const KEY = "ttsu.dockLayout";

const MIN_W = 180;
/** Place réservée à la barre d'outils et à la zone de travail. */
const RESERVED = 90 + 360;

/** Largeur d'une colonne, bornée pour ne jamais pousser l'interface hors de la fenêtre. */
function clampWidth(w: number, otherColumn: number) {
  const max = Math.max(MIN_W, Math.min(640, window.innerWidth - otherColumn - RESERVED));
  return Math.round(Math.max(MIN_W, Math.min(max, w)));
}

export function loadLayout(allIds: string[]): DockLayout {
  let layout: DockLayout;
  try {
    layout = { ...DEFAULT_LAYOUT, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    layout = DEFAULT_LAYOUT;
  }
  // Ajoute les panneaux apparus dans une nouvelle version de l'appli.
  const known = new Set([...layout.left, ...layout.right]);
  const missing = allIds.filter((id) => !known.has(id));
  const toLeft = missing.filter((id) => DEFAULT_LAYOUT.left.includes(id));
  const right = [...layout.right.filter((id) => allIds.includes(id)), ...missing.filter((id) => !toLeft.includes(id))];
  return { ...layout, left: [...layout.left.filter((id) => allIds.includes(id)), ...toLeft], right };
}

export function useDockLayout(allIds: string[]) {
  const [layout, setLayout] = useState(() => loadLayout(allIds));
  useEffect(() => localStorage.setItem(KEY, JSON.stringify(layout)), [layout]);

  const move = useCallback((id: string, side: Side, beforeId: string | null) => {
    setLayout((l) => {
      const left = l.left.filter((x) => x !== id);
      const right = l.right.filter((x) => x !== id);
      const list = side === "left" ? left : right;
      const index = beforeId ? list.indexOf(beforeId) : -1;
      list.splice(index < 0 ? list.length : index, 0, id);
      return { ...l, left, right, hidden: { ...l.hidden, [id]: false } };
    });
  }, []);

  const toggle = useCallback(
    (key: "collapsed" | "hidden", id: string) => setLayout((l) => ({ ...l, [key]: { ...l[key], [id]: !l[key][id] } })),
    [],
  );

  const setWidth = useCallback(
    (side: Side, w: number) =>
      setLayout((l) => {
        const other = side === "left" ? l.rightWidth : l.leftWidth;
        return { ...l, [side === "left" ? "leftWidth" : "rightWidth"]: clampWidth(w, other) };
      }),
    [],
  );

  // Fenêtre plus petite : on réduit les colonnes pour que tout reste à l'écran.
  useEffect(() => {
    const fit = () =>
      setLayout((l) => {
        const left = clampWidth(l.leftWidth, MIN_W);
        const right = clampWidth(l.rightWidth, left);
        return left === l.leftWidth && right === l.rightWidth ? l : { ...l, leftWidth: left, rightWidth: right };
      });
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  const reset = useCallback(() => setLayout({ ...DEFAULT_LAYOUT, collapsed: {}, hidden: {} }), []);

  return { layout, move, toggle, setWidth, reset };
}

export interface PanelDef {
  id: string;
  title: string;
  render: () => ReactNode;
  /** Le panneau prend toute la hauteur restante (ex. la liste de textures). */
  grow?: boolean;
}

const DRAG_TYPE = "application/x-ttsu-panel";

interface DockColumnProps {
  side: Side;
  ids: string[];
  width: number;
  panels: Record<string, PanelDef>;
  layout: DockLayout;
  onMove: (id: string, side: Side, beforeId: string | null) => void;
  onToggle: (key: "collapsed" | "hidden", id: string) => void;
  onResize: (side: Side, width: number) => void;
}

export function DockColumn({ side, ids, width, panels, layout, onMove, onToggle, onResize }: DockColumnProps) {
  const [dropTarget, setDropTarget] = useState<string | null | undefined>(undefined);
  const resizing = useRef<{ x: number; w: number } | null>(null);
  const visible = ids.filter((id) => !layout.hidden[id] && panels[id]);

  const onDrop = (e: React.DragEvent, beforeId: string | null) => {
    const id = e.dataTransfer.getData(DRAG_TYPE);
    setDropTarget(undefined);
    if (!id) return;
    e.preventDefault();
    e.stopPropagation();
    onMove(id, side, beforeId);
  };

  const accepts = (e: React.DragEvent) => e.dataTransfer.types.includes(DRAG_TYPE);

  const resizer = (
    <div
      className={`dock-resizer ${side}`}
      onPointerDown={(e) => {
        (e.target as Element).setPointerCapture(e.pointerId);
        resizing.current = { x: e.clientX, w: width };
      }}
      onPointerMove={(e) => {
        const r = resizing.current;
        if (!r) return;
        const dx = e.clientX - r.x;
        onResize(side, side === "left" ? r.w + dx : r.w - dx);
      }}
      onPointerUp={() => (resizing.current = null)}
      onDoubleClick={() => onResize(side, side === "left" ? 270 : 300)}
      title="Glisser pour redimensionner"
    />
  );

  if (visible.length === 0) {
    // Colonne vide : une fine bande reste visible pour pouvoir y déposer un panneau.
    return (
      <div
        className={`dock dock-empty ${dropTarget !== undefined ? "drop" : ""}`}
        onDragOver={(e) => {
          if (!accepts(e)) return;
          e.preventDefault();
          setDropTarget(null);
        }}
        onDragLeave={() => setDropTarget(undefined)}
        onDrop={(e) => onDrop(e, null)}
      />
    );
  }

  return (
    <div className="dock-wrap" style={{ width }}>
      {side === "right" && resizer}
      <div
        className={`dock ${side}`}
        onDragOver={(e) => {
          if (!accepts(e)) return;
          e.preventDefault();
          if (dropTarget === undefined) setDropTarget(null);
        }}
        onDragLeave={(e) => {
          if (!(e.currentTarget as Node).contains(e.relatedTarget as Node)) setDropTarget(undefined);
        }}
        onDrop={(e) => onDrop(e, null)}
      >
        {visible.map((id) => {
          const p = panels[id];
          const collapsed = !!layout.collapsed[id];
          return (
            <section
              key={id}
              className={`dock-panel ${p.grow && !collapsed ? "grow" : ""} ${dropTarget === id ? "drop-before" : ""}`}
              onDragOver={(e) => {
                if (!accepts(e)) return;
                e.preventDefault();
                e.stopPropagation();
                setDropTarget(id);
              }}
              onDrop={(e) => onDrop(e, id)}
            >
              <header
                className="dock-head"
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData(DRAG_TYPE, id);
                  e.dataTransfer.effectAllowed = "move";
                }}
                onDragEnd={() => setDropTarget(undefined)}
                onDoubleClick={() => onToggle("collapsed", id)}
                title="Glisser pour déplacer le panneau, double-clic pour le replier"
              >
                <button className="dock-btn" onClick={() => onToggle("collapsed", id)} title={collapsed ? "Déplier" : "Replier"}>
                  {collapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                </button>
                <span className="dock-title">{p.title}</span>
                <button
                  className="dock-btn"
                  title={side === "left" ? "Envoyer à droite" : "Envoyer à gauche"}
                  onClick={() => onMove(id, side === "left" ? "right" : "left", null)}
                >
                  {side === "left" ? <ArrowRightToLine size={14} /> : <ArrowLeftToLine size={14} />}
                </button>
                <button className="dock-btn" title="Masquer (réafficher via le menu Affichage)" onClick={() => onToggle("hidden", id)}>
                  <X size={14} />
                </button>
              </header>
              {!collapsed && <div className="dock-body">{p.render()}</div>}
            </section>
          );
        })}
        <div className={`dock-tail ${dropTarget === null ? "drop" : ""}`} />
      </div>
      {side === "left" && resizer}
    </div>
  );
}
