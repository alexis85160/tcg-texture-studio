//! Backend de TCG Texture Studio Ultimate.
//!
//! Il s'occupe de tout ce qui touche au disque : trouver le jeu et le mod
//! TextureReplacer, lister les textures, lire et écrire les PNG, et garder
//! une sauvegarde de chaque fichier avant de l'écraser.

mod ai;
mod game;
mod game_assets;
mod formats;
mod game_cards;
mod mod_check;
mod packs;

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
    /// Texture mise en pause : le fichier s'appelle `nom.png.off`, le mod l'ignore.
    disabled: bool,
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

    // TextureReplacer -> plugins -> BepInEx -> jeu. On vérifie que c'est bien le dossier du jeu
    // (il contient « Card Shop Simulator_Data ») : avec un gestionnaire de mods (profil r2modman…)
    // ou un dossier copié ailleurs, on se rabat sur l'installation Steam trouvée automatiquement.
    let is_game = |p: &std::path::Path| p.join("Card Shop Simulator_Data").is_dir();
    let game_dir = mod_dir
        .ancestors()
        .skip(1)
        .find(|p| is_game(p))
        .map(|p| p.to_path_buf())
        .or_else(|| detect_game().into_iter().map(PathBuf::from).find(|p| is_game(p)))
        .or_else(|| {
            mod_dir
                .parent()
                .and_then(|p| p.parent())
                .and_then(|p| p.parent())
                .map(|p| p.to_path_buf())
        });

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
        let lower = path.file_name().map(|n| n.to_string_lossy().to_lowercase()).unwrap_or_default();
        let disabled = lower.ends_with(".png.off");
        if !disabled && !lower.ends_with(".png") {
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
            name: {
                let file = path.file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
                let keep = file.len() - if disabled { 8 } else { 4 };
                file[..keep].to_string()
            },
            size: meta.map(|m| m.len()).unwrap_or(0),
            modified,
            disabled,
        });
    }
}

/// Décode un texte encodé avec `encodeURIComponent` côté interface.
fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        // Lecture octet par octet : un « % » suivi d'un caractère non ASCII ne fait plus planter.
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let hex = std::str::from_utf8(&bytes[i + 1..i + 3]).ok();
            if let Some(v) = hex.and_then(|h| u8::from_str_radix(h, 16).ok()) {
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

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct BackupEntry {
    /// Dossier de la sauvegarde (un par écriture).
    dir: String,
    /// Fichier sauvegardé.
    path: String,
    /// Emplacement d'origine du fichier.
    original: String,
    name: String,
    /// Date en millisecondes.
    created: u64,
    size: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct FileEntry {
    path: String,
    name: String,
    size: u64,
    modified: u64,
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn app_dir(app: &tauri::AppHandle, sub: &str) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?.join(sub);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

/// Copie `target` dans `backups/<horodatage>/` avec un `meta.json` qui retient
/// d'où vient le fichier, pour pouvoir le restaurer.
fn backup_file(app: &tauri::AppHandle, target: &Path) -> Result<String, String> {
    let mut stamp = now_ms();
    let root = app_dir(app, "backups")?;
    let mut dir = root.join(stamp.to_string());
    while dir.exists() {
        stamp += 1;
        dir = root.join(stamp.to_string());
    }
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let dest = dir.join(target.file_name().unwrap_or_default());
    fs::copy(target, &dest).map_err(|e| e.to_string())?;
    let meta = serde_json::json!({ "original": to_string(target), "created": stamp });
    fs::write(dir.join("meta.json"), meta.to_string()).map_err(|e| e.to_string())?;
    Ok(to_string(&dest))
}

fn header(request: &tauri::ipc::Request, name: &str) -> Option<String> {
    request
        .headers()
        .get(name)
        .and_then(|v| v.to_str().ok())
        .map(percent_decode)
}

/// Écrit un fichier (PNG, projet…). Le corps de la requête contient les octets,
/// l'en-tête `path` la destination. Si le fichier existe déjà et que l'en-tête
/// `backup` ne vaut pas `0`, l'ancienne version est d'abord sauvegardée.
/// Renvoie le chemin de la sauvegarde, s'il y en a une.
#[tauri::command]
fn write_texture(
    app: tauri::AppHandle,
    request: tauri::ipc::Request,
) -> Result<Option<String>, String> {
    let path = header(&request, "path").ok_or_else(|| "Chemin de destination manquant.".to_string())?;
    let want_backup = header(&request, "backup").map(|v| v != "0").unwrap_or(true);
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("Données du fichier manquantes.".into());
    };
    let target = PathBuf::from(&path);
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }

    let backup = if want_backup && target.is_file() {
        Some(backup_file(&app, &target)?)
    } else {
        None
    };

    // Écriture dans un fichier temporaire puis renommage : un plantage en
    // pleine écriture ne laisse jamais un fichier à moitié écrit.
    let tmp = target.with_extension("ttsu-tmp");
    fs::write(&tmp, bytes).map_err(|e| format!("Écriture impossible de {path} : {e}"))?;
    fs::rename(&tmp, &target).map_err(|e| format!("Écriture impossible de {path} : {e}"))?;
    Ok(backup)
}

#[tauri::command]
fn backups_dir(app: tauri::AppHandle) -> Result<String, String> {
    app_dir(&app, "backups").map(|d| to_string(&d))
}

/// Dossier de données de l'appli (`autosave`, `backups`…), créé au besoin.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct PluginSource {
    /// Dossier du plugin.
    dir: String,
    /// Contenu de plugin.json.
    manifest: String,
    /// Code du fichier principal (vide en cas d'erreur).
    code: String,
    error: Option<String>,
}

