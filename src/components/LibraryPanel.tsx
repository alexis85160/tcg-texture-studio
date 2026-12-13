import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookmarkPlus,
  Expand,
  FilePlus2,
  FolderOpen,
  ImagePlus,
  Layers,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import {
  deleteAppFile,
  fileUrl,
  isDesktop,
  joinPath,
  libraryAdd,
  libraryList,
  readFile,
  writeTexture,
  type LibraryItem,
  type UserLibrary,
} from "../lib/api";
import type { EditorDocument } from "../lib/editor";
import { flattenLoaded, IMAGE_EXT, loadImage } from "../lib/formats";
import { assetThumb, BUILTIN_ASSETS, centeredSize, LIBRARY_CATEGORIES, renderAsset, type BuiltinAsset } from "../lib/library";
import { ContextMenu, type Ctx } from "./TextureBrowser";

interface Props {
  doc: EditorDocument | null;
  notify: (text: string, kind?: "ok" | "error") => void;
  /** Crée un nouveau document à partir d'un canvas (asset ouvert comme projet). */
  onNewDocument: (canvas: HTMLCanvasElement, name: string) => void;
  /** Ouvre un fichier image comme nouveau projet. */
  onOpenPath: (path: string) => void;
}

const ALL = "Tout";

function BuiltinThumb({ asset }: { asset: BuiltinAsset }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    assetThumb(asset).then((u) => alive && setSrc(u)).catch(() => {});
    return () => {
      alive = false;
    };
  }, [asset]);
  return <div className={`thumb checker ${src ? "" : "loading"}`}>{src && <img src={src} alt="" draggable={false} />}</div>;
}

