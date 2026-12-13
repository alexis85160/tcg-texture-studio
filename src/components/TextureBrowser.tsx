import { useCallback, useEffect, useMemo, useState } from "react";
import { Box, FolderOpen, Gamepad2, Package, Plus, RefreshCw } from "lucide-react";
import {
  defaultAssetsDir,
  fileUrl,
  listGameTextures,
  savedAssetsDir,
  type GameTexture,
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
}

/** Cartes techniques (normales, masques…) masquées par défaut : rarement celles qu'on veut repeindre. */
const TECH_MAP = /(normal|_nrm|_nor$|_n$|_n_|spec|specular|metal|rough|_ao$|_ao_|occlusion|mask|height|_disp|emission|emissive|_mra$|_ms$|_mt$|_orm$)/i;
const PAGE = 120;

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} Ko`;
  return `${(bytes / 1024 / 1024).toFixed(1)} Mo`;
}

export default function TextureBrowser(props: Props) {
  const { tab, onTab } = props;
  return (
    <div className="browser">
      <div className="seg browser-tabs" role="tablist">
        <button role="tab" className={tab === "mod" ? "chip on" : "chip"} onClick={() => onTab("mod")} title="Textures déjà présentes dans le mod">
          <Package size={14} /> Mod
        </button>
        <button role="tab" className={tab === "game" ? "chip on" : "chip"} onClick={() => onTab("game")} title="Textures d'origine du jeu (export AssetRipper)">
          <Gamepad2 size={14} /> Jeu
        </button>
      </div>
      {tab === "mod" ? <ModTab {...props} /> : <GameTab {...props} />}
    </div>
  );
}

function ModTab({ textures, loading, activePath, onOpen, onRefresh, onReveal }: Props) {
  const [query, setQuery] = useState("");
  const [folder, setFolder] = useState("");

  const folders = useMemo(() => {
    const set = new Set<string>();
    textures.forEach((t) => {
      const i = t.relPath.lastIndexOf("/");
      if (i > 0) set.add(t.relPath.slice(0, i));
    });
    return [...set].sort();
  }, [textures]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return textures.filter(
      (t) => (!folder || t.relPath.startsWith(folder + "/")) && (!q || t.relPath.toLowerCase().includes(q)),
    );
  }, [textures, query, folder]);

  return (
    <>
      <div className="panel-head">
        <span className="muted small">objects_textures</span>
        <div className="row gap-s">
          <button className="icon" title="Actualiser la liste" onClick={onRefresh}><RefreshCw size={15} /></button>
          <button className="icon" title="Ouvrir le dossier dans l'Explorateur" onClick={onReveal}><FolderOpen size={15} /></button>
        </div>
      </div>
      <input
        className="search"
        placeholder="Rechercher une texture…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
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
      <div className="texture-grid">
        {filtered.map((t) => (
          <button
            key={t.path}
            className={`texture-card ${activePath === t.path ? "active" : ""}`}
            onClick={() => onOpen(t)}
            title={`${t.relPath}\n${formatSize(t.size)}`}
          >
            <div className="thumb checker">
              <img src={fileUrl(t.path, t.modified)} loading="lazy" alt="" draggable={false} />
            </div>
            <span className="texture-name">{t.name}</span>
          </button>
        ))}
        {!loading && textures.length === 0 && (
          <p className="muted small empty">
            Aucune texture dans <code>objects_textures</code> pour l'instant. Crée une nouvelle texture avec le nom de
            l'asset du jeu que tu veux remplacer.
          </p>
        )}
      </div>
    </>
  );
}

let cache: { root: string; list: GameTexture[] } | null = null;

function GameTab({ textures, gameDir, onCreateFromGame }: Props) {
  const root = savedAssetsDir() ?? (gameDir ? defaultAssetsDir(gameDir) : null);
  const [list, setList] = useState<GameTexture[] | null>(cache && cache.root === root ? cache.list : null);
  const [status, setStatus] = useState("");
  const [query, setQuery] = useState("");
  const [withModel, setWithModel] = useState(true);
  const [hideTech, setHideTech] = useState(true);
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

  const inMod = useMemo(() => new Set(textures.map((t) => t.name.toLowerCase())), [textures]);

  const filtered = useMemo(() => {
    if (!list) return [];
    const q = query.trim().toLowerCase();
    return list.filter(
      (t) =>
        (!withModel || t.hasModel) &&
        (!hideTech || !TECH_MAP.test(t.name)) &&
        (!q || t.name.toLowerCase().includes(q) || t.models.some((m) => m.toLowerCase().includes(q))),
    );
  }, [list, query, withModel, hideTech]);

  useEffect(() => setShown(PAGE), [query, withModel, hideTech]);

  if (!root) {
    return (
      <p className="muted small empty">
        Indique d'abord le dossier du mod (menu Fichier) : l'export du jeu est cherché dans{" "}
        <code>Card Shop Simulator_Data\assetripper</code>. Tu peux aussi le choisir dans la vue 3D, section « Modèles du jeu ».
      </p>
    );
  }

  return (
    <>
      <div className="panel-head">
        <span className="muted small" title={root}>Textures d'origine</span>
        <button className="icon" title="Relire l'export du jeu" onClick={() => load(true)}>
          <RefreshCw size={15} />
        </button>
      </div>
      <input
        className="search"
        placeholder="Rechercher (texture ou modèle)…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="seg">
        <button className={withModel ? "chip on" : "chip"} onClick={() => setWithModel(true)}>Avec modèle 3D</button>
        <button className={!withModel ? "chip on" : "chip"} onClick={() => setWithModel(false)}>Toutes</button>
      </div>
      <label className="row gap-s small">
        <input type="checkbox" checked={hideTech} onChange={(e) => setHideTech(e.target.checked)} />
        Masquer les cartes techniques (normales, masques…)
      </label>
      <div className="muted small">
        {status || (list ? `${filtered.length} texture${filtered.length > 1 ? "s" : ""} · clique pour créer un projet` : "")}
      </div>
      <div className="texture-grid">
        {filtered.slice(0, shown).map((t) => (
          <button
            key={t.path}
            className="texture-card game-card"
            onClick={() => onCreateFromGame(t)}
            title={`${t.name}\n${formatSize(t.size)}${t.models.length ? `\nModèles : ${t.models.join(", ")}` : ""}\n\nCliquer pour créer un nouveau projet à partir de cette texture`}
          >
            <div className="thumb checker">
              <img src={fileUrl(t.path)} loading="lazy" decoding="async" alt="" draggable={false} />
              <span className="card-new"><Plus size={14} /></span>
            </div>
            <span className="texture-name">{t.name}</span>
            <span className="card-badges">
              {t.hasModel && <span className="badge" title={t.models.join(", ")}><Box size={11} /> 3D</span>}
              {inMod.has(t.name.toLowerCase()) && <span className="badge mod">Dans le mod</span>}
            </span>
          </button>
        ))}
      </div>
      {filtered.length > shown && (
        <button onClick={() => setShown((n) => n + PAGE)}>Afficher plus ({filtered.length - shown} restantes)</button>
      )}
    </>
  );
}
