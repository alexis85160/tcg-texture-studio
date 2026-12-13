import { useEffect, useMemo, useRef, useState } from "react";
import type { Adjustments, EditorDocument, Rect, Tool, ToolSettings } from "../lib/editor";
import { faceAt, faceRect, UP_ARROW, type UvFace } from "../lib/faces";
import type { UvLayout } from "../lib/scene3d";

export interface Guides {
  center: boolean;
  thirds: boolean;
  margin: boolean;
  uv: boolean;
  seams: boolean;
}

interface Props {
  doc: EditorDocument;
  tool: Tool;
  settings: ToolSettings;
  preview: Adjustments | null;
  onPickColor: (hex: string) => void;
  /** Incrémenté par le parent pour demander un "ajuster à la fenêtre". */
  fitSignal: number;
  zoom: number;
  setZoom: (z: number) => void;
  guides?: Guides;
  uv?: { layout: UvLayout; flipY: boolean } | null;
  /** Comparaison avant / après : URL de l'original du jeu et position du rideau (0–1). */
  compare?: { url: string; pos: number; setPos: (p: number) => void; onClose: () => void; peek?: boolean } | null;
  /** Face du modèle en cours de modification : le reste de l'image est assombri. */
  activeFace?: UvFace | null;
  /** Demande de zoom sur une zone (n change à chaque demande). */
  focus?: { r: Rect; n: number } | null;
}

/** Convertit des segments UV en chemin SVG dans l'espace image. */
function uvPath(seg: Float32Array, w: number, h: number, flipY: boolean, max = 120_000): string {
  const parts: string[] = [];
  const n = Math.min(seg.length, max * 4);
  for (let i = 0; i + 3 < n; i += 4) {
    const y0 = flipY ? 1 - seg[i + 1] : seg[i + 1];
    const y1 = flipY ? 1 - seg[i + 3] : seg[i + 3];
    parts.push(`M${(seg[i] * w).toFixed(1)} ${(y0 * h).toFixed(1)}L${(seg[i + 2] * w).toFixed(1)} ${(y1 * h).toFixed(1)}`);
  }
  return parts.join("");
}

const CURSORS: Partial<Record<Tool, string>> = {
  fill: "cell",
  picker: "crosshair",
  move: "move",
  text: "text",
  wand: "crosshair",
  pen: "crosshair",
};

/** Outils dont le curseur est un cercle de la taille de l'outil. */
const ROUND_TOOLS: Tool[] = ["brush", "eraser", "airbrush", "blur", "sharpen", "dodge", "burn", "clone"];
const SELECTION: Tool[] = ["selRect", "selEllipse", "lasso", "polyLasso", "wand"];