/// Plugins installés : un dossier par plugin dans `plugins/`, avec `plugin.json` et le script principal.
#[tauri::command]
fn list_plugins(app: tauri::AppHandle) -> Result<Vec<PluginSource>, String> {
    let root = app_dir(&app, "plugins")?;
    let mut out = vec![];
    let mut dirs: Vec<PathBuf> = fs::read_dir(&root)
        .map_err(|e| e.to_string())?
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.is_dir())
        .collect();
    dirs.sort();
    for dir in dirs {
        let mf = dir.join("plugin.json");
        if !mf.is_file() {
            continue;
        }
        let manifest = fs::read_to_string(&mf).unwrap_or_default();
        let main = serde_json::from_str::<serde_json::Value>(&manifest)
            .ok()
            .and_then(|v| v.get("main").and_then(|m| m.as_str()).map(|s| s.to_string()))
            .unwrap_or_else(|| "main.js".into());
        let (code, error) = if main.contains("..") {
            (String::new(), Some("Chemin du script invalide.".to_string()))
        } else {
            match fs::read_to_string(dir.join(&main)) {
                Ok(c) => (c, None),
                Err(e) => (String::new(), Some(format!("{main} illisible : {e}"))),
            }
        };
        out.push(PluginSource { dir: to_string(&dir), manifest, code, error });
    }
    Ok(out)
}

#[tauri::command]
fn app_data_dir(app: tauri::AppHandle, sub: String) -> Result<String, String> {
    if sub.contains("..") {
        return Err("Sous-dossier invalide.".into());
    }
    app_dir(&app, &sub).map(|d| to_string(&d))
}

