import { useEffect, useRef, useState } from "react";
import { Check, ChevronRight } from "lucide-react";
import { useExitAnimation } from "../lib/motion";

export type MenuItem =
  | { label: string; shortcut?: string; onClick: () => void; disabled?: boolean; checked?: boolean }
  | { separator: true }
  | { label: string; submenu: MenuItem[]; disabled?: boolean };

export interface Menu {
  label: string;
  items: MenuItem[];
}

function MenuPop({ items, close }: { items: MenuItem[]; close: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useExitAnimation(ref, 160);
  return (
    <div ref={ref} className="menu-pop">
      <Items items={items} close={close} />
    </div>
  );
}

function Items({ items, close }: { items: MenuItem[]; close: () => void }) {
  return (
    <div className="menu-list">
      {items.map((item, i) => {
        if ("separator" in item) return <div key={i} className="menu-sep" />;
        if ("submenu" in item) {
          return (
            <div key={i} className={`menu-item has-sub ${item.disabled || !item.submenu.length ? "disabled" : ""}`}>
              <span>{item.label}</span>
              <span className="menu-arrow"><ChevronRight size={14} /></span>
              {item.submenu.length > 0 && !item.disabled && (
                <div className="submenu">
                  <Items items={item.submenu} close={close} />
                </div>
              )}
            </div>
          );
        }
        return (
          <button
            key={i}
            className="menu-item"
            disabled={item.disabled}
            onClick={() => {
              close();
              item.onClick();
            }}
          >
            <span className="menu-check">{item.checked ? <Check size={14} /> : null}</span>
            <span className="grow">{item.label}</span>
            {item.shortcut && <span className="menu-shortcut">{item.shortcut}</span>}
          </button>
        );
      })}
    </div>
  );
}

export default function MenuBar({ menus }: { menus: Menu[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open === null) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(null);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="menubar" ref={ref}>
      {menus.map((m, i) => (
        <div key={m.label} className="menu-root">
          <button
            className={`menu-title ${open === i ? "open" : ""}`}
            onClick={() => setOpen(open === i ? null : i)}
            onMouseEnter={() => open !== null && setOpen(i)}
          >
            {m.label}
          </button>
          {open === i && <MenuPop items={m.items} close={() => setOpen(null)} />}
        </div>
      ))}
    </div>
  );
}
