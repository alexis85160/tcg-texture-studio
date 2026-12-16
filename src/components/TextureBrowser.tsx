import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useExitAnimation } from "../lib/motion";
import {
  ArrowDownAZ,
  Box,
  Clipboard,
  Clock,
  FolderOpen,
  Gamepad2,
  HardDrive,
  History,
  LayoutGrid,
  List,
  Package,
  Plus,
  Power,
  RefreshCw,
  Search,
  ShieldAlert,
  Star,
  X,
} from "lucide-react";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import {
  defaultAssetsDir,
  fileUrl,
  isDesktop,
  listGameTextures,
  saveAssetsDir,
  savedAssetsDir,
  thumbnail,
  type GameTexture,
  type ModIssue,
  type TextureEntry,
} from "../lib/api";

export type BrowserTab = "mod" | "game";

interface Props {
  textures: TextureEntry[];
  loading: boolean;
  activePath: string | null;
  onOpen: (t: TextureEntry) => void;
  onRefresh: () => void;
  onReveal: () => void;
  tab: BrowserTab;
  onTab: (t: BrowserTab) => void;
  gameDir: string | null;
  onCreateFromGame: (t: GameTexture) => void;
  /** Problèmes trouvés par la vérification du mod, par chemin (en minuscules). */
  issues?: Map<string, ModIssue[]>;
  onCheck?: () => void;
  /** Met en pause ou réactive une texture du mod (`.png` ↔ `.png.off`). */
  onToggle?: (t: TextureEntry) => void;
  /** Versions précédentes (sauvegardes) d'une texture du mod. */
  onHistory?: (t: TextureEntry) => void;
}

const SEV_RANK = { error: 0, warning: 1, info: 2 } as const;
function IssueDot({ list, inline }: { list: ModIssue[] | undefined; inline?: boolean }) {
  if (!list?.length) return null;
  const worst = [...list].sort((a, b) => SEV_RANK[a.severity] - SEV_RANK[b.severity])[0];
  return (
    <span className={`issue-dot ${worst.severity} ${inline ? "inline" : ""}`} title={list.map((i) => i.message).join("\n")}>
      {worst.severity === "info" ? "i" : "!"}
    </span>
  );
}

type Sort = "name" | "recent" | "size";
type ViewMode = "grid" | "list";

