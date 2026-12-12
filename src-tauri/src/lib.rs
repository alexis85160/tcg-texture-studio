//! Backend de TCG Texture Studio Ultimate.
//!
//! Il s'occupe de tout ce qui touche au disque : trouver le jeu et le mod
//! TextureReplacer, lister les textures, lire et écrire les PNG, et garder
//! une sauvegarde de chaque fichier avant de l'écraser.

use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::Manager;

const GAME_FOLDER: &str = "TCG Card Shop Simulator";

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ModInfo {
    /// Dossier `BepInEx/plugins/TextureReplacer`.
    mod_dir: String,
    /// Dossier `objects_textures` (créé s'il manque).
    textures_dir: String,
    /// Dossier `objects_meshes`, s'il existe.
    meshes_dir: Option<String>,
    /// Dossier racine du jeu, si on a pu le retrouver.
    game_dir: Option<String>,
    has_dll: bool,
    has_bepinex: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct TextureEntry {
    /// Chemin absolu.
    path: String,
    /// Chemin relatif à `objects_textures`, avec des `/`.
    rel_path: String,
    /// Nom sans extension, c'est ce que TextureReplacer compare au nom de l'asset du jeu.
    name: String,
    size: u64,
    modified: u64,
}

fn to_string(p: &Path) -> String {
    p.to_string_lossy().to_string()
}

/// Lit les chemins des bibliothèques Steam dans un fichier `libraryfolders.vdf`.
fn steam_libraries(vdf: &Path) -> Vec<PathBuf> {
    let Ok(text) = fs::read_to_string(vdf) else {
        return vec![];
    };
    text.lines()
        .filter_map(|line| {
            let line = line.trim();
            if !line.starts_with("\"path\"") {
                return None;
            }
            let value = line.trim_start_matches("\"path\"").trim().trim_matches('"');
            Some(PathBuf::from(value.replace("\\\\", "\\")))
        })
        .collect()
}

/// Cherche le dossier du jeu dans les bibliothèques Steam connues.
#[tauri::command]
fn detect_game() -> Vec<String> {
    let mut libraries: Vec<PathBuf> = vec![];
    for steam in [
        r"C:\Program Files (x86)\Steam",
        r"C:\Program Files\Steam",
    ] {
        let steam = PathBuf::from(steam);
        libraries.extend(steam_libraries(&steam.join("steamapps").join("libraryfolders.vdf")));
        libraries.push(steam);
    }
    for letter in b'C'..=b'Z' {
        let drive = format!("{}:\\", letter as char);
        libraries.push(PathBuf::from(&drive).join("SteamLibrary"));
        libraries.push(PathBuf::from(&drive).join("Steam"));
    }

    let mut found: Vec<String> = vec![];
    for lib in libraries {
        let game = lib.join("steamapps").join("common").join(GAME_FOLDER);
        if game.is_dir() {
            let s = to_string(&game);
            if !found.iter().any(|f| f.eq_ignore_ascii_case(&s)) {
                found.push(s);
            }
        }
    }
    found
}

/// Accepte le dossier du jeu, le dossier BepInEx, le dossier plugins ou
/// directement le dossier TextureReplacer, et renvoie la structure du mod.
#[tauri::command]
fn resolve_mod(path: String) -> Result<ModInfo, String> {
    let input = PathBuf::from(path.trim().trim_matches('"'));
    if !input.is_dir() {
        return Err(format!("Le dossier « {} » n'existe pas.", input.display()));
    }

    let candidates = [
        input.clone(),
        input.join("TextureReplacer"),
        input.join("plugins").join("TextureReplacer"),
        input.join("BepInEx").join("plugins").join("TextureReplacer"),
    ];
    let mod_dir = candidates
        .iter()
        .find(|c| {
            c.file_name()
                .map(|n| n.to_string_lossy().eq_ignore_ascii_case("TextureReplacer"))
                .unwrap_or(false)
                && c.is_dir()
        })
        .cloned()
        .ok_or_else(|| {
            "Impossible de trouver le dossier TextureReplacer. Choisis le dossier du jeu ou \
             BepInEx\\plugins\\TextureReplacer."
                .to_string()
        })?;

    let textures_dir = mod_dir.join("objects_textures");
    fs::create_dir_all(&textures_dir).map_err(|e| e.to_string())?;
    let meshes = mod_dir.join("objects_meshes");

    // TextureReplacer -> plugins -> BepInEx -> jeu
    let game_dir = mod_dir
        .parent()
        .and_then(|p| p.parent())
        .and_then(|p| p.parent())
        .map(|p| p.to_path_buf());

    let has_dll = fs::read_dir(&mod_dir)
        .map(|rd| {
            rd.flatten().any(|e| {
                e.file_name().to_string_lossy().to_lowercase().ends_with(".dll")
            })
        })
        .unwrap_or(false);

    Ok(ModInfo {
        mod_dir: to_string(&mod_dir),
        textures_dir: to_string(&textures_dir),
        meshes_dir: meshes.is_dir().then(|| to_string(&meshes)),
        has_bepinex: game_dir.as_ref().map(|g| g.join("BepInEx").is_dir()).unwrap_or(false),
        game_dir: game_dir.map(|g| to_string(&g)),
        has_dll,
    })
}

fn walk_pngs(root: &Path, dir: &Path, out: &mut Vec<TextureEntry>) {
    let Ok(rd) = fs::read_dir(dir) else { return };
    for entry in rd.flatten() {
        let path = entry.path();
        if path.is_dir() {
            walk_pngs(root, &path, out);
            continue;
        }
        let is_png = path
            .extension()
            .map(|e| e.to_string_lossy().eq_ignore_ascii_case("png"))
            .unwrap_or(false);
        if !is_png {
            continue;
        }
        let meta = entry.metadata().ok();
        let modified = meta
            .as_ref()
            .and_then(|m| m.modified().ok())
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_secs())
            .unwrap_or(0);
        let rel = path.strip_prefix(root).unwrap_or(&path);
        out.push(TextureEntry {
            path: to_string(&path),
            rel_path: to_string(rel).replace('\\', "/"),
            name: path
                .file_stem()
                .map(|s| s.to_string_lossy().to_string())
                .unwrap_or_default(),
            size: meta.map(|m| m.len()).unwrap_or(0),
            modified,
        });
    }
}

