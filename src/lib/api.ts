// Pont entre l'interface et le backend Rust (voir src-tauri/src/lib.rs).
import { convertFileSrc, invoke } from "@tauri-apps/api/core";

export interface ModInfo {
  modDir: string;
  texturesDir: string;
  meshesDir: string | null;
  gameDir: string | null;
  hasDll: boolean;
  hasBepinex: boolean;
}

export interface TextureEntry {
  path: string;
  relPath: string;
  name: string;
  size: number;
  modified: number;
  /** Texture en pause (fichier `.png.off`) : le mod l'ignore. */
  disabled: boolean;
}

/** Vrai quand l'interface tourne dans l'appli (et pas dans un simple navigateur). */
export const isDesktop = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export const detectGame = () => invoke<string[]>("detect_game");
export const resolveMod = (path: string) => invoke<ModInfo>("resolve_mod", { path });
export const listTextures = (dir: string) => invoke<TextureEntry[]>("list_textures", { dir });
export const backupsDir = () => invoke<string>("backups_dir");

export async function readFile(path: string): Promise<Uint8Array> {
  const buf = await invoke<ArrayBuffer>("read_file", { path });
  return new Uint8Array(buf);
}

/** Écrit un PNG et renvoie le chemin de la sauvegarde de l'ancien fichier, s'il y en avait un. */
export function writeTexture(path: string, bytes: Uint8Array, backup = true) {
  return invoke<string | null>("write_texture", bytes, {
    headers: { path: encodeURIComponent(path), backup: backup ? "1" : "0" },
  });
}

export interface BackupEntry {
  dir: string;
  path: string;
  original: string;
  name: string;
  created: number;
  size: number;
}

export interface FileEntry {
  path: string;
  name: string;
  size: number;
  modified: number;
}

export const appDataDir = (sub: string) => invoke<string>("app_data_dir", { sub });
export const listBackups = () => invoke<BackupEntry[]>("list_backups");
export const restoreBackup = (path: string, original: string) => invoke<void>("restore_backup", { path, original });
export const deleteAppFile = (path: string) => invoke<void>("delete_app_file", { path });
export const listFiles = (dir: string, ext: string) => invoke<FileEntry[]>("list_files", { dir, ext });
export const fileExists = (path: string) => invoke<boolean>("file_exists", { path });

/** URL utilisable dans une balise <img> pour afficher un fichier local. */
export function fileUrl(path: string, version?: number) {
  const url = convertFileSrc(path);
  return version ? `${url}?v=${version}` : url;
}

export function joinPath(dir: string, ...parts: string[]) {
  const sep = dir.includes("\\") ? "\\" : "/";
  return [dir.replace(/[\\/]+$/, ""), ...parts.map((p) => p.replace(/[\\/]+/g, sep))].join(sep);
}

// ---------- assets du jeu (AssetRipper) ----------

export interface GameModelMatch {
  meshName: string;
  meshPath: string;
  slot: number;
  material: string;
  uses: number;
}

export interface GameIndexStats {
  textures: number;
  materials: number;
  meshes: number;
  links: number;
}

/** (Re)construit l'index des assets exportés (peut prendre une minute la première fois). */
export const indexGameAssets = (root: string) => invoke<GameIndexStats>("index_game_assets", { root });

/** Modèles du jeu qui utilisent une texture (nom sans extension). */
export const findGameModels = (root: string, texture: string) => invoke<GameModelMatch[]>("find_game_models", { root, texture });

const ASSETS_KEY = "ttsu.assetsDir";
export const savedAssetsDir = () => localStorage.getItem(ASSETS_KEY);
export const saveAssetsDir = (dir: string | null) => (dir ? localStorage.setItem(ASSETS_KEY, dir) : localStorage.removeItem(ASSETS_KEY));
/** Dossier d'export AssetRipper attendu à côté des données du jeu. */
export const defaultAssetsDir = (gameDir: string) => joinPath(gameDir, "Card Shop Simulator_Data", "assetripper");

export interface GameTexture {
  name: string;
  path: string;
  size: number;
  hasModel: boolean;
  models: string[];
}

/** Toutes les textures d'origine du jeu trouvées dans l'export AssetRipper. */
export const listGameTextures = (root: string) => invoke<GameTexture[]>("list_game_textures", { root });

/** Miniature mise en cache (chemin d'un PNG réduit, ou l'original s'il est déjà petit). */
export const thumbnail = (path: string, size: number) => invoke<string>("thumbnail", { path, size });

export interface DecodedLayer {
  name: string;
  opacity: number;
  visible: boolean;
  blend: string;
  data: Uint8ClampedArray;
}
export interface DecodedImage {
  width: number;
  height: number;
  layers: DecodedLayer[];
}

/** Décode côté Rust les formats que le WebView ne lit pas (TGA, DDS, TIF, PSD, ICO). */
export async function decodeImage(bytes: Uint8Array, ext: string): Promise<DecodedImage> {
  const buf = new Uint8Array(await invoke<ArrayBuffer>("decode_image", bytes, { headers: { ext } }));
  const len = new DataView(buf.buffer, buf.byteOffset, 4).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(buf.subarray(4, 4 + len))) as Omit<DecodedImage, "layers"> & {
    layers: Omit<DecodedLayer, "data">[];
  };
  const size = head.width * head.height * 4;
  let offset = 4 + len;
  const layers = head.layers.map((l) => {
    const data = new Uint8ClampedArray(buf.buffer, buf.byteOffset + offset, size);
    offset += size;
    return { ...l, data };
  });
  return { width: head.width, height: head.height, layers };
}