#[tauri::command]
fn list_backups(app: tauri::AppHandle) -> Result<Vec<BackupEntry>, String> {
    collect_backups(&app)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct PruneResult {
    removed: usize,
    freed: u64,
    kept: usize,
    kept_bytes: u64,
}

/// Supprime les vieilles sauvegardes : au-delà de `keep` versions par fichier, ou plus vieilles
/// que `max_days` jours (0 = sans limite). La plus récente de chaque fichier est toujours gardée.
/// `dry_run` : ne supprime rien, renvoie seulement les chiffres.
#[tauri::command]
fn prune_backups(app: tauri::AppHandle, keep: usize, max_days: u64, dry_run: bool) -> Result<PruneResult, String> {
    let all = collect_backups(&app)?; // du plus récent au plus ancien
    let limit = if max_days > 0 { now_ms().saturating_sub(max_days * 86_400_000) } else { 0 };
    let mut seen: std::collections::HashMap<String, usize> = std::collections::HashMap::new();
    let mut res = PruneResult { removed: 0, freed: 0, kept: 0, kept_bytes: 0 };
    let mut doomed = std::collections::HashSet::new();
    for b in &all {
        let key = if b.original.is_empty() { b.path.to_lowercase() } else { b.original.to_lowercase().trim_end_matches(".off").to_string() };
        let n = seen.entry(key).or_insert(0);
        *n += 1;
        let too_many = keep > 0 && *n > keep;
        let too_old = *n > 1 && limit > 0 && b.created < limit;
        if too_many || too_old {
            res.removed += 1;
            res.freed += b.size;
            doomed.insert(b.dir.clone());
        } else {
            res.kept += 1;
            res.kept_bytes += b.size;
        }
    }
    if !dry_run {
        let root = app_dir(&app, "backups")?;
        for d in doomed {
            let dir = PathBuf::from(&d);
            if dir.starts_with(&root) {
                let _ = fs::remove_dir_all(dir);
            }
        }
    }
    Ok(res)
}

fn collect_backups(app: &tauri::AppHandle) -> Result<Vec<BackupEntry>, String> {
    let root = app_dir(app, "backups")?;
    let mut out = vec![];
    for dir in fs::read_dir(&root).map_err(|e| e.to_string())?.flatten() {
        let dir = dir.path();
        if !dir.is_dir() {
            continue;
        }
        let meta: serde_json::Value = fs::read_to_string(dir.join("meta.json"))
            .ok()
            .and_then(|t| serde_json::from_str(&t).ok())
            .unwrap_or_default();
        let created = meta["created"].as_u64().unwrap_or_else(|| {
            dir.file_name()
                .and_then(|n| n.to_string_lossy().parse::<u64>().ok())
                .map(|n| if n < 10_000_000_000 { n * 1000 } else { n })
                .unwrap_or(0)
        });
        let Ok(files) = fs::read_dir(&dir) else { continue };
        for f in files.flatten() {
            let p = f.path();
            if p.file_name().map(|n| n == "meta.json").unwrap_or(true) || !p.is_file() {
                continue;
            }
            out.push(BackupEntry {
                dir: to_string(&dir),
                name: p.file_name().unwrap_or_default().to_string_lossy().to_string(),
                original: meta["original"].as_str().unwrap_or_default().to_string(),
                size: f.metadata().map(|m| m.len()).unwrap_or(0),
                path: to_string(&p),
                created,
            });
        }
    }
    out.sort_by(|a, b| b.created.cmp(&a.created));
    Ok(out)
}

/// Remet une sauvegarde à sa place. La version actuelle est sauvegardée avant.
#[tauri::command]
fn restore_backup(app: tauri::AppHandle, path: String, original: String) -> Result<(), String> {
    let src = PathBuf::from(&path);
    let root = app_dir(&app, "backups")?;
    if !src.starts_with(&root) || !src.is_file() {
        return Err("Sauvegarde introuvable.".into());
    }
    let target = PathBuf::from(&original);
    if original.is_empty() {
        return Err("Emplacement d'origine inconnu pour cette sauvegarde.".into());
    }
    if target.is_file() {
        backup_file(&app, &target)?;
    }
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    fs::copy(&src, &target).map_err(|e| e.to_string())?;
    Ok(())
}

/// Supprime une sauvegarde ou une sauvegarde automatique (uniquement dans le dossier de l'appli).
#[tauri::command]
fn delete_app_file(app: tauri::AppHandle, path: String) -> Result<(), String> {
    let root = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let p = PathBuf::from(&path);
    if !p.starts_with(&root) || path.contains("..") {
        return Err("Suppression refusée hors du dossier de l'appli.".into());
    }
    if p.is_dir() {
        fs::remove_dir_all(&p).map_err(|e| e.to_string())
    } else if p.is_file() {
        fs::remove_file(&p).map_err(|e| e.to_string())
    } else {
        Ok(())
    }
}

/// Liste les fichiers d'un dossier ayant l'extension donnée (sans récursion).
#[tauri::command]
fn list_files(dir: String, ext: String) -> Result<Vec<FileEntry>, String> {
    let root = PathBuf::from(&dir);
    if !root.is_dir() {
        return Ok(vec![]);
    }
    let mut out = vec![];
    for f in fs::read_dir(&root).map_err(|e| e.to_string())?.flatten() {
        let p = f.path();
        let ok = p
            .extension()
            .map(|e| e.to_string_lossy().eq_ignore_ascii_case(&ext))
            .unwrap_or(false);
        if !ok || !p.is_file() {
            continue;
        }
        let meta = f.metadata().ok();
        out.push(FileEntry {
            name: p.file_stem().unwrap_or_default().to_string_lossy().to_string(),
            path: to_string(&p),
            size: meta.as_ref().map(|m| m.len()).unwrap_or(0),
            modified: meta
                .and_then(|m| m.modified().ok())
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0),
        });
    }
    out.sort_by(|a, b| b.modified.cmp(&a.modified));
    Ok(out)
}

