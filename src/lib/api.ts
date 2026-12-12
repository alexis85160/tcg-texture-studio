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
export function writeTexture(path: string, bytes: Uint8Array) {
  return invoke<string | null>("write_texture", bytes, { headers: { path: encodeURIComponent(path) } });
}

/** URL utilisable dans une balise <img> pour afficher un fichier local. */
export function fileUrl(path: string, version?: number) {
  const url = convertFileSrc(path);
  return version ? `${url}?v=${version}` : url;
}

export function joinPath(dir: string, ...parts: string[]) {
  const sep = dir.includes("\\") ? "\\" : "/";
  return [dir.replace(/[\\/]+$/, ""), ...parts.map((p) => p.replace(/[\\/]+/g, sep))].join(sep);
}
