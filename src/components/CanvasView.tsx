import { useEffect, useRef, useState } from "react";
import type { Adjustments, EditorDocument, Tool, ToolSettings } from "../lib/editor";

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
}

const CURSORS: Record<Tool, string> = {
  brush: "none",
  eraser: "none",
  fill: "cell",
  picker: "crosshair",
  move: "move",
  text: "text",
  rect: "crosshair",
};

export default function CanvasView({ doc, tool, settings, preview, onPickColor, fitSignal, zoom, setZoom }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const [spaceDown, setSpaceDown] = useState(false);
  const drag = useRef<{ mode: "paint" | "pan"; sx: number; sy: number; px: number; py: number } | null>(null);
  const frame = useRef(0);

  // Redessine l'image à chaque changement du document.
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
      });
    };
    draw();
    const off = doc.subscribe(draw);
    return () => {
      off();
      cancelAnimationFrame(frame.current);
    };
  }, [doc, preview]);

  // Ajuste le zoom pour que l'image tienne dans la zone.
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const r = wrap.getBoundingClientRect();
    const z = Math.min((r.width - 60) / doc.width, (r.height - 60) / doc.height, 4);
    setZoom(Math.max(0.05, z));
    setPan({ x: 0, y: 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, fitSignal]);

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

  const onPointerDown = (e: React.PointerEvent) => {
    (e.target as Element).setPointerCapture(e.pointerId);
    // Rend le clavier aux raccourcis si un champ de texte avait le focus.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    if (e.button === 1 || e.button === 2 || spaceDown) {
      drag.current = { mode: "pan", sx: e.clientX, sy: e.clientY, px: pan.x, py: pan.y };
      return;
    }
    if (e.button !== 0) return;
    const p = toImage(e);
    if (tool === "picker" || e.altKey) {
      const hex = doc.pickColor(p.x, p.y);
      if (hex) onPickColor(hex);
      return;
    }
    drag.current = { mode: "paint", sx: e.clientX, sy: e.clientY, px: 0, py: 0 };
    doc.pointerDown(tool, p.x, p.y, settings);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const wr = wrapRef.current!.getBoundingClientRect();
    setCursor({ x: e.clientX - wr.left, y: e.clientY - wr.top });
    const d = drag.current;
    if (!d) return;
    if (d.mode === "pan") {
      setPan({ x: d.px + e.clientX - d.sx, y: d.py + e.clientY - d.sy });
      return;
    }
    // Les événements regroupés donnent un trait plus lisse.
    const events = e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent];
    for (const ev of events) {
      const p = toImage(ev);
      doc.pointerMove(tool, p.x, p.y, settings, e.shiftKey);
    }
  };

  const onPointerUp = () => {
    const d = drag.current;
    drag.current = null;
    if (d?.mode === "paint") doc.pointerUp(tool);
  };

  const onWheel = (e: React.WheelEvent) => {
    const wr = wrapRef.current!.getBoundingClientRect();
    const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    const next = Math.min(32, Math.max(0.05, zoom * factor));
    // Zoom centré sur la souris.
    const mx = e.clientX - wr.left - wr.width / 2 - pan.x;
    const my = e.clientY - wr.top - wr.height / 2 - pan.y;
    const k = next / zoom;
    setPan({ x: pan.x - mx * (k - 1), y: pan.y - my * (k - 1) });
    setZoom(next);
  };

  const showBrush = (tool === "brush" || tool === "eraser") && cursor && !spaceDown;
  const brushPx = settings.size * zoom;

  return (
    <div
      ref={wrapRef}
      className="canvas-wrap"
      onWheel={onWheel}
      onContextMenu={(e) => e.preventDefault()}
      onPointerLeave={() => setCursor(null)}
      style={{ cursor: spaceDown ? "grab" : CURSORS[tool] }}
    >
      <div
        className="canvas-stage"
        style={{
          width: doc.width * zoom,
          height: doc.height * zoom,
          transform: `translate(calc(-50% + ${pan.x}px), calc(-50% + ${pan.y}px))`,
        }}
      >
        <canvas
          ref={canvasRef}
          className={zoom >= 3 ? "pixelated" : ""}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        />
      </div>
      {showBrush && (
        <div
          className="brush-cursor"
          style={{ left: cursor.x - brushPx / 2, top: cursor.y - brushPx / 2, width: brushPx, height: brushPx }}
        />
      )}
      <div className="canvas-info">
        {doc.width} × {doc.height} px · {Math.round(zoom * 100)} %
      </div>
    </div>
  );
}