#[tauri::command]
fn file_exists(path: String) -> bool {
    Path::new(&path).is_file()
}

// ---------- assets du jeu (AssetRipper) ----------

fn with_index<T>(root: &str, force: bool, f: impl FnOnce(&game_assets::Index) -> T) -> Result<T, String> {
    // On accepte le dossier d'export AssetRipper lui-même ou son sous-dossier Assets.
    let mut dir = PathBuf::from(root);
    for sub in [["ExportedProject", "Assets"].as_slice(), ["Assets"].as_slice()] {
        let candidate = sub.iter().fold(dir.clone(), |p, s| p.join(s));
        if candidate.is_dir() {
            dir = candidate;
            break;
        }
    }
    let root = &*dir.to_string_lossy().into_owned();
    let mut guard = game_assets::INDEX.lock().map_err(|e| e.to_string())?;
    let stale = guard.as_ref().map(|i| i.root() != Path::new(root)).unwrap_or(true);
    if force || stale {
        *guard = Some(game_assets::build(Path::new(root))?);
    }
    Ok(f(guard.as_ref().unwrap()))
}

/// (Re)construit l'index des assets exportés : textures, matériaux, meshes et liens.
#[tauri::command]
async fn index_game_assets(root: String) -> Result<game_assets::IndexStats, String> {
    tauri::async_runtime::spawn_blocking(move || with_index(&root, true, |i| i.stats()))
        .await
        .map_err(|e| e.to_string())?
}

/// Modèles du jeu qui utilisent la texture donnée (nom sans extension).
#[tauri::command]
async fn find_game_models(root: String, texture: String) -> Result<Vec<game_assets::ModelMatch>, String> {
    tauri::async_runtime::spawn_blocking(move || with_index(&root, false, |i| i.find(&texture)))
        .await
        .map_err(|e| e.to_string())?
}

/// Données des cartes du jeu (monstres, extensions, images de cadre…).
#[tauri::command]
async fn game_card_data(root: String) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || with_index(&root, false, game_cards::card_data))
        .await
        .map_err(|e| e.to_string())??
}

/// Toutes les textures d'origine du jeu (pour démarrer un projet à partir d'elles).
#[tauri::command]
async fn list_game_textures(root: String) -> Result<Vec<game_assets::GameTexture>, String> {
    tauri::async_runtime::spawn_blocking(move || with_index(&root, false, |i| i.list_textures()))
        .await
        .map_err(|e| e.to_string())?
}

/// Miniature PNG (côté max `size` px) mise en cache dans %APPDATA%\…\thumbs.
/// Renvoie le chemin de la miniature, ou l'original s'il est déjà petit.
#[tauri::command]
async fn thumbnail(app: tauri::AppHandle, path: String, size: u32) -> Result<String, String> {
    let dir = app_dir(&app, "thumbs")?;
    tauri::async_runtime::spawn_blocking(move || make_thumbnail(&dir, &path, size.clamp(32, 512)))
        .await
        .map_err(|e| e.to_string())?
}

