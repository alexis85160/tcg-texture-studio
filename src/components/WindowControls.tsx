import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Copy, Minus, Square, X } from "lucide-react";
import { isDesktop } from "../lib/api";

/** Boutons Réduire / Agrandir / Fermer de la barre de titre intégrée (la barre Windows est masquée). */
export default function WindowControls() {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    if (!isDesktop) return;
    const win = getCurrentWindow();
    const sync = () => win.isMaximized().then(setMaximized).catch(() => {});
    sync();
    const un = win.onResized(sync);
    return () => {
      un.then((f) => f());
    };
  }, []);

  if (!isDesktop) return null;
  const win = getCurrentWindow();
  return (
    <div className="win-controls">
      <button className="win-btn" title="Réduire" onClick={() => win.minimize()}>
        <Minus size={16} strokeWidth={1.6} />
      </button>
      <button className="win-btn" title={maximized ? "Restaurer" : "Agrandir"} onClick={() => win.toggleMaximize()}>
        {maximized ? <Copy size={13} strokeWidth={1.6} style={{ transform: "scaleX(-1)" }} /> : <Square size={13} strokeWidth={1.6} />}
      </button>
      <button className="win-btn close" title="Fermer" onClick={() => win.close()}>
        <X size={17} strokeWidth={1.6} />
      </button>
    </div>
  );
}
