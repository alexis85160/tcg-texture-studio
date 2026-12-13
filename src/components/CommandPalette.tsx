import { Box, CornerDownLeft, Gamepad2, Image as ImageIcon, Search, Zap } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useExitAnimation } from "../lib/motion";
import { listGameTextures, type GameTexture, type TextureEntry } from "../lib/api";
import type { Menu, MenuItem } from "./MenuBar";

interface Entry {
  key: string;
  kind: "action" | "mod" | "game";
  label: string;
  hint?: string;
  shortcut?: string;
  checked?: boolean;
  run: () => void;
}

const RECENT_KEY = "ttsu.palette.recent";
const recentKeys = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
  } catch {
    return [];
  }
};
const pushRecent = (key: string) =>
  localStorage.setItem(RECENT_KEY, JSON.stringify([key, ...recentKeys().filter((k) => k !== key)].slice(0, 8)));

const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");

/** Score de correspondance approximative (plus haut = mieux, -1 = aucun). */
export function fuzzyScore(text: string, query: string): number {
  const t = fold(text);
  const q = fold(query).trim();
  if (!q) return 0;
  const words = q.split(/\s+/);
  let total = 0;
  for (const w of words) {
    const at = t.indexOf(w);
    if (at >= 0) {
      // mot entier trouvé : mieux au début d'un mot
      const start = at === 0 || /[\s›_\-./]/.test(t[at - 1]);
      total += 100 + (start ? 40 : 0) - Math.min(at, 30);
      continue;
    }
    // sinon : lettres dans l'ordre
    let i = 0;
    let gaps = 0;
    let last = -1;
    for (const ch of w) {
      const found = t.indexOf(ch, i);
      if (found < 0) return -1;
      if (last >= 0) gaps += found - last - 1;
      last = found;
      i = found + 1;
    }
    total += Math.max(1, 50 - gaps * 2);
  }
  return total - t.length * 0.05;
}

function flatten(items: MenuItem[], path: string, out: Entry[]) {
  for (const it of items) {
    if ("separator" in it) continue;
    if ("submenu" in it) {
      if (!it.disabled) flatten(it.submenu, `${path} › ${it.label}`, out);
      continue;
    }
    if (it.disabled) continue;
    const label = it.label.replace(/…$/, "");
    out.push({ key: `a:${path} › ${label}`, kind: "action", label, hint: path, shortcut: it.shortcut, checked: it.checked, run: it.onClick });
  }
}

const KIND_ICON = {
  action: <Zap size={14} />,
  mod: <ImageIcon size={14} />,
  game: <Gamepad2 size={14} />,
};
const KIND_LABEL = { action: "Action", mod: "Mod", game: "Jeu" };