fn make_thumbnail(dir: &Path, path: &str, size: u32) -> Result<String, String> {
    use std::hash::{Hash, Hasher};
    let meta = fs::metadata(path).map_err(|e| format!("{path} : {e}"))?;
    let modified = meta.modified().ok().and_then(|m| m.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_millis()).unwrap_or(0);
    let mut h = std::collections::hash_map::DefaultHasher::new();
    (path.to_lowercase(), modified, meta.len(), size).hash(&mut h);
    let out = dir.join(format!("{:016x}.png", h.finish()));
    if out.is_file() {
        return Ok(to_string(&out));
    }
    // `nom.png.off` (texture désactivée) : le format se devine au contenu, pas à l'extension.
    let reader = || image::ImageReader::open(path).and_then(|r| r.with_guessed_format()).map_err(|e| e.to_string());
    let (w, ht) = reader()?.into_dimensions().map_err(|e| e.to_string())?;
    if w <= size && ht <= size && !path.to_lowercase().ends_with(".off") {
        return Ok(path.to_string());
    }
    let img = reader()?.decode().map_err(|e| e.to_string())?;
    let small = img.resize(size, size, image::imageops::FilterType::Triangle);
    let tmp = out.with_extension("tmp");
    small.save_with_format(&tmp, image::ImageFormat::Png).map_err(|e| e.to_string())?;
    fs::rename(&tmp, &out).map_err(|e| e.to_string())?;
    Ok(to_string(&out))
}

/// Décode TGA, DDS, TIF, PSD… (corps = octets du fichier, en-tête `ext`).
#[tauri::command]
async fn decode_image(request: tauri::ipc::Request<'_>) -> Result<tauri::ipc::Response, String> {
    let ext = header(&request, "ext").unwrap_or_default();
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("Données de l'image manquantes.".into());
    };
    let bytes = bytes.clone();
    tauri::async_runtime::spawn_blocking(move || formats::decode(&bytes, &ext))
        .await
        .map_err(|e| e.to_string())?
        .map(tauri::ipc::Response::new)
}

/// Convertit un PNG vers un autre format (en-têtes `ext` et `quality`).
#[tauri::command]
async fn convert_image(request: tauri::ipc::Request<'_>) -> Result<tauri::ipc::Response, String> {
    let ext = header(&request, "ext").unwrap_or_else(|| "png".into());
    let quality = header(&request, "quality").and_then(|q| q.parse().ok()).unwrap_or(92);
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("Données de l'image manquantes.".into());
    };
    let bytes = bytes.clone();
    tauri::async_runtime::spawn_blocking(move || formats::convert(&bytes, &ext, quality))
        .await
        .map_err(|e| e.to_string())?
        .map(tauri::ipc::Response::new)
}

