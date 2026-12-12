import { open } from "@tauri-apps/plugin-dialog";
import { useEffect, useState, type ReactNode } from "react";
import { detectGame, isDesktop } from "../lib/api";

function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose?: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose?.();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className="modal">
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

export const DEFAULT_MOD_PATH = String.raw`F:\SteamLibrary\steamapps\common\TCG Card Shop Simulator\BepInEx\plugins\TextureReplacer`;

export function SetupDialog({
  initial,
  error,
  onSubmit,
  onClose,
}: {
  initial: string;
  error: string | null;
  onSubmit: (path: string) => void;
  onClose?: () => void;
}) {
  const [path, setPath] = useState(initial || DEFAULT_MOD_PATH);
  const [found, setFound] = useState<string[]>([]);

  useEffect(() => {
    if (isDesktop) detectGame().then(setFound).catch(() => setFound([]));
  }, []);

  const browse = async () => {
    const picked = await open({ directory: true, title: "Choisis le dossier du jeu ou de TextureReplacer" });
    if (typeof picked === "string") setPath(picked);
  };

  return (
    <Modal title="Où se trouve le mod TextureReplacer ?" onClose={onClose}>
      <p className="muted">
        Indique le dossier du jeu, ou directement <code>BepInEx\plugins\TextureReplacer</code>. Les textures seront
        enregistrées dans son sous-dossier <code>objects_textures</code>.
      </p>
      {found.length > 0 && (
        <div className="found">
          <span className="small muted">Jeu détecté :</span>
          {found.map((f) => (
            <button key={f} className="link" onClick={() => setPath(f)}>
              {f}
            </button>
          ))}
        </div>
      )}
      <div className="row gap-s">
        <input className="grow" value={path} onChange={(e) => setPath(e.target.value)} spellCheck={false} />
        <button onClick={browse}>Parcourir…</button>
      </div>
      {error && <p className="error">{error}</p>}
      <div className="modal-actions">
        {onClose && <button onClick={onClose}>Annuler</button>}
        <button className="primary" onClick={() => onSubmit(path)}>
          Valider
        </button>
      </div>
    </Modal>
  );
}

const PRESETS: { label: string; w: number; h: number }[] = [
  { label: "Illustration de carte (819 × 1024)", w: 819, h: 1024 },
  { label: "Carré 512", w: 512, h: 512 },
  { label: "Carré 1024", w: 1024, h: 1024 },
  { label: "Carré 2048", w: 2048, h: 2048 },
  { label: "Paysage 2048 × 1024", w: 2048, h: 1024 },
];