/** Convertit un PNG vers jpg, webp, tga, bmp ou tif. */
export async function convertImage(png: Uint8Array, ext: string, quality = 92): Promise<Uint8Array> {
  return new Uint8Array(await invoke<ArrayBuffer>("convert_image", png, { headers: { ext, quality: String(quality) } }));
}

export interface LibraryItem {
  category: string;
  name: string;
  path: string;
  size: number;
  modified: number;
}
export interface UserLibrary {
  root: string;
  categories: string[];
  items: LibraryItem[];
}
/** Bibliothèque perso (%APPDATA%\com.ttsu.studio\library\<Catégorie>). */
export const libraryList = () => invoke<UserLibrary>("library_list");
export const libraryAdd = (category: string, files: string[]) => invoke<number>("library_add", { category, files });

/** Dossier AssetRipper à utiliser (choisi par l'utilisateur, sinon l'emplacement par défaut). */
export const assetsRootFor = (gameDir: string | null | undefined) => savedAssetsDir() ?? (gameDir ? defaultAssetsDir(gameDir) : null);

export interface ModIssue {
  severity: "error" | "warning" | "info";
  kind: "unknown" | "size" | "duplicate" | "format" | "case" | "unreadable" | "empty";
  path: string;
  name: string;
  message: string;
  suggestions: string[];
  original: string | null;
  originalSize: [number, number] | null;
}
export interface ModReport {
  files: number;
  ok: number;
  withGame: boolean;
  issues: ModIssue[];
}
export interface NameCheck {
  known: boolean;
  original: string | null;
  originalSize: [number, number] | null;
  suggestions: string[];
}
/** Vérifie le dossier de textures du mod (noms, tailles, doublons, formats). */
export const checkMod = (texturesDir: string, root: string | null) => invoke<ModReport>("check_mod", { texturesDir, root });
/** Le nom existe-t-il parmi les textures du jeu ? */
export const checkTextureName = (root: string, name: string) => invoke<NameCheck>("check_texture_name", { root, name });
/** Renomme une texture du mod (même dossier). Renvoie le nouveau chemin. */
export const renameTexture = (texturesDir: string, path: string, newName: string) =>
  invoke<string>("rename_texture", { texturesDir, path, newName });

/** Corrige une texture du mod : redimensionner à la taille du jeu ou convertir en PNG. */
export const fixTexture = (texturesDir: string, path: string, action: "resize" | "png", width?: number, height?: number) =>
  invoke<string>("fix_texture", { texturesDir, path, action, width, height });

export interface PackManifest {
  name?: string;
  author?: string;
  version?: string;
  description?: string;
  game?: string;
  app?: string;
  created?: string;
  count?: number;
}
export interface PackEntry {
  zipPath: string;
  relPath: string;
  size: number;
  exists: boolean;
}
export interface PackInfo {
  manifest: PackManifest | null;
  entries: PackEntry[];
  preview: string | null;
}
/** Crée un pack .zip (pack.json + aperçu + objects_textures/…). */
export const exportPack = (texturesDir: string, dest: string, relPaths: string[], manifest: PackManifest, preview: Uint8Array | null) =>
  invoke<number>("export_pack", { texturesDir, dest, relPaths, manifest: JSON.stringify(manifest, null, 2), preview: preview ? Array.from(preview) : null });
/** Contenu d'un pack avant installation. */
export const inspectPack = (zip: string, texturesDir: string) => invoke<PackInfo>("inspect_pack", { zip, texturesDir });
/** Installe un pack dans le mod (sauvegarde ce qui est remplacé). `only` vide = tout. */
export const installPack = (zip: string, texturesDir: string, only: string[]) => invoke<string[]>("install_pack", { zip, texturesDir, only });

/** Met une texture du mod en pause (`.png.off`) ou la réactive. Renvoie le nouveau chemin. */
export const toggleTexture = (texturesDir: string, path: string, enable: boolean) =>
  invoke<string>("toggle_texture", { texturesDir, path, enable });

/** Le jeu est-il ouvert ? (Windows) */
export const gameRunning = () => invoke<boolean>("game_running");

/** Envoie la touche de rechargement au jeu pour que TextureReplacer relise les textures. */
export const reloadGame = (key?: string) => invoke<void>("reload_game", { key: key ?? "F5" });

/** Écrit un fichier glissé dans la fenêtre dans le dossier temporaire de l'appli et renvoie son chemin. */
export async function saveTemp(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  return invoke<string>("save_temp", bytes, { headers: { "x-name": encodeURIComponent(file.name) } });
}

export interface PruneResult {
  removed: number;
  freed: number;
  kept: number;
  keptBytes: number;
}
/** Nettoie les vieilles sauvegardes (`dryRun` : calcule seulement). */
export const pruneBackups = (keep: number, maxDays: number, dryRun = false) =>
  invoke<PruneResult>("prune_backups", { keep, maxDays, dryRun });

/** Copie l'archive d'un pack dans le dossier de l'appli et renvoie le chemin de la copie. */
export const storePack = (path: string) => invoke<string>("store_pack", { path });