const LIBRARY_CATEGORIES: [&str; 7] = ["Logos", "Stickers", "Effets", "Holographiques", "Textures", "Icônes", "Cadres"];
const LIBRARY_EXT: [&str; 13] = ["png", "jpg", "jpeg", "webp", "bmp", "gif", "svg", "tga", "dds", "tif", "tiff", "psd", "ico"];

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct LibraryItem {
    category: String,
    name: String,
    path: String,
    size: u64,
    modified: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Library {
    root: String,
    categories: Vec<String>,
    items: Vec<LibraryItem>,
}

/// Bibliothèque perso : %APPDATA%\…\library\<Catégorie>\images (sous-dossiers compris).
#[tauri::command]
fn library_list(app: tauri::AppHandle) -> Result<Library, String> {
    let root = app_dir(&app, "library")?;
    for c in LIBRARY_CATEGORIES {
        let _ = fs::create_dir_all(root.join(c));
    }
    let mut categories: Vec<String> = LIBRARY_CATEGORIES.iter().map(|c| c.to_string()).collect();
    let mut items = vec![];
    for entry in fs::read_dir(&root).map_err(|e| e.to_string())?.flatten() {
        let dir = entry.path();
        if !dir.is_dir() {
            continue;
        }
        let category = entry.file_name().to_string_lossy().to_string();
        if !categories.contains(&category) {
            categories.push(category.clone());
        }
        let mut stack = vec![dir];
        while let Some(d) = stack.pop() {
            for f in fs::read_dir(&d).into_iter().flatten().flatten() {
                let p = f.path();
                if p.is_dir() {
                    stack.push(p);
                    continue;
                }
                let ext = p.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
                if !LIBRARY_EXT.contains(&ext.as_str()) {
                    continue;
                }
                let meta = f.metadata().ok();
                items.push(LibraryItem {
                    category: category.clone(),
                    name: p.file_stem().unwrap_or_default().to_string_lossy().to_string(),
                    path: to_string(&p),
                    size: meta.as_ref().map(|m| m.len()).unwrap_or(0),
                    modified: meta
                        .and_then(|m| m.modified().ok())
                        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                        .map(|d| d.as_millis() as u64)
                        .unwrap_or(0),
                });
            }
        }
    }
    items.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    Ok(Library { root: to_string(&root), categories, items })
}

/// Copie des images dans une catégorie de la bibliothèque. Renvoie le nombre de fichiers copiés.
#[tauri::command]
fn library_add(app: tauri::AppHandle, category: String, files: Vec<String>) -> Result<usize, String> {
    if category.is_empty() || category.contains(['/', '\\', ':']) || category.contains("..") {
        return Err("Catégorie invalide.".into());
    }
    let dir = app_dir(&app, "library")?.join(&category);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let mut n = 0;
    for f in files {
        let src = PathBuf::from(&f);
        let Some(name) = src.file_name() else { continue };
        let stem = src.file_stem().unwrap_or_default().to_string_lossy().to_string();
        let ext = src.extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_default();
        let mut dest = dir.join(name);
        let mut i = 2;
        while dest.exists() {
            dest = dir.join(format!("{stem} ({i}){ext}"));
            i += 1;
        }
        fs::copy(&src, &dest).map_err(|e| format!("{f} : {e}"))?;
        n += 1;
    }
    Ok(n)
}

/// Dimensions d'une image sans la décoder entièrement.
#[tauri::command]
fn image_size(path: String) -> Result<(u32, u32), String> {
    image::image_dimensions(&path).map_err(|e| e.to_string())
}

// ---------- vérification du mod ----------

/// Vérifie tout le dossier de textures du mod. `root` (dossier AssetRipper) est
/// facultatif : sans lui on ne contrôle que les formats et les doublons.
#[tauri::command]
async fn check_mod(textures_dir: String, root: Option<String>) -> Result<mod_check::Report, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let dir = PathBuf::from(&textures_dir);
        match root.filter(|r| !r.is_empty()) {
            Some(r) => with_index(&r, false, |i| mod_check::check(&dir, Some(i)))?,
            None => mod_check::check(&dir, None),
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Le nom existe-t-il dans le jeu ? (utilisé à l'enregistrement)
#[tauri::command]
async fn check_texture_name(root: String, name: String) -> Result<mod_check::NameCheck, String> {
    tauri::async_runtime::spawn_blocking(move || with_index(&root, false, |i| mod_check::check_name(i, &name)))
        .await
        .map_err(|e| e.to_string())?
}

/// Renomme une texture du mod (uniquement à l'intérieur du dossier du mod).
#[tauri::command]
fn rename_texture(textures_dir: String, path: String, new_name: String) -> Result<String, String> {
    let root = fs::canonicalize(&textures_dir).map_err(|e| e.to_string())?;
    let file = fs::canonicalize(&path).map_err(|e| e.to_string())?;
    if !file.starts_with(&root) || !file.is_file() {
        return Err("Ce fichier n'est pas dans le dossier du mod.".into());
    }
    mod_check::rename_in_place(Path::new(&path), &new_name)
}

/// Met en pause (`.png` → `.png.off`) ou réactive une texture du mod. Renvoie le nouveau chemin.
#[tauri::command]
fn toggle_texture(textures_dir: String, path: String, enable: bool) -> Result<String, String> {
    let file = inside_mod(&textures_dir, &path)?;
    let name = file.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    let lower = name.to_lowercase();
    let target = if enable {
        if !lower.ends_with(".png.off") {
            return Ok(path);
        }
        file.with_file_name(&name[..name.len() - 4])
    } else {
        if !lower.ends_with(".png") {
            return Ok(path);
        }
        file.with_file_name(format!("{name}.off"))
    };
    if target.exists() {
        return Err(format!("{} existe déjà.", target.file_name().unwrap_or_default().to_string_lossy()));
    }
    fs::rename(&file, &target).map_err(|e| e.to_string())?;
    Ok(to_string(&target))
}

/// Garde une copie de l'archive d'un pack installé (pour le réappliquer en priorité plus tard).
#[tauri::command]
fn store_pack(app: tauri::AppHandle, path: String) -> Result<String, String> {
    let src = PathBuf::from(&path);
    let name = src.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| "pack.zip".into());
    let dir = app_dir(&app, "packs")?;
    let out = dir.join(format!("{}_{name}", now_ms()));
    fs::copy(&src, &out).map_err(|e| format!("Copie du pack impossible : {e}"))?;
    Ok(to_string(&out))
}

#[tauri::command]
fn game_running() -> bool {
    game::running()
}

#[tauri::command]
async fn reload_game(key: Option<String>) -> Result<(), String> {
    let vk = game::vk_of(key.as_deref().unwrap_or("F5"))?;
    tauri::async_runtime::spawn_blocking(move || game::reload(vk))
        .await
        .map_err(|e| e.to_string())?
}

/// Écrit des octets reçus de l'interface (fichier glissé dans la fenêtre) dans le dossier temporaire de l'app.
#[tauri::command]
fn save_temp(app: tauri::AppHandle, request: tauri::ipc::Request) -> Result<String, String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("Données attendues en binaire.".into());
    };
    let name = header(&request, "x-name").unwrap_or_else(|| "fichier".into());
    let safe: String = name
        .chars()
        .map(|c| if c.is_alphanumeric() || "._- ".contains(c) { c } else { '_' })
        .collect();
    let dir = app_dir(&app, "temp")?;
    let out = dir.join(format!("{}_{safe}", now_ms()));
    fs::write(&out, bytes).map_err(|e| e.to_string())?;
    Ok(to_string(&out))
}