export default function CanvasView({ doc, tool, settings, preview, onPickColor, fitSignal, zoom, setZoom, guides, uv, compare, activeFace, focus }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const antsRef = useRef<HTMLCanvasElement>(null);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const [imgCursor, setImgCursor] = useState<{ x: number; y: number } | null>(null);
  const [spaceDown, setSpaceDown] = useState(false);
  const [, force] = useState(0);
  const drag = useRef<{ mode: "paint" | "pan"; sx: number; sy: number; px: number; py: number } | null>(null);
  const frame = useRef(0);

  // Redessine l'image et le contour de sélection à chaque changement du document.
  useEffect(() => {
    const draw = () => {
      cancelAnimationFrame(frame.current);
      frame.current = requestAnimationFrame(() => {
        const c = canvasRef.current;
        if (!c) return;
        if (c.width !== doc.width || c.height !== doc.height) {
          c.width = doc.width;
          c.height = doc.height;
        }
        doc.render(c.getContext("2d")!, preview);
        const a = antsRef.current;
        if (a) {
          if (a.width !== doc.width || a.height !== doc.height) {
            a.width = doc.width;
            a.height = doc.height;
          }
          const ac = a.getContext("2d")!;
          ac.clearRect(0, 0, a.width, a.height);
          if (doc.selectionOutline) ac.drawImage(doc.selectionOutline, 0, 0);
        }
        force((n) => n + 1);
      });
    };
    draw();
    const off = doc.subscribe(draw);
    return () => {
      off();
      cancelAnimationFrame(frame.current);
    };
  }, [doc, preview]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const r = wrap.getBoundingClientRect();
    setZoom(Math.max(0.05, Math.min((r.width - 60) / doc.width, (r.height - 60) / doc.height, 4)));
    setPan({ x: 0, y: 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, fitSignal]);

  // Zoom sur une face.
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap || !focus) return;
    const r = wrap.getBoundingClientRect();
    const z = Math.max(0.05, Math.min(16, Math.min((r.width - 80) / focus.r.w, (r.height - 80) / focus.r.h)));
    setZoom(z);
    setPan({ x: (doc.width / 2 - (focus.r.x + focus.r.w / 2)) * z, y: (doc.height / 2 - (focus.r.y + focus.r.h / 2)) * z });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.n]);

  // Espace maintenu = déplacer la vue.
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === "Space" && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement)) {
        e.preventDefault();
        setSpaceDown(true);
      }
    };
    const up = (e: KeyboardEvent) => e.code === "Space" && setSpaceDown(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  const toImage = (e: { clientX: number; clientY: number }) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * doc.width, y: ((e.clientY - r.top) / r.height) * doc.height };
  };
  const mods = (e: React.PointerEvent | React.MouseEvent) => ({ shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey });

  const onPointerDown = (e: React.PointerEvent) => {
    wrapRef.current?.setPointerCapture(e.pointerId);
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    if (e.button === 1 || e.button === 2 || spaceDown) {
      drag.current = { mode: "pan", sx: e.clientX, sy: e.clientY, px: pan.x, py: pan.y };
      return;
    }
    if (e.button !== 0) return;
    const p = toImage(e);
    if (tool === "clone" && e.altKey) {
      doc.setCloneSource(p.x, p.y);
      return;
    }
    if (tool === "picker" || (e.altKey && !SELECTION.includes(tool))) {
      const hex = doc.pickColor(p.x, p.y);
      if (hex) onPickColor(hex);
      return;
    }
    drag.current = { mode: "paint", sx: e.clientX, sy: e.clientY, px: 0, py: 0 };
    doc.pointerDown(tool, p.x, p.y, settings, mods(e));
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const wr = wrapRef.current!.getBoundingClientRect();
    setCursor({ x: e.clientX - wr.left, y: e.clientY - wr.top });
    if (uv) setImgCursor(toImage(e));
    const d = drag.current;
    if (!d) {
      const p = toImage(e);
      doc.hover(tool, p.x, p.y);
      return;
    }
    if (d.mode === "pan") {
      setPan({ x: d.px + e.clientX - d.sx, y: d.py + e.clientY - d.sy });
      return;
    }
    const coalesced = e.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const ev of coalesced.length ? coalesced : [e.nativeEvent]) {
      const p = toImage(ev);
      doc.pointerMove(tool, p.x, p.y, settings, mods(e));
    }
  };

  const onPointerUp = () => {
    const d = drag.current;
    drag.current = null;
    if (d?.mode === "paint") doc.pointerUp(tool);
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    if (tool === "polygon" || tool === "polyLasso") doc.finishPoly(tool, settings, mods(e));
  };

  // Rideau de comparaison : on le déplace sans peindre sur l'image.
  const curtainDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    const stage = (e.currentTarget as HTMLElement).parentElement!;
    const target = e.currentTarget as HTMLElement;
    target.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const r = stage.getBoundingClientRect();
      compare?.setPos(Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)));
    };
    const up = () => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", up);
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", up);
  };

  const onWheel = (e: React.WheelEvent) => {
    const wr = wrapRef.current!.getBoundingClientRect();
    const next = Math.min(32, Math.max(0.05, zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
    const mx = e.clientX - wr.left - wr.width / 2 - pan.x;
    const my = e.clientY - wr.top - wr.height / 2 - pan.y;
    const k = next / zoom;
    setPan({ x: pan.x - mx * (k - 1), y: pan.y - my * (k - 1) });
    setZoom(next);
  };

  const showRound = ROUND_TOOLS.includes(tool) && cursor && !spaceDown;
  const brushPx = settings.size * zoom;
  const ov = doc.overlay;
  // Épaisseur constante à l'écran quelle que soit la taille de l'image.
  const sw = 1 / zoom;
  const src = doc.cloneSource;
  const W = doc.width;
  const H = doc.height;
  const uvEdges = useMemo(() => {
    if (!uv || !guides?.uv) return "";
    // Modèles intégrés : on trace le contour de chaque face plutôt que tous les triangles.
    if (uv.layout.faces.length) {
      const fy = (v: number) => (uv.flipY ? 1 - v : v) * H;
      return uv.layout.faces
        .map((f) => {
          const x0 = f.u0 * W, x1 = f.u1 * W, y0 = fy(f.v0), y1 = fy(f.v1);
          return `M${x0} ${y0}L${x1} ${y0}L${x1} ${y1}L${x0} ${y1}Z`;
        })
        .join("");
    }
    return uvPath(uv.layout.edges, W, H, uv.flipY);
  }, [uv, guides?.uv, W, H]);
  const activeRect = activeFace && uv ? faceRect(activeFace, W, H, uv.flipY) : null;
  const hoverFace = uv && imgCursor ? faceAt(uv.layout.faces, imgCursor.x / W, uv.flipY ? 1 - imgCursor.y / H : imgCursor.y / H) : null;
  const uvSeams = useMemo(() => (uv && guides?.seams ? uvPath(uv.layout.seams, W, H, uv.flipY) : ""), [uv, guides?.seams, W, H]);

  return (
    <div
      ref={wrapRef}
      className="canvas-wrap"
      onWheel={onWheel}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerLeave={() => {
        setCursor(null);
        setImgCursor(null);
      }}
      onDoubleClick={onDoubleClick}
      style={{ cursor: spaceDown ? "grab" : showRound ? "none" : (CURSORS[tool] ?? "crosshair") }}
    >
      <div
        className="canvas-stage"
        style={{
          width: doc.width * zoom,
          height: doc.height * zoom,
          transform: `translate(calc(-50% + ${pan.x}px), calc(-50% + ${pan.y}px))`,
        }}
      >
        <canvas ref={canvasRef} className={zoom >= 3 ? "pixelated" : ""} />
        <canvas ref={antsRef} className="ants pixelated" />
        {compare && (
          <>
            <img
              className={`compare-img ${zoom >= 3 ? "pixelated" : ""}`}
              src={compare.url}
              alt=""
              draggable={false}
              style={{ clipPath: `inset(0 ${(1 - compare.pos) * 100}% 0 0)` }}
            />
            {!compare.peek && <div className="compare-line" style={{ left: `${compare.pos * 100}%` }} onPointerDown={curtainDown}>
              <span className="compare-knob">‹ ›</span>
            </div>}
          </>
        )}
        <svg className="overlay" viewBox={`0 0 ${doc.width} ${doc.height}`} preserveAspectRatio="none">
          {uvEdges && <path className="uv-edges" d={uvEdges} />}
          {uvSeams && <path className="uv-seams" d={uvSeams} />}
          {activeRect && (
            <>
              <path
                className="face-dim"
                fillRule="evenodd"
                d={`M0 0H${W}V${H}H0Z M${activeRect.x} ${activeRect.y}h${activeRect.w}v${activeRect.h}h${-activeRect.w}Z`}
              />
              <rect className="face-outline" x={activeRect.x} y={activeRect.y} width={activeRect.w} height={activeRect.h} strokeWidth={2 * sw} />
            </>
          )}
          {uv &&
            (guides?.uv || activeFace) &&
            uv.layout.faces.map((f, i) => {
              if (!f.info || (activeFace && f !== activeFace)) return null;
              const r = faceRect(f, W, H, uv.flipY);
              const size = Math.min(r.w, r.h) * 0.22;
              if (size * zoom < 14) return null;
              const fs = Math.min(size, 46 * sw);
              return (
                <text
                  key={`up${i}`}
                  className={`uv-up ${f.info.up || f.info.mirrored ? "turned" : ""}`}
                  x={r.x + r.w / 2}
                  y={r.y + r.h / 2 + fs * 0.9}
                  fontSize={fs}
                >
                  {UP_ARROW[f.info.up]}
                  {f.info.mirrored ? "⇋" : ""}
                </text>
              );
            })}
          {uv && guides?.uv &&
            uv.layout.faces.map((f, i) => {
              const fy = (v: number) => (uv.flipY ? 1 - v : v) * H;
              const cx = ((f.u0 + f.u1) / 2) * W;
              const cy = (fy(f.v0) + fy(f.v1)) / 2;
              const screenW = (f.u1 - f.u0) * W * zoom;
              const screenH = Math.abs(fy(f.v1) - fy(f.v0)) * zoom;
              if (screenW < f.name.length * 6.5 + 6 || screenH < 14) return null;
              return (
                <text key={i} className="uv-label" x={cx} y={cy} fontSize={11 * sw}>
                  {f.name}
                </text>
              );
            })}
          {guides?.center && (
            <g className="guide">
              <line x1={W / 2} y1={0} x2={W / 2} y2={H} />
              <line x1={0} y1={H / 2} x2={W} y2={H / 2} />
            </g>
          )}
          {guides?.thirds && (
            <g className="guide thirds">
              {[1, 2].map((k) => (
                <g key={k}>
                  <line x1={(W * k) / 3} y1={0} x2={(W * k) / 3} y2={H} />
                  <line x1={0} y1={(H * k) / 3} x2={W} y2={(H * k) / 3} />
                </g>
              ))}
            </g>
          )}
          {guides?.margin && (
            <rect className="guide margin" x={W * 0.05} y={H * 0.05} width={W * 0.9} height={H * 0.9} fill="none" />
          )}
          {ov?.kind === "shape" && ov.shape === "rect" && (
            <rect
              className="ov"
              x={Math.min(ov.x0, ov.x1)}
              y={Math.min(ov.y0, ov.y1)}
              width={Math.abs(ov.x1 - ov.x0)}
              height={Math.abs(ov.y1 - ov.y0)}
              strokeWidth={sw}
            />
          )}
          {ov?.kind === "shape" && ov.shape === "ellipse" && (
            <ellipse
              className="ov"
              cx={(ov.x0 + ov.x1) / 2}
              cy={(ov.y0 + ov.y1) / 2}
              rx={Math.abs(ov.x1 - ov.x0) / 2}
              ry={Math.abs(ov.y1 - ov.y0) / 2}
              strokeWidth={sw}
            />
          )}
          {ov?.kind === "shape" && ov.shape === "line" && <line className="ov" x1={ov.x0} y1={ov.y0} x2={ov.x1} y2={ov.y1} strokeWidth={sw} />}
          {ov?.kind === "lasso" && <polyline className="ov" points={ov.points.map((p) => `${p.x},${p.y}`).join(" ")} strokeWidth={sw} />}
          {ov?.kind === "poly" && (
            <>
              <polyline
                className="ov"
                points={[...ov.points, ...(ov.cursor ? [ov.cursor] : [])].map((p) => `${p.x},${p.y}`).join(" ")}
                strokeWidth={sw}
              />
              {ov.points.map((p, i) => (
                <rect key={i} className="anchor" x={p.x - 3 * sw} y={p.y - 3 * sw} width={6 * sw} height={6 * sw} strokeWidth={sw} />
              ))}
            </>
          )}
          {doc.penPath.length > 0 && (
            <>
              <path className="pen-path" d={doc.penSvgPath()} strokeWidth={1.5 * sw} />
              {tool === "pen" &&
                doc.penPath.map((p, i) => (
                  <g key={i}>
                    {(p.hx !== 0 || p.hy !== 0) && (
                      <>
                        <line className="handle" x1={p.x - p.hx} y1={p.y - p.hy} x2={p.x + p.hx} y2={p.y + p.hy} strokeWidth={sw} />
                        <circle className="handle-dot" cx={p.x + p.hx} cy={p.y + p.hy} r={3 * sw} strokeWidth={sw} />
                        <circle className="handle-dot" cx={p.x - p.hx} cy={p.y - p.hy} r={3 * sw} strokeWidth={sw} />
                      </>
                    )}
                    <rect className="anchor" x={p.x - 3.5 * sw} y={p.y - 3.5 * sw} width={7 * sw} height={7 * sw} strokeWidth={sw} />
                  </g>
                ))}
            </>
          )}
          {tool === "clone" && src && (
            <g className="clone-mark">
              <circle cx={src.x} cy={src.y} r={8 * sw} strokeWidth={1.5 * sw} />
              <line x1={src.x - 12 * sw} y1={src.y} x2={src.x + 12 * sw} y2={src.y} strokeWidth={sw} />
              <line x1={src.x} y1={src.y - 12 * sw} x2={src.x} y2={src.y + 12 * sw} strokeWidth={sw} />
            </g>
          )}
        </svg>
      </div>
      {showRound && (
        <div className="brush-cursor" style={{ left: cursor.x - brushPx / 2, top: cursor.y - brushPx / 2, width: brushPx, height: brushPx }} />
      )}
      {compare?.peek && <div className="compare-tags peek">Original du jeu (relâche pour revenir)</div>}
      {compare && !compare.peek && (
        <div className="compare-tags" onPointerDown={(e) => e.stopPropagation()}>
          <span>◀ Original du jeu</span>
          <button onClick={compare.onClose} title="Fermer la comparaison (Ctrl+Maj+C)">
            ✕
          </button>
          <span>Ta version ▶</span>
        </div>
      )}
      <div className="canvas-info">
        {doc.width} × {doc.height} px · {Math.round(zoom * 100)} %{doc.editingMask ? " · édition du masque" : ""}
        {activeFace ? ` · face « ${activeFace.name} »` : doc.selection ? " · sélection active" : ""}
        {hoverFace && hoverFace !== activeFace ? ` · sous la souris : ${hoverFace.name}${hoverFace.info ? ` ${UP_ARROW[hoverFace.info.up]}${hoverFace.info.mirrored ? "⇋" : ""}` : ""}` : ""}
        {doc.wandTolerance !== null ? ` · tolérance ${doc.wandTolerance}` : ""}
      </div>
    </div>
  );
}