export default function LibraryPanel({ doc, notify, onNewDocument, onOpenPath }: Props) {
  const [category, setCategory] = useState<string>(() => localStorage.getItem("ttsu.libraryCategory") ?? "Stickers");
  const [query, setQuery] = useState("");
  const [user, setUser] = useState<UserLibrary | null>(null);
  const [ctx, setCtx] = useState<Ctx | null>(null);
  const closeCtx = useCallback(() => setCtx(null), []);

  const refresh = useCallback(async () => {
    if (!isDesktop) return;
    try {
      setUser(await libraryList());
    } catch (e) {
      notify(`Bibliothèque illisible : ${e}`, "error");
    }
  }, [notify]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => localStorage.setItem("ttsu.libraryCategory", category), [category]);

  const categories = useMemo(() => {
    const list: string[] = [ALL, ...LIBRARY_CATEGORIES];
    user?.categories.forEach((c) => !list.includes(c) && list.push(c));
    return list;
  }, [user]);

  const q = query.trim().toLowerCase();
  const builtins = BUILTIN_ASSETS.filter((a) => (category === ALL || a.category === category) && (!q || a.name.toLowerCase().includes(q)));
  const mine = (user?.items ?? []).filter((i) => (category === ALL || i.category === category) && (!q || i.name.toLowerCase().includes(q)));

  // ---------- ajout dans le document ----------

  const addBuiltin = async (a: BuiltinAsset, stretch = false) => {
    if (!doc) return notify("Ouvre ou crée d'abord une texture pour y ajouter cet élément.", "error");
    const { width: W, height: H } = doc;
    try {
      if (a.placement === "fill" || stretch) {
        const c = await renderAsset(a, W, H);
        doc.addLayerWith(a.name, (g) => g.drawImage(c, 0, 0), `Bibliothèque : ${a.name}`, { blend: a.blend, opacity: a.opacity });
      } else {
        const s = centeredSize(a, W, H);
        const c = await renderAsset(a, s.w, s.h);
        doc.addLayerWith(a.name, (g) => g.drawImage(c, (W - c.width) / 2, (H - c.height) / 2), `Bibliothèque : ${a.name}`, {
          blend: a.blend,
          opacity: a.opacity,
        });
      }
    } catch (e) {
      notify(`Impossible d'ajouter ${a.name} : ${e}`, "error");
    }
  };

  const addUser = async (i: LibraryItem, stretch = false) => {
    if (!doc) return onOpenPath(i.path);
    try {
      const img = await flattenLoaded(await loadImage(await readFile(i.path), i.path));
      if (stretch) doc.addLayerWith(i.name, (g, w, h) => g.drawImage(img, 0, 0, w, h), `Bibliothèque : ${i.name}`);
      else doc.importImage(img, i.name, "contain");
    } catch (e) {
      notify(`Impossible d'ajouter ${i.name} : ${e}`, "error");
    }
  };

  const openBuiltin = async (a: BuiltinAsset) => {
    const size = 1024;
    const dims = a.placement === "fill" ? (a.category === "Cadres" ? { w: 750, h: 1050 } : { w: size, h: size }) : centeredSize(a, size, size, 1);
    onNewDocument(await renderAsset(a, dims.w, dims.h), a.name);
  };

  // ---------- gestion de la bibliothèque perso ----------

  const targetCategory = category === ALL ? "Stickers" : category;

  const importFiles = async () => {
    const picked = await openDialog({
      title: `Ajouter des images dans « ${targetCategory} »`,
      multiple: true,
      filters: [{ name: "Images", extensions: IMAGE_EXT }],
    });
    const files = Array.isArray(picked) ? picked : picked ? [picked] : [];
    if (!files.length) return;
    try {
      const n = await libraryAdd(targetCategory, files);
      notify(`${n} image${n > 1 ? "s" : ""} ajoutée${n > 1 ? "s" : ""} à « ${targetCategory} ».`);
      refresh();
    } catch (e) {
      notify(`Ajout impossible : ${e}`, "error");
    }
  };

  const saveActiveLayer = async () => {
    const node = doc?.active;
    if (!doc || !node || node.type !== "layer" || !user) return notify("Sélectionne un calque à enregistrer.", "error");
    try {
      const blob = await new Promise<Blob>((res, rej) => node.canvas.toBlob((b) => (b ? res(b) : rej(new Error("PNG"))), "image/png"));
      const safe = node.name.replace(/[\\/:*?"<>|]+/g, "_").trim() || "Calque";
      const path = joinPath(user.root, targetCategory, `${safe} ${new Date().toISOString().slice(0, 19).replace(/[T:]/g, "-")}.png`);
      await writeTexture(path, new Uint8Array(await blob.arrayBuffer()), false);
      notify(`Calque « ${node.name} » enregistré dans « ${targetCategory} ».`);
      refresh();
    } catch (e) {
      notify(`Enregistrement impossible : ${e}`, "error");
    }
  };

  const remove = async (i: LibraryItem) => {
    try {
      await deleteAppFile(i.path);
      refresh();
    } catch (e) {
      notify(`Suppression impossible : ${e}`, "error");
    }
  };

  const builtinMenu = (e: React.MouseEvent, a: BuiltinAsset) => {
    e.preventDefault();
    setCtx({
      x: e.clientX,
      y: e.clientY,
      items: [
        { label: "Ajouter en calque", icon: <Layers size={14} />, onClick: () => addBuiltin(a) },
        { label: "Ajouter sur tout le document", icon: <Expand size={14} />, onClick: () => addBuiltin(a, true), hidden: a.placement === "fill" },
        { label: "Ouvrir comme nouveau projet", icon: <FilePlus2 size={14} />, onClick: () => openBuiltin(a) },
      ],
    });
  };

  const userMenu = (e: React.MouseEvent, i: LibraryItem) => {
    e.preventDefault();
    setCtx({
      x: e.clientX,
      y: e.clientY,
      items: [
        { label: "Ajouter en calque", icon: <Layers size={14} />, onClick: () => addUser(i) },
        { label: "Ajouter sur tout le document", icon: <Expand size={14} />, onClick: () => addUser(i, true) },
        { label: "Ouvrir comme nouveau projet", icon: <FilePlus2 size={14} />, onClick: () => onOpenPath(i.path) },
        { label: "Afficher dans l'Explorateur", icon: <FolderOpen size={14} />, onClick: () => revealItemInDir(i.path).catch(() => {}) },
        { label: "Retirer de la bibliothèque", icon: <Trash2 size={14} />, onClick: () => remove(i) },
      ],
    });
  };

  return (
    <div className="browser library">
      <div className="lib-cats">
        {categories.map((c) => (
          <button key={c} className={c === category ? "chip on" : "chip"} onClick={() => setCategory(c)}>
            {c}
          </button>
        ))}
      </div>
      <div className="search-box">
        <Search size={14} className="search-icon" />
        <input className="search" placeholder="Rechercher un élément…" value={query} onChange={(e) => setQuery(e.target.value)} />
        {query && (
          <button className="icon search-clear" title="Effacer" onClick={() => setQuery("")}>
            <X size={13} />
          </button>
        )}
      </div>
      {isDesktop && (
        <div className="browser-tools">
          <button className="icon" title={`Ajouter des images dans « ${targetCategory} »`} onClick={importFiles}>
            <ImagePlus size={15} />
          </button>
          <button className="icon" title={`Enregistrer le calque actif dans « ${targetCategory} »`} onClick={saveActiveLayer} disabled={!doc}>
            <BookmarkPlus size={15} />
          </button>
          <button className="icon" title="Ouvrir le dossier de la bibliothèque" onClick={() => user && revealItemInDir(joinPath(user.root, targetCategory)).catch(() => {})}>
            <FolderOpen size={15} />
          </button>
          <button className="icon" title="Actualiser" onClick={refresh}>
            <RefreshCw size={15} />
          </button>
        </div>
      )}
      <div className="muted small">
        {builtins.length + mine.length} élément{builtins.length + mine.length > 1 ? "s" : ""} · clic : ajouter en calque · clic droit : options
      </div>
      <div className="texture-grid lib-grid">
        {mine.map((i) => (
          <button key={i.path} className="texture-card" onClick={() => addUser(i)} onContextMenu={(e) => userMenu(e, i)} title={`${i.name}\n${i.category} · à toi`}>
            <div className="thumb checker">
              <img src={fileUrl(i.path, i.modified)} loading="lazy" alt="" draggable={false} />
            </div>
            <span className="texture-name">{i.name}</span>
            <span className="card-badges">
              <span className="badge mod">Perso</span>
            </span>
          </button>
        ))}
        {builtins.map((a) => (
          <button
            key={a.id}
            className="texture-card"
            onClick={() => addBuiltin(a)}
            onContextMenu={(e) => builtinMenu(e, a)}
            title={`${a.name}\n${a.category}${a.blend && a.blend !== "source-over" ? ` · fusion ${a.blend}` : ""}${a.placement === "fill" ? " · couvre tout le document" : ""}`}
          >
            <BuiltinThumb asset={a} />
            <span className="texture-name tr-ok">{a.name}</span>
          </button>
        ))}
        {builtins.length + mine.length === 0 && (
          <p className="muted small empty">
            Rien ici pour l'instant.{isDesktop ? " Ajoute tes propres images avec le bouton ci-dessus." : ""}
          </p>
        )}
      </div>
      {ctx && <ContextMenu ctx={ctx} onClose={closeCtx} />}
    </div>
  );
}