/** Cartes techniques (normales, masques…) masquées par défaut : rarement celles qu'on veut repeindre. */
const TECH_MAP = /(normal|_nrm|_nor$|_n$|_n_|spec|specular|metal|rough|_ao$|_ao_|occlusion|mask|height|_disp|emission|emissive|_mra$|_ms$|_mt$|_orm$)/i;
const PAGE = 120;
const PREFS_KEY = "ttsu.browser";
const FAVS_KEY = "ttsu.favorites";

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} Ko`;
  return `${(bytes / 1024 / 1024).toFixed(1)} Mo`;
}

function formatDate(ms: number) {
  if (!ms) return "";
  const d = new Date(ms);
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  return d.toLocaleDateString("fr-FR", { day: "2-digit", month: "short" });
}

// ---------- préférences et favoris (partagés entre les deux onglets) ----------

interface Prefs {
  view: ViewMode;
  thumb: number;
  sort: Sort;
}
const DEFAULT_PREFS: Prefs = { view: "grid", thumb: 110, sort: "name" };

function usePrefs() {
  const [prefs, setPrefs] = useState<Prefs>(() => {
    try {
      return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}") };
    } catch {
      return DEFAULT_PREFS;
    }
  });
  const set = useCallback((p: Partial<Prefs>) => {
    setPrefs((old) => {
      const next = { ...old, ...p };
      localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      return next;
    });
  }, []);
  return [prefs, set] as const;
}

function useFavorites() {
  const [favs, setFavs] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(FAVS_KEY) ?? "[]"));
    } catch {
      return new Set();
    }
  });
  const toggle = useCallback((name: string) => {
    setFavs((old) => {
      const next = new Set(old);
      const k = name.toLowerCase();
      if (next.has(k)) next.delete(k);
      else next.add(k);
      localStorage.setItem(FAVS_KEY, JSON.stringify([...next]));
      return next;
    });
  }, []);
  const has = useCallback((name: string) => favs.has(name.toLowerCase()), [favs]);
  return { has, toggle, count: favs.size };
}
type Favs = ReturnType<typeof useFavorites>;

// ---------- miniatures (réduites et mises en cache côté Rust) ----------

const thumbCache = new Map<string, string>();
const queue: (() => Promise<void>)[] = [];
let running = 0;
function schedule(job: () => Promise<void>) {
  queue.push(job);
  pump();
}
function pump() {
  while (running < 4 && queue.length) {
    const job = queue.shift()!;
    running++;
    job().finally(() => {
      running--;
      pump();
    });
  }
}

export function Thumb({ path, version }: { path: string; version?: number }) {
  const key = `${path}|${version ?? 0}`;
  const [src, setSrc] = useState<string | null>(() => (isDesktop ? thumbCache.get(key) ?? null : fileUrl(path, version)));
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (src) return;
    const el = ref.current;
    if (!el) return;
    let cancelled = false;
    const obs = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        obs.disconnect();
        schedule(async () => {
          if (cancelled) return;
          try {
            const p = await thumbnail(path, 256);
            const url = fileUrl(p, version);
            thumbCache.set(key, url);
            if (!cancelled) setSrc(url);
          } catch {
            if (!cancelled) setSrc(fileUrl(path, version));
          }
        });
      },
      { rootMargin: "200px" },
    );
    obs.observe(el);
    return () => {
      cancelled = true;
      obs.disconnect();
    };
  }, [src, key, path, version]);

  return (
    <div ref={ref} className={`thumb checker ${src ? "" : "loading"}`}>
      {src && <img src={src} loading="lazy" decoding="async" alt="" draggable={false} />}
    </div>
  );
}

// ---------- menu contextuel ----------

export interface CtxItem {
  label: string;
  icon?: React.ReactNode;
  onClick: () => void;
  hidden?: boolean;
}
export interface Ctx {
  x: number;
  y: number;
  items: CtxItem[];
}

export function ContextMenu({ ctx, onClose }: { ctx: Ctx; onClose: () => void }) {
  useEffect(() => {
    const close = () => onClose();
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("pointerdown", close);
    window.addEventListener("blur", close);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("blur", close);
      window.removeEventListener("keydown", key);
    };
  }, [onClose]);
  const exitRef = useRef<HTMLDivElement>(null);
  useExitAnimation(exitRef, 140);
  const items = ctx.items.filter((i) => !i.hidden);
  const x = Math.min(ctx.x, window.innerWidth - 250);
  const y = Math.min(ctx.y, window.innerHeight - items.length * 32 - 16);
  return (
    <div ref={exitRef} className="ctx-menu" style={{ left: x, top: y }} onPointerDown={(e) => e.stopPropagation()}>
      {items.map((i) => (
        <button
          key={i.label}
          onClick={() => {
            onClose();
            i.onClick();
          }}
        >
          <span className="ctx-icon">{i.icon}</span>
          {i.label}
        </button>
      ))}
    </div>
  );
}

const copy = (text: string) => navigator.clipboard?.writeText(text).catch(() => {});
const reveal = (path: string) => isDesktop && revealItemInDir(path).catch(() => {});

// ---------- composant principal ----------

export default function TextureBrowser(props: Props) {
  const { tab, onTab } = props;
  const [prefs, setPrefs] = usePrefs();
  const favs = useFavorites();
  const [ctx, setCtx] = useState<Ctx | null>(null);
  const [gameQuery, setGameQuery] = useState("");
  const closeCtx = useCallback(() => setCtx(null), []);

  const findInGame = (name: string) => {
    setGameQuery(name);
    onTab("game");
  };

  return (
    <div className="browser" style={{ "--thumb": `${prefs.thumb}px` } as React.CSSProperties}>
      <div className="seg browser-tabs" role="tablist">
        <button role="tab" className={tab === "mod" ? "chip on" : "chip"} onClick={() => onTab("mod")} title="Textures déjà présentes dans le mod">
          <Package size={14} /> Mod <span className="tab-count">{props.textures.length}</span>
        </button>
        <button role="tab" className={tab === "game" ? "chip on" : "chip"} onClick={() => onTab("game")} title="Textures d'origine du jeu (export AssetRipper)">
          <Gamepad2 size={14} /> Jeu
        </button>
      </div>
      {tab === "mod" ? (
        <ModTab {...props} prefs={prefs} setPrefs={setPrefs} favs={favs} setCtx={setCtx} findInGame={findInGame} />
      ) : (
        <GameTab {...props} prefs={prefs} setPrefs={setPrefs} favs={favs} setCtx={setCtx} query={gameQuery} setQuery={setGameQuery} />
      )}
      {ctx && <ContextMenu ctx={ctx} onClose={closeCtx} />}
    </div>
  );
}

interface Shared {
  prefs: Prefs;
  setPrefs: (p: Partial<Prefs>) => void;
  favs: Favs;
  setCtx: (c: Ctx) => void;
}

/** Barre commune : recherche, tri, favoris, vue grille/liste et taille des vignettes. */
function Toolbar({
  query,
  setQuery,
  placeholder,
  prefs,
  setPrefs,
  favOnly,
  setFavOnly,
  sorts,
}: {
  query: string;
  setQuery: (q: string) => void;
  placeholder: string;
  prefs: Prefs;
  setPrefs: (p: Partial<Prefs>) => void;
  favOnly: boolean;
  setFavOnly: (v: boolean) => void;
  sorts: Sort[];
}) {
  const sortInfo: Record<Sort, { label: string; icon: React.ReactNode }> = {
    name: { label: "Trier par nom", icon: <ArrowDownAZ size={15} /> },
    recent: { label: "Trier par date de modification", icon: <Clock size={15} /> },
    size: { label: "Trier par taille", icon: <HardDrive size={15} /> },
  };
  const sort = sorts.includes(prefs.sort) ? prefs.sort : sorts[0];
  const nextSort = sorts[(sorts.indexOf(sort) + 1) % sorts.length];
  return (
    <>
      <div className="search-box">
        <Search size={14} className="search-icon" />
        <input className="search" placeholder={placeholder} value={query} onChange={(e) => setQuery(e.target.value)} />
        {query && (
          <button className="icon search-clear" title="Effacer" onClick={() => setQuery("")}>
            <X size={13} />
          </button>
        )}
      </div>
      <div className="browser-tools">
        <button className="icon" title={`${sortInfo[sort].label} (cliquer pour changer)`} onClick={() => setPrefs({ sort: nextSort })}>
          {sortInfo[sort].icon}
        </button>
        <button className={`icon ${favOnly ? "active-btn" : ""}`} title="Afficher seulement les favoris" onClick={() => setFavOnly(!favOnly)}>
          <Star size={15} fill={favOnly ? "currentColor" : "none"} />
        </button>
        <span className="tools-sep" />
        <button className={`icon ${prefs.view === "grid" ? "active-btn" : ""}`} title="Vue en grille" onClick={() => setPrefs({ view: "grid" })}>
          <LayoutGrid size={15} />
        </button>
        <button className={`icon ${prefs.view === "list" ? "active-btn" : ""}`} title="Vue en liste" onClick={() => setPrefs({ view: "list" })}>
          <List size={15} />
        </button>
        {prefs.view === "grid" && (
          <input
            className="thumb-size"
            type="range"
            min={70}
            max={220}
            step={10}
            value={prefs.thumb}
            title="Taille des vignettes"
            onChange={(e) => setPrefs({ thumb: +e.target.value })}
          />
        )}
      </div>
    </>
  );
}

function FavStar({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <span
      role="button"
      className={`fav-star ${on ? "on" : ""}`}
      title={on ? "Retirer des favoris" : "Ajouter aux favoris"}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
    >
      <Star size={13} fill={on ? "currentColor" : "none"} />
    </span>
  );
}

function ModTab({ textures, loading, activePath, onOpen, onRefresh, onReveal, prefs, setPrefs, favs, setCtx, findInGame, issues, onCheck, onToggle, onHistory }: Props & Shared & { findInGame: (n: string) => void }) {
  const [query, setQuery] = useState("");
  const [folder, setFolder] = useState("");
  const [favOnly, setFavOnly] = useState(false);
  const [problemsOnly, setProblemsOnly] = useState(false);
  const [offOnly, setOffOnly] = useState(false);
  const offCount = useMemo(() => textures.filter((t) => t.disabled).length, [textures]);
  useEffect(() => {
    if (!offCount) setOffOnly(false);
  }, [offCount]);
  const issueOf = (t: TextureEntry) => issues?.get(t.path.toLowerCase());
  const problemCount = useMemo(
    () => textures.filter((t) => issues?.get(t.path.toLowerCase())?.some((i) => i.severity !== "info")).length,
    [textures, issues],
  );

  const folders = useMemo(() => {
    const set = new Set<string>();
    textures.forEach((t) => {
      const i = t.relPath.lastIndexOf("/");
      if (i > 0) set.add(t.relPath.slice(0, i));
    });
    return [...set].sort();
  }, [textures]);

  const sort = (["name", "recent", "size"] as Sort[]).includes(prefs.sort) ? prefs.sort : "name";
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = textures.filter(
      (t) =>
        (!folder || t.relPath.startsWith(folder + "/")) &&
        (!q || t.relPath.toLowerCase().includes(q)) &&
        (!favOnly || favs.has(t.name)) &&
        (!problemsOnly || !!issues?.get(t.path.toLowerCase())?.length) &&
        (!offOnly || t.disabled),
    );
    if (sort === "recent") list.sort((a, b) => b.modified - a.modified);
    else if (sort === "size") list.sort((a, b) => b.size - a.size);
    else list.sort((a, b) => a.relPath.localeCompare(b.relPath, "fr", { sensitivity: "base" }));
    return list;
  }, [textures, query, folder, favOnly, favs, sort, problemsOnly, offOnly, issues]);

  const menu = (e: React.MouseEvent, t: TextureEntry) => {
    e.preventDefault();
    setCtx({
      x: e.clientX,
      y: e.clientY,
      items: [
        { label: "Ouvrir", icon: <FolderOpen size={14} />, onClick: () => onOpen(t) },
        { label: "Voir l'original dans le jeu", icon: <Gamepad2 size={14} />, onClick: () => findInGame(t.name) },
        { label: favs.has(t.name) ? "Retirer des favoris" : "Ajouter aux favoris", icon: <Star size={14} />, onClick: () => favs.toggle(t.name) },
        {
          label: t.disabled ? "Réactiver dans le jeu" : "Désactiver dans le jeu (sans supprimer)",
          icon: <Power size={14} />,
          onClick: () => onToggle?.(t),
          hidden: !onToggle,
        },
        { label: "Versions précédentes…", icon: <History size={14} />, onClick: () => onHistory?.(t), hidden: !onHistory },
        { label: "Copier le nom", icon: <Clipboard size={14} />, onClick: () => copy(t.name) },
        { label: "Afficher dans l'Explorateur", icon: <FolderOpen size={14} />, onClick: () => reveal(t.path), hidden: !isDesktop },
      ],
    });
  };

  return (
    <>
      <div className="panel-head">
        <span className="muted small">objects_textures</span>
        <div className="row gap-s">
          {problemCount > 0 && (
            <button
              className={`problems-btn ${problemsOnly ? "on" : ""}`}
              title={`${problemCount} texture(s) que le jeu ignorera ou affichera mal. Clic : n'afficher qu'elles. Double-clic : vérifier le mod.`}
              onClick={() => setProblemsOnly((v) => !v)}
              onDoubleClick={onCheck}
            >
              <ShieldAlert size={14} /> {problemCount}
            </button>
          )}
          {offCount > 0 && (
            <button
              className={`problems-btn off-btn ${offOnly ? "on" : ""}`}
              title={`${offCount} texture(s) désactivée(s) : le jeu les ignore. Clic : n'afficher qu'elles. Clic droit sur une texture pour la réactiver.`}
              onClick={() => setOffOnly((v) => !v)}
            >
              <Power size={14} /> {offCount}
            </button>
          )}
          <button className="icon" title="Actualiser la liste" onClick={onRefresh}><RefreshCw size={15} /></button>
          <button className="icon" title="Ouvrir le dossier dans l'Explorateur" onClick={onReveal}><FolderOpen size={15} /></button>
        </div>
      </div>
      <Toolbar
        query={query}
        setQuery={setQuery}
        placeholder="Rechercher dans le mod…"
        prefs={prefs}
        setPrefs={setPrefs}
        favOnly={favOnly}
        setFavOnly={setFavOnly}
        sorts={["name", "recent", "size"]}
      />
      {folders.length > 0 && (
        <select value={folder} onChange={(e) => setFolder(e.target.value)}>
          <option value="">Tous les dossiers</option>
          {folders.map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
        </select>
      )}
      <div className="muted small">
        {loading ? "Chargement…" : `${filtered.length} texture${filtered.length > 1 ? "s" : ""}`}
      </div>
      <div className={prefs.view === "grid" ? "texture-grid" : "texture-list"}>
        {filtered.map((t) => (
          <button
            key={t.path}
            className={`texture-card ${activePath === t.path ? "active" : ""} ${t.disabled ? "off" : ""}`}
            onClick={() => onOpen(t)}
            onContextMenu={(e) => menu(e, t)}
            title={`${t.relPath}${t.disabled ? "\nDÉSACTIVÉE : le jeu l'ignore (clic droit pour la réactiver)" : ""}\n${formatSize(t.size)} · modifiée ${new Date(t.modified).toLocaleString("fr-FR")}`}
          >
            <Thumb path={t.path} version={t.modified} />
            <span className="card-text">
              <span className="texture-name">{t.name}</span>
              {prefs.view === "list" && (
                <span className="muted tiny">
                  {formatSize(t.size)} · {formatDate(t.modified)}
                  {t.relPath.includes("/") ? ` · ${t.relPath.slice(0, t.relPath.lastIndexOf("/"))}` : ""}
                </span>
              )}
            </span>
            <FavStar on={favs.has(t.name)} onToggle={() => favs.toggle(t.name)} />
            <IssueDot list={issueOf(t)} inline={prefs.view === "list"} />
            {t.disabled && <span className="off-badge">OFF</span>}
          </button>
        ))}
        {!loading && textures.length === 0 && (
          <p className="muted small empty">
            Aucune texture dans <code>objects_textures</code> pour l'instant. Va dans l'onglet « Jeu » pour partir d'une texture
            d'origine.
          </p>
        )}
        {!loading && textures.length > 0 && filtered.length === 0 && <p className="muted small empty">Aucun résultat.</p>}
      </div>
    </>
  );
}

let cache: { root: string; list: GameTexture[] } | null = null;

function GameTab({
  textures,
  gameDir,
  onCreateFromGame,
  onOpen,
  prefs,
  setPrefs,
  favs,
  setCtx,
  query,
  setQuery,
}: Props & Shared & { query: string; setQuery: (q: string) => void }) {
  const [, setPicked] = useState(0);
  const root = savedAssetsDir() ?? (gameDir ? defaultAssetsDir(gameDir) : null);
  const pickRoot = async () => {
    const dir = await openDialog({ directory: true, title: "Dossier de l'export AssetRipper du jeu" });
    if (typeof dir === "string") {
      saveAssetsDir(dir);
      setPicked((n) => n + 1);
    }
  };
  const [list, setList] = useState<GameTexture[] | null>(cache && cache.root === root ? cache.list : null);
  const [status, setStatus] = useState("");
  const [withModel, setWithModel] = useState(true);
  const [hideTech, setHideTech] = useState(true);
  const [favOnly, setFavOnly] = useState(false);
  const [category, setCategory] = useState("");
  const [modState, setModState] = useState<"" | "todo" | "done">("");
  const [shown, setShown] = useState(PAGE);

  const load = useCallback(
    async (force = false) => {
      if (!root) return;
      if (!force && cache && cache.root === root) {
        setList(cache.list);
        return;
      }
      setStatus("Lecture de l'export du jeu… (la première fois peut prendre un moment)");
      try {
        const l = await listGameTextures(root);
        cache = { root, list: l };
        setList(l);
        setStatus("");
      } catch (e) {
        setList(null);
        setStatus(`Export introuvable ou illisible : ${e instanceof Error ? e.message : e}`);
      }
    },
    [root],
  );

  useEffect(() => {
    load();
  }, [load]);

  const modByName = useMemo(() => new Map(textures.map((t) => [t.name.toLowerCase(), t])), [textures]);

  // Catégories : premier mot significatif du nom (T_CardBox_Destiny → CardBox).
  const catOf = (n: string) => {
    const parts = n.replace(/^(t|tex|ui|spr|m)_/i, "").split(/[_\s-]+/);
    const first = parts[0] || n;
    return first.replace(/\d+$/, "").slice(0, 24) || first;
  };
  const categories = useMemo(() => {
    if (!list) return [];
    const counts = new Map<string, number>();
    list.forEach((t) => {
      if (withModel && !t.hasModel) return;
      const c = catOf(t.name);
      counts.set(c, (counts.get(c) ?? 0) + 1);
    });
    return [...counts.entries()].filter(([, n]) => n >= 3).sort((a, b) => a[0].localeCompare(b[0], "fr", { sensitivity: "base" }));
  }, [list, withModel]);

  const sort = prefs.sort === "size" ? "size" : "name";
  const filtered = useMemo(() => {
    if (!list) return [];
    const q = query.trim().toLowerCase();
    const out = list.filter(
      (t) =>
        (!withModel || t.hasModel) &&
        (!hideTech || !TECH_MAP.test(t.name)) &&
        (!favOnly || favs.has(t.name)) &&
        (!category || catOf(t.name) === category) &&
        (!modState || modByName.has(t.name.toLowerCase()) === (modState === "done")) &&
        (!q || t.name.toLowerCase().includes(q) || t.models.some((m) => m.toLowerCase().includes(q))),
    );
    if (sort === "size") out.sort((a, b) => b.size - a.size);
    return out;
  }, [list, query, withModel, hideTech, favOnly, favs, category, sort, modState, modByName]);

  // Avancement : combien de textures de la sélection (sans le filtre moddées / à faire) sont déjà dans le mod.
  const progress = useMemo(() => {
    if (!list) return null;
    const scope = list.filter(
      (t) => (!withModel || t.hasModel) && (!hideTech || !TECH_MAP.test(t.name)) && (!category || catOf(t.name) === category),
    );
    const done = scope.filter((t) => modByName.has(t.name.toLowerCase())).length;
    return { done, total: scope.length };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, withModel, hideTech, category, modByName]);

  useEffect(() => setShown(PAGE), [query, withModel, hideTech, favOnly, category, modState]);

  if (!root) {
    return (
      <div className="muted small empty">
        <p>
          Dossier du jeu introuvable : l'export du jeu est cherché dans <code>Card Shop Simulator_Data\assetripper</code>.
          Choisis le dossier de l'export ici (ou dans la vue 3D, section « Modèles du jeu »).
        </p>
        <button onClick={pickRoot}>
          <FolderOpen size={14} /> Choisir le dossier de l'export…
        </button>
      </div>
    );
  }

  const menu = (e: React.MouseEvent, t: GameTexture) => {
    e.preventDefault();
    const inMod = modByName.get(t.name.toLowerCase());
    setCtx({
      x: e.clientX,
      y: e.clientY,
      items: [
        { label: "Créer un projet à partir de cette texture", icon: <Plus size={14} />, onClick: () => onCreateFromGame(t) },
        { label: "Ouvrir la version du mod", icon: <Package size={14} />, onClick: () => inMod && onOpen(inMod), hidden: !inMod },
        { label: favs.has(t.name) ? "Retirer des favoris" : "Ajouter aux favoris", icon: <Star size={14} />, onClick: () => favs.toggle(t.name) },
        { label: "Copier le nom", icon: <Clipboard size={14} />, onClick: () => copy(t.name) },
        { label: "Afficher dans l'Explorateur", icon: <FolderOpen size={14} />, onClick: () => reveal(t.path), hidden: !isDesktop },
      ],
    });
  };

  return (
    <>
      <div className="panel-head">
        <span className="muted small" title={root}>Textures d'origine</span>
        <button className="icon" title="Relire l'export du jeu" onClick={() => load(true)}>
          <RefreshCw size={15} />
        </button>
      </div>
      <Toolbar
        query={query}
        setQuery={setQuery}
        placeholder="Rechercher (texture ou modèle)…"
        prefs={prefs}
        setPrefs={setPrefs}
        favOnly={favOnly}
        setFavOnly={setFavOnly}
        sorts={["name", "size"]}
      />
      <div className="seg">
        <button className={withModel ? "chip on" : "chip"} onClick={() => setWithModel(true)}>Avec modèle 3D</button>
        <button className={!withModel ? "chip on" : "chip"} onClick={() => setWithModel(false)}>Toutes</button>
      </div>
      {categories.length > 1 && (
        <select value={category} onChange={(e) => setCategory(e.target.value)} title="Famille de textures (d'après le nom)">
          <option value="">Toutes les familles</option>
          {categories.map(([c, n]) => (
            <option key={c} value={c}>
              {c} ({n})
            </option>
          ))}
        </select>
      )}
      <div className="seg">
        <button className={modState === "" ? "chip on" : "chip"} onClick={() => setModState("")}>Toutes</button>
        <button className={modState === "todo" ? "chip on" : "chip"} onClick={() => setModState("todo")} title="Textures que ton mod ne remplace pas encore">
          À faire
        </button>
        <button className={modState === "done" ? "chip on" : "chip"} onClick={() => setModState("done")} title="Textures déjà remplacées par ton mod">
          Déjà moddées
        </button>
      </div>
      {progress && progress.total > 0 && (
        <div className="mod-progress" title={`${progress.done} texture(s) sur ${progress.total} déjà remplacées par ton mod${category ? ` dans la famille ${category}` : ""}`}>
          <div className="mod-progress-bar">
            <div style={{ width: `${(progress.done / progress.total) * 100}%` }} />
          </div>
          <span className="muted tiny">
            {progress.done} / {progress.total} moddées{category ? ` · ${category}` : ""}
          </span>
        </div>
      )}
      <label className="row gap-s small">
        <input type="checkbox" checked={hideTech} onChange={(e) => setHideTech(e.target.checked)} />
        Masquer les cartes techniques (normales, masques…)
      </label>
      <div className="muted small">
        {status || (list ? `${filtered.length} texture${filtered.length > 1 ? "s" : ""} · clic : nouveau projet · clic droit : options` : "")}
      </div>
      <div className={prefs.view === "grid" ? "texture-grid" : "texture-list"}>
        {filtered.slice(0, shown).map((t) => {
          const inMod = modByName.has(t.name.toLowerCase());
          return (
            <button
              key={t.path}
              className="texture-card game-card"
              onClick={() => onCreateFromGame(t)}
              onContextMenu={(e) => menu(e, t)}
              title={`${t.name}\n${formatSize(t.size)}${t.models.length ? `\nModèles : ${t.models.join(", ")}` : ""}\n\nCliquer pour créer un nouveau projet à partir de cette texture`}
            >
              <div className="thumb-wrap">
                <Thumb path={t.path} />
                <span className="card-new"><Plus size={14} /></span>
              </div>
              <span className="card-text">
                <span className="texture-name">{t.name}</span>
                {prefs.view === "list" && (
                  <span className="muted tiny">
                    {formatSize(t.size)}
                    {t.models.length ? ` · ${t.models.join(", ")}` : ""}
                  </span>
                )}
                <span className="card-badges">
                  {t.hasModel && <span className="badge" title={t.models.join(", ")}><Box size={11} /> 3D</span>}
                  {inMod && <span className="badge mod">Dans le mod</span>}
                </span>
              </span>
              <FavStar on={favs.has(t.name)} onToggle={() => favs.toggle(t.name)} />
            </button>
          );
        })}
        {list && filtered.length === 0 && <p className="muted small empty">Aucun résultat.</p>}
        {filtered.length > shown && (
          <button className="more-btn" onClick={() => setShown((n) => n + PAGE)}>
            Afficher plus ({filtered.length - shown} restantes)
          </button>
        )}
      </div>
    </>
  );
}