/// Décode un texte encodé avec `encodeURIComponent` côté interface.
fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(v) = u8::from_str_radix(&input[i + 1..i + 3], 16) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).to_string()
}

#[tauri::command]
fn list_textures(dir: String) -> Result<Vec<TextureEntry>, String> {
    let root = PathBuf::from(&dir);
    if !root.is_dir() {
        return Err(format!("Dossier introuvable : {dir}"));
    }
    let mut out = vec![];
    walk_pngs(&root, &root, &mut out);
    out.sort_by(|a, b| a.rel_path.to_lowercase().cmp(&b.rel_path.to_lowercase()));
    Ok(out)
}

#[tauri::command]
fn read_file(path: String) -> Result<tauri::ipc::Response, String> {
    fs::read(&path)
        .map(tauri::ipc::Response::new)
        .map_err(|e| format!("Lecture impossible de {path} : {e}"))
}

/// Écrit un PNG. Si un fichier existe déjà, il est d'abord copié dans
/// `%APPDATA%/com.ttsu.studio/backups/<horodatage>/`.
/// Renvoie le chemin de la sauvegarde, s'il y en a une.
#[tauri::command]
fn write_texture(
    app: tauri::AppHandle,
    request: tauri::ipc::Request,
) -> Result<Option<String>, String> {
    let path = request
        .headers()
        .get("path")
        .and_then(|v| v.to_str().ok())
        .map(percent_decode)
        .ok_or_else(|| "Chemin de destination manquant.".to_string())?;
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("Données de l'image manquantes.".into());
    };
    let target = PathBuf::from(&path);
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }

    let mut backup: Option<String> = None;
    if target.is_file() {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);
        let dir = app
            .path()
            .app_data_dir()
            .map_err(|e| e.to_string())?
            .join("backups")
            .join(stamp.to_string());
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let dest = dir.join(target.file_name().unwrap_or_default());
        fs::copy(&target, &dest).map_err(|e| e.to_string())?;
        backup = Some(to_string(&dest));
    }

    fs::write(&target, bytes).map_err(|e| format!("Écriture impossible de {path} : {e}"))?;
    Ok(backup)
}

#[tauri::command]
fn backups_dir(app: tauri::AppHandle) -> Result<String, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("backups");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(to_string(&dir))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            detect_game,
            resolve_mod,
            list_textures,
            read_file,
            write_texture,
            backups_dir
        ])
        .run(tauri::generate_context!())
        .expect("erreur au lancement de TCG Texture Studio");
}