/** Nettoie un nom de fichier saisi par l'utilisateur. */
export function cleanName(name: string) {
  return name.trim().replace(/\.png$/i, "").replace(/[<>:"\\|?*]/g, "_");
}

export function NewTextureDialog({
  onCreate,
  onClose,
}: {
  onCreate: (o: { name: string; width: number; height: number; background: string | null }) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const [w, setW] = useState(1024);
  const [h, setH] = useState(1024);
  const [bg, setBg] = useState<"transparent" | "white" | "black">("transparent");
  const valid = cleanName(name).length > 0 && w > 0 && h > 0 && w <= 8192 && h <= 8192;

  return (
    <Modal title="Nouvelle texture" onClose={onClose}>
      <label className="field">
        <span>Nom de l'asset du jeu à remplacer</span>
        <input autoFocus placeholder="ex. T_PaperBagAlbedoClosed" value={name} onChange={(e) => setName(e.target.value)} />
        <span className="small muted">
          TextureReplacer remplace la texture qui porte exactement ce nom (majuscules ignorées). Ajoute un suffixe comme
          <code>_2</code> pour créer une variante aléatoire.
        </span>
      </label>
      <label className="field">
        <span>Format</span>
        <select
          onChange={(e) => {
            const p = PRESETS[Number(e.target.value)];
            if (p) {
              setW(p.w);
              setH(p.h);
            }
          }}
          defaultValue={2}
        >
          {PRESETS.map((p, i) => (
            <option key={p.label} value={i}>
              {p.label}
            </option>
          ))}
        </select>
      </label>
      <div className="row gap-s">
        <label className="field grow">
          <span>Largeur</span>
          <input type="number" value={w} onChange={(e) => setW(Number(e.target.value))} />
        </label>
        <label className="field grow">
          <span>Hauteur</span>
          <input type="number" value={h} onChange={(e) => setH(Number(e.target.value))} />
        </label>
        <label className="field grow">
          <span>Fond</span>
          <select value={bg} onChange={(e) => setBg(e.target.value as typeof bg)}>
            <option value="transparent">Transparent</option>
            <option value="white">Blanc</option>
            <option value="black">Noir</option>
          </select>
        </label>
      </div>
      <div className="modal-actions">
        <button onClick={onClose}>Annuler</button>
        <button
          className="primary"
          disabled={!valid}
          onClick={() =>
            onCreate({
              name: cleanName(name),
              width: w,
              height: h,
              background: bg === "transparent" ? null : bg === "white" ? "#ffffff" : "#000000",
            })
          }
        >
          Créer
        </button>
      </div>
    </Modal>
  );
}

export function SaveAsDialog({
  initialName,
  folders,
  onSave,
  onClose,
}: {
  initialName: string;
  folders: string[];
  onSave: (relPath: string) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(initialName);
  const [folder, setFolder] = useState("");
  const clean = cleanName(name);
  const sub = folder.trim().replace(/^[\\/]+|[\\/]+$/g, "").replace(/\\/g, "/");
  return (
    <Modal title="Enregistrer dans le mod" onClose={onClose}>
      <label className="field">
        <span>Nom de l'asset</span>
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="field">
        <span>Sous-dossier (facultatif, pour ranger tes textures)</span>
        <input list="ttsu-folders" placeholder="ex. cartes/fire" value={folder} onChange={(e) => setFolder(e.target.value)} />
        <datalist id="ttsu-folders">
          {folders.map((f) => (
            <option key={f} value={f} />
          ))}
        </datalist>
      </label>
      <p className="small muted">
        Fichier : <code>objects_textures/{sub ? `${sub}/` : ""}{clean || "…"}.png</code>
      </p>
      <div className="modal-actions">
        <button onClick={onClose}>Annuler</button>
        <button className="primary" disabled={!clean} onClick={() => onSave(`${sub ? sub + "/" : ""}${clean}.png`)}>
          Enregistrer
        </button>
      </div>
    </Modal>
  );
}

export function ResizeDialog({
  width,
  height,
  onResize,
  onClose,
}: {
  width: number;
  height: number;
  onResize: (w: number, h: number) => void;
  onClose: () => void;
}) {
  const [w, setW] = useState(width);
  const [h, setH] = useState(height);
  const [keep, setKeep] = useState(true);
  return (
    <Modal title="Redimensionner l'image" onClose={onClose}>
      <div className="row gap-s">
        <label className="field grow">
          <span>Largeur</span>
          <input
            type="number"
            value={w}
            onChange={(e) => {
              const v = Number(e.target.value);
              setW(v);
              if (keep) setH(Math.round((v * height) / width));
            }}
          />
        </label>
        <label className="field grow">
          <span>Hauteur</span>
          <input
            type="number"
            value={h}
            onChange={(e) => {
              const v = Number(e.target.value);
              setH(v);
              if (keep) setW(Math.round((v * width) / height));
            }}
          />
        </label>
      </div>
      <label className="check">
        <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} /> Garder les proportions
      </label>
      <div className="modal-actions">
        <button onClick={onClose}>Annuler</button>
        <button className="primary" disabled={w < 1 || h < 1 || w > 8192 || h > 8192} onClick={() => onResize(w, h)}>
          Redimensionner
        </button>
      </div>
    </Modal>
  );
}