fn inside_mod(textures_dir: &str, path: &str) -> Result<PathBuf, String> {
    let root = fs::canonicalize(textures_dir).map_err(|e| e.to_string())?;
    let file = fs::canonicalize(path).map_err(|e| e.to_string())?;
    if !file.starts_with(&root) || !file.is_file() {
        return Err("Ce fichier n'est pas dans le dossier du mod.".into());
    }
    Ok(PathBuf::from(path))
}

/// Correction automatique : `resize` (à width×height) ou `png` (conversion en PNG).
/// L'ancienne version part dans les sauvegardes. Renvoie le chemin final.
#[tauri::command]
async fn fix_texture(
    app: tauri::AppHandle,
    textures_dir: String,
    path: String,
    action: String,
    width: Option<u32>,
    height: Option<u32>,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let file = inside_mod(&textures_dir, &path)?;
        let ext = file.extension().map(|e| e.to_string_lossy().to_string()).unwrap_or_default();
        let bytes = fs::read(&file).map_err(|e| e.to_string())?;
        let mut img = formats::flatten(&bytes, &ext)?;
        let target = match action.as_str() {
            "resize" => {
                let (w, h) = (width.ok_or("Largeur manquante.")?, height.ok_or("Hauteur manquante.")?);
                if w == 0 || h == 0 || w > 16384 || h > 16384 {
                    return Err("Taille invalide.".into());
                }
                img = image::imageops::resize(&img, w, h, image::imageops::FilterType::Lanczos3);
                file.with_extension("png")
            }
            "png" => {
                let t = file.with_extension("png");
                if t.is_file() && t != file {
                    return Err(format!("« {} » existe déjà.", t.file_name().unwrap_or_default().to_string_lossy()));
                }
                t
            }
            _ => return Err("Action inconnue.".into()),
        };
        backup_file(&app, &file)?;
        let png = formats::encode_png(&img)?;
        let tmp = target.with_extension("ttsu-tmp");
        fs::write(&tmp, png).map_err(|e| e.to_string())?;
        fs::rename(&tmp, &target).map_err(|e| e.to_string())?;
        if target != file {
            fs::remove_file(&file).map_err(|e| e.to_string())?;
        }
        Ok(to_string(&target))
    })
    .await
    .map_err(|e| e.to_string())?
}

