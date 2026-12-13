/**
 * Phase 15 : raccourcis clavier personnalisables. Chaque commande des menus a
 * un identifiant « Menu › Commande » ; l'utilisateur peut lui donner une
 * touche, changer celle par défaut ou la retirer.
 */
import type { Menu, MenuItem } from "../components/MenuBar";

export interface ShortcutItem {
  id: string;
  /** Chemin lisible : « Effets › Flou gaussien… ». */
  path: string[];
  def?: string;
  run?: () => void;
  disabled?: boolean;
}

const KEY_NAMES: Record<string, string> = {
  " ": "Espace",
  arrowup: "Haut",
  arrowdown: "Bas",
  arrowleft: "Gauche",
  arrowright: "Droite",
  delete: "Suppr",
  backspace: "Retour",
  enter: "Entrée",
  tab: "Tab",
  home: "Début",
  end: "Fin",
  pageup: "PgPréc",
  pagedown: "PgSuiv",
  insert: "Inser",
};

/** « Ctrl+Maj+E » depuis un appui de touche ; null pour une touche de modification seule. */
export function comboFromEvent(e: KeyboardEvent): string | null {
  const k = e.key;
  if (["Control", "Shift", "Alt", "Meta", "AltGraph", "CapsLock", "Dead", "Unidentified"].includes(k)) return null;
  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push("Ctrl");
  if (e.altKey) parts.push("Alt");
  if (e.shiftKey) parts.push("Maj");
  const low = k.toLowerCase();
  let name = KEY_NAMES[low] ?? (k.length === 1 ? k.toUpperCase() : k);
  // Avec Maj, certaines touches changent de caractère : on garde la touche physique pour les chiffres.
  if (e.shiftKey && /^Digit\d$/.test(e.code)) name = e.code.slice(5);
  parts.push(name);
  return parts.join("+");
}

/** Forme comparable d'un raccourci (insensible à la casse, aux espaces et aux alias). */
export function normCombo(s: string | undefined | null) {
  if (!s) return "";
  return s
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/shift/g, "maj")
    .replace(/cmd|meta|control/g, "ctrl")
    .replace(/del(ete)?$/, "suppr")
    .split("+")
    .sort((a, b) => order(a) - order(b) || a.localeCompare(b))
    .join("+");
}

function order(p: string) {
  return p === "ctrl" ? 0 : p === "alt" ? 1 : p === "maj" ? 2 : 3;
}

/** Toutes les commandes des menus (sous-menus compris). */
export function flattenMenus(menus: Menu[]): ShortcutItem[] {
  const out: ShortcutItem[] = [];
  const walk = (items: MenuItem[], path: string[]) => {
    for (const it of items) {
      if ("separator" in it) continue;
      if ("submenu" in it) walk(it.submenu, [...path, it.label]);
      else out.push({ id: [...path, it.label].join(" › "), path: [...path, it.label], def: it.shortcut, run: it.onClick, disabled: it.disabled });
    }
  };
  for (const m of menus) walk(m.items, [m.label]);
  return out;
}

export function effectiveShortcut(item: ShortcutItem, custom: Record<string, string> | undefined) {
  const c = custom?.[item.id];
  return c !== undefined ? c : item.def ?? "";
}

/** Menus avec les raccourcis personnalisés affichés. */
export function withShortcuts(menus: Menu[], custom: Record<string, string> | undefined): Menu[] {
  if (!custom || !Object.keys(custom).length) return menus;
  const map = (items: MenuItem[], path: string[]): MenuItem[] =>
    items.map((it) => {
      if ("separator" in it) return it;
      if ("submenu" in it) return { ...it, submenu: map(it.submenu, [...path, it.label]) };
      const id = [...path, it.label].join(" › ");
      const c = custom[id];
      return c !== undefined ? { ...it, shortcut: c || undefined } : it;
    });
  return menus.map((m) => ({ ...m, items: map(m.items, [m.label]) }));
}

/**
 * Que faire d'un appui de touche :
 * - "run" : une commande a reçu ce raccourci (personnalisé) ;
 * - "block" : c'était le raccourci par défaut d'une commande qui en a changé ;
 * - null : rien de spécial, le comportement normal s'applique.
 */
export function resolveShortcut(combo: string, items: ShortcutItem[], custom: Record<string, string> | undefined): { action: "run"; item: ShortcutItem } | { action: "block" } | null {
  if (!custom) return null;
  const n = normCombo(combo);
  for (const it of items) {
    const c = custom[it.id];
    if (c && normCombo(c) === n) return { action: "run", item: it };
  }
  for (const it of items) {
    if (it.def && normCombo(it.def) === n && custom[it.id] !== undefined) return { action: "block" };
  }
  return null;
}
