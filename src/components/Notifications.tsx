// Notifications (1.0) : les messages éphémères en bas de l'écran, et le centre
// de notifications (cloche) qui garde les 60 derniers messages de la session.

import { Bell, CheckCircle2, AlertTriangle, XCircle, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useExitAnimation } from "../lib/motion";
import { tr } from "../lib/i18n";

export interface Toast {
  id: number;
  text: string;
  kind: "ok" | "error" | "warn";
  ms: number;
  at: number;
}

const ICON = { ok: CheckCircle2, warn: AlertTriangle, error: XCircle };

export function ToastItem({ t, onDismiss }: { t: Toast; onDismiss: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useExitAnimation(ref, 220);
  const Icon = ICON[t.kind];
  return (
    <div ref={ref} className={`toast ${t.kind}`} style={{ "--toast-ms": `${t.ms}ms` } as React.CSSProperties} onClick={onDismiss} title={tr("Clic : fermer")}>
      <Icon size={16} className="toast-icon" />
      <span className="toast-text">{t.text}</span>
      <span className="toast-bar" />
    </div>
  );
}

function ago(at: number) {
  const s = Math.round((Date.now() - at) / 1000);
  if (s < 60) return tr("à l'instant");
  const m = Math.round(s / 60);
  if (m < 60) return tr("il y a {0} min").replace("{0}", String(m));
  return new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function NotifCenter({ items, unread, onOpen, onClear }: { items: Toast[]; unread: number; onOpen: () => void; onClear: () => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("mousedown", down);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("mousedown", down);
      window.removeEventListener("keydown", key);
    };
  }, [open]);
  return (
    <div className="notif" ref={box}>
      <button
        className={`notif-btn ${unread ? "has" : ""} ${open ? "on" : ""}`}
        title={tr("Notifications")}
        onClick={() => {
          setOpen(!open);
          onOpen();
        }}
      >
        <Bell size={16} />
        {unread > 0 && (
          <span key={unread} className="notif-badge">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>
      {open && <NotifPop ref_={pop} items={items} onClear={onClear} onClose={() => setOpen(false)} />}
    </div>
  );
}

function NotifPop({ ref_, items, onClear, onClose }: { ref_: React.RefObject<HTMLDivElement | null>; items: Toast[]; onClear: () => void; onClose: () => void }) {
  useExitAnimation(ref_, 160);
  return (
    <div ref={ref_} className="notif-pop">
      <div className="notif-head">
        <strong>Notifications</strong>
        <span className="grow" />
        {items.length > 0 && (
          <button className="icon" title="Tout effacer" onClick={onClear}>
            <Trash2 size={14} />
          </button>
        )}
        <button className="icon" title="Fermer" onClick={onClose}>
          <X size={14} />
        </button>
      </div>
      {items.length === 0 ? (
        <p className="notif-empty muted">Aucune notification pour l'instant.</p>
      ) : (
        <ul className="notif-list">
          {[...items].reverse().map((t) => {
            const Icon = ICON[t.kind];
            return (
              <li key={t.id} className={t.kind}>
                <Icon size={15} />
                <span className="notif-text">{t.text}</span>
                <span className="notif-time">{ago(t.at)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