/** Palette Ctrl+K : chercher une action des menus, une texture du mod ou du jeu. */
export default function CommandPalette({
  menus,
  textures,
  gameRoot,
  onOpenTexture,
  onOpenGame,
  onClose,
}: {
  menus: Menu[];
  textures: TextureEntry[];
  gameRoot: string | null;
  onOpenTexture: (t: TextureEntry) => void;
  onOpenGame: (t: GameTexture) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [sel, setSel] = useState(0);
  const [game, setGame] = useState<GameTexture[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => inputRef.current?.focus(), []);
  useEffect(() => {
    if (!gameRoot) return;
    let live = true;
    listGameTextures(gameRoot)
      .then((l) => live && setGame(l))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [gameRoot]);

  const all = useMemo(() => {
    const out: Entry[] = [];
    for (const m of menus) flatten(m.items, m.label, out);
    for (const t of textures)
      out.push({ key: `m:${t.path}`, kind: "mod", label: t.name, hint: t.relPath, run: () => onOpenTexture(t) });
    for (const t of game)
      out.push({
        key: `g:${t.path}`,
        kind: "game",
        label: t.name,
        hint: t.hasModel ? `Nouveau projet · modèle 3D : ${t.models[0] ?? ""}` : "Nouveau projet depuis l'original",
        run: () => onOpenGame(t),
      });
    return out;
  }, [menus, textures, game, onOpenTexture, onOpenGame]);

  const results = useMemo(() => {
    // Préfixes : ">" actions seulement, "@" textures du mod, "#" textures du jeu.
    let q = query;
    let only: Entry["kind"] | null = null;
    if (q.startsWith(">")) [only, q] = ["action", q.slice(1)];
    else if (q.startsWith("@")) [only, q] = ["mod", q.slice(1)];
    else if (q.startsWith("#")) [only, q] = ["game", q.slice(1)];
    const pool = only ? all.filter((e) => e.kind === only) : all;
    if (!q.trim()) {
      const rec = recentKeys();
      const recent = rec.map((k) => pool.find((e) => e.key === k)).filter((e): e is Entry => !!e);
      const rest = pool.filter((e) => !rec.includes(e.key) && (only || e.kind === "action"));
      return [...recent, ...rest].slice(0, 60);
    }
    const bias = { action: 12, mod: 6, game: 0 };
    return pool
      .map((e) => ({ e, s: fuzzyScore(`${e.label} ${e.kind === "action" ? e.hint ?? "" : ""}`, q) }))
      .filter((x) => x.s >= 0)
      .map((x) => ({ ...x, s: x.s + bias[x.e.kind] + Math.max(0, fuzzyScore(x.e.label, q)) }))
      .sort((a, b) => b.s - a.s)
      .slice(0, 60)
      .map((x) => x.e);
  }, [all, query]);

  useEffect(() => setSel(0), [query]);
  useEffect(() => {
    listRef.current?.querySelector(".pal-item.sel")?.scrollIntoView({ block: "nearest" });
  }, [sel]);

  const run = (e: Entry | undefined) => {
    if (!e) return;
    pushRecent(e.key);
    onClose();
    // laisse la palette se fermer avant d'ouvrir un dialogue
    setTimeout(e.run, 0);
  };

  const onKey = (ev: React.KeyboardEvent) => {
    if (ev.key === "ArrowDown") setSel((s) => Math.min(results.length - 1, s + 1));
    else if (ev.key === "ArrowUp") setSel((s) => Math.max(0, s - 1));
    else if (ev.key === "PageDown") setSel((s) => Math.min(results.length - 1, s + 8));
    else if (ev.key === "PageUp") setSel((s) => Math.max(0, s - 8));
    else if (ev.key === "Enter") run(results[sel]);
    else if (ev.key === "Escape") onClose();
    else return;
    ev.preventDefault();
    ev.stopPropagation();
  };
  const exitRef = useRef<HTMLDivElement>(null);
  useExitAnimation(exitRef, 160);

  return (
    <div ref={exitRef} className="pal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="pal" onKeyDown={onKey}>
        <div className="pal-input">
          <Search size={16} />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Chercher une action, une texture du mod ou du jeu…"
            spellCheck={false}
          />
          <kbd>Échap</kbd>
        </div>
        <div className="pal-list" ref={listRef}>
          {!query && results.length > 0 && <div className="pal-head">Récents et actions</div>}
          {results.length === 0 && <div className="pal-empty">Rien trouvé pour « {query} ».</div>}
          {results.map((e, i) => (
            <button
              key={e.key}
              className={`pal-item ${i === sel ? "sel" : ""}`}
              onMouseMove={() => i !== sel && setSel(i)}
              onClick={() => run(e)}
            >
              <span className={`pal-ico ${e.kind}`}>{KIND_ICON[e.kind]}</span>
              <span className="pal-text">
                <span className="pal-label">
                  {e.label}
                  {e.checked ? " ✓" : ""}
                </span>
                {e.hint && <span className="pal-hint">{e.hint}</span>}
              </span>
              {e.shortcut && <kbd>{e.shortcut}</kbd>}
              <span className={`pal-kind ${e.kind}`}>{KIND_LABEL[e.kind]}</span>
            </button>
          ))}
        </div>
        <div className="pal-foot">
          <span>
            <CornerDownLeft size={12} /> ouvrir
          </span>
          <span>↑↓ choisir</span>
          <span>
            <b>&gt;</b> actions · <b>@</b> mod · <b>#</b> jeu
          </span>
          <span className="grow" />
          <span>
            <Box size={12} /> {textures.length} mod · {game.length} jeu
          </span>
        </div>
      </div>
    </div>
  );
}
