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
