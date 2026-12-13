import { useMemo, useState } from "react";
import { FolderOpen, RefreshCw } from "lucide-react";
import { fileUrl, type TextureEntry } from "../lib/api";

interface Props {
  textures: TextureEntry[];
  loading: boolean;
  activePath: string | null;
  onOpen: (t: TextureEntry) => void;
  onRefresh: () => void;
  onReveal: () => void;
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} Ko`;
  return `${(bytes / 1024 / 1024).toFixed(1)} Mo`;
}

export default function TextureBrowser({ textures, loading, activePath, onOpen, onRefresh, onReveal }: Props) {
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
    <div className="browser">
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
    </div>
  );
}