// ---------- packs de textures (.zip) ----------

#[tauri::command]
async fn export_pack(
    textures_dir: String,
    dest: String,
    rel_paths: Vec<String>,
    manifest: String,
    preview: Option<Vec<u8>>,
) -> Result<usize, String> {
    tauri::async_runtime::spawn_blocking(move || {
        packs::export(Path::new(&textures_dir), Path::new(&dest), &rel_paths, &manifest, preview.as_deref())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn inspect_pack(zip: String, textures_dir: String) -> Result<packs::PackInfo, String> {
    tauri::async_runtime::spawn_blocking(move || packs::inspect(Path::new(&zip), Path::new(&textures_dir)))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn install_pack(app: tauri::AppHandle, zip: String, textures_dir: String, only: Vec<String>) -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        packs::install(Path::new(&zip), Path::new(&textures_dir), &only, |t| backup_file(&app, t).map(|_| ()))
    })
    .await
    .map_err(|e| e.to_string())?
}

// ---------- IA (phase 6) ----------

/// Clé API enregistrée, masquée (ou rien).
#[tauri::command]
fn ai_key_status(app: tauri::AppHandle) -> Result<Option<String>, String> {
    let dir = app_dir(&app, "")?;
    Ok(ai::load_key(&dir).map(|k| ai::masked(&k)))
}

#[tauri::command]
fn ai_set_key(app: tauri::AppHandle, key: String) -> Result<(), String> {
    ai::save_key(&app_dir(&app, "")?, &key)
}

fn ai_key(app: &tauri::AppHandle) -> Result<String, String> {
    ai::load_key(&app_dir(app, "")?).ok_or_else(|| "Aucune clé API : ajoute ta clé Stability AI dans l'Atelier IA (onglet Clé API).".into())
}

#[tauri::command]
async fn ai_balance(app: tauri::AppHandle) -> Result<f64, String> {
    ai::balance(&ai_key(&app)?).await
}

#[tauri::command]
async fn ai_call(app: tauri::AppHandle, call: ai::Call) -> Result<tauri::ipc::Response, String> {
    ai::call(&ai_key(&app)?, call).await.map(tauri::ipc::Response::new)
}

mod api_server;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(api_server::ApiState::default())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            detect_game,
            list_plugins,
            resolve_mod,
            list_textures,
            read_file,
            write_texture,
            backups_dir,
            app_data_dir,
            list_backups,
            restore_backup,
            delete_app_file,
            list_files,
            file_exists,
            index_game_assets,
            find_game_models,
            list_game_textures,
            thumbnail,
            image_size,
            decode_image,
            convert_image,
            library_list,
            library_add,
            game_card_data,
            check_mod,
            check_texture_name,
            rename_texture,
            fix_texture,
            export_pack,
            inspect_pack,
            install_pack,
            ai_key_status,
            ai_set_key,
            ai_balance,
            ai_call,
            toggle_texture,
            game_running,
            reload_game,
            save_temp,
            prune_backups,
            store_pack,
            api_server::api_start,
            api_server::api_stop,
            api_server::api_reply
        ])
        .run(tauri::generate_context!())
        .expect("erreur au lancement de TCG Texture Studio");
}
