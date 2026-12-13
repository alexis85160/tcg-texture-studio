//! Packs de textures à partager : un .zip avec `pack.json` et `objects_textures/…`.

use serde::Serialize;
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PackEntry {
    /// Chemin dans le zip.
    pub zip_path: String,
    /// Chemin relatif à objects_textures une fois installé.
    pub rel_path: String,
    pub size: u64,
    pub exists: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PackInfo {
    pub manifest: Option<serde_json::Value>,
    pub entries: Vec<PackEntry>,
    /// Aperçu (pack.png) encodé en base64, s'il existe.
    pub preview: Option<String>,
}

/// Chemin relatif propre (pas de `..`, pas de lecteur, séparateurs `/`).
fn clean_rel(p: &str) -> Option<String> {
    let p = p.replace('\\', "/");
    let parts: Vec<&str> = p.split('/').filter(|s| !s.is_empty() && *s != ".").collect();
    if parts.is_empty() || parts.iter().any(|s| *s == ".." || s.contains(':')) {
        return None;
    }
    Some(parts.join("/"))
}

/// Où le fichier du zip va dans le mod (None = on l'ignore).
fn target_rel(zip_path: &str) -> Option<String> {
    let rel = clean_rel(zip_path)?;
    if !rel.to_lowercase().ends_with(".png") {
        return None;
    }
    let lower = rel.to_lowercase();
    // Accepte « objects_textures/… », « TextureReplacer/objects_textures/… » ou des PNG à la racine.
    if let Some(i) = lower.find("objects_textures/") {
        return Some(rel[i + "objects_textures/".len()..].to_string());
    }
    if lower.contains("objects_meshes/") || rel == "pack.png" {
        return None;
    }
    Some(rel)
}

fn b64(bytes: &[u8]) -> String {
    const T: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut s = String::with_capacity(bytes.len() * 4 / 3 + 4);
    for c in bytes.chunks(3) {
        let n = (c[0] as u32) << 16 | (*c.get(1).unwrap_or(&0) as u32) << 8 | *c.get(2).unwrap_or(&0) as u32;
        s.push(T[(n >> 18) as usize & 63] as char);
        s.push(T[(n >> 12) as usize & 63] as char);
        s.push(if c.len() > 1 { T[(n >> 6) as usize & 63] as char } else { '=' });
        s.push(if c.len() > 2 { T[n as usize & 63] as char } else { '=' });
    }
    s
}

pub fn export(textures_dir: &Path, dest: &Path, rel_paths: &[String], manifest: &str, preview: Option<&[u8]>) -> Result<usize, String> {
    let file = fs::File::create(dest).map_err(|e| format!("Impossible de créer {} : {e}", dest.display()))?;
    let mut zip = zip::ZipWriter::new(file);
    let opts = zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);
    zip.start_file("pack.json", opts).map_err(|e| e.to_string())?;
    zip.write_all(manifest.as_bytes()).map_err(|e| e.to_string())?;
    if let Some(p) = preview {
        zip.start_file("pack.png", opts).map_err(|e| e.to_string())?;
        zip.write_all(p).map_err(|e| e.to_string())?;
    }
    let mut n = 0;
    for rel in rel_paths {
        let Some(rel) = clean_rel(rel) else { continue };
        let src = textures_dir.join(&rel);
        let Ok(bytes) = fs::read(&src) else { continue };
        // Les PNG sont déjà compressés : on les range tels quels.
        let stored = zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored);
        zip.start_file(format!("objects_textures/{rel}"), stored).map_err(|e| e.to_string())?;
        zip.write_all(&bytes).map_err(|e| e.to_string())?;
        n += 1;
    }
    zip.finish().map_err(|e| e.to_string())?;
    Ok(n)
}

/// Parcourt les fichiers d'une archive .zip ou .7z. `visit` reçoit le nom, la taille et le contenu.
fn walk(path: &Path, mut visit: impl FnMut(&str, u64, &mut dyn Read) -> Result<(), String>) -> Result<(), String> {
    let is_7z = path.extension().map(|e| e.to_string_lossy().eq_ignore_ascii_case("7z")).unwrap_or(false);
    if is_7z {
        let mut reader = sevenz_rust2::ArchiveReader::open(path, sevenz_rust2::Password::empty())
            .map_err(|e| format!("Ce fichier n'est pas un .7z lisible : {e}"))?;
        let mut failed = None;
        reader
            .for_each_entries(|entry, data| {
                if entry.is_directory() {
                    return Ok(true);
                }
                if let Err(e) = visit(entry.name(), entry.size(), data) {
                    failed = Some(e);
                    return Ok(false);
                }
                Ok(true)
            })
            .map_err(|e| format!("Lecture du .7z impossible : {e}"))?;
        return failed.map_or(Ok(()), Err);
    }
    let f = fs::File::open(path).map_err(|e| format!("Impossible d'ouvrir le pack : {e}"))?;
    let mut z = zip::ZipArchive::new(f).map_err(|e| format!("Ce fichier n'est pas un .zip valide : {e}"))?;
    for i in 0..z.len() {
        let mut f = z.by_index(i).map_err(|e| e.to_string())?;
        if f.is_dir() {
            continue;
        }
        let name = f.name().to_string();
        let size = f.size();
        visit(&name, size, &mut f)?;
    }
    Ok(())
}

pub fn inspect(zip_path: &Path, textures_dir: &Path) -> Result<PackInfo, String> {
    let mut manifest = None;
    let mut preview = None;
    let mut entries = vec![];
    walk(zip_path, |name, size, f| {
        let name = name.replace('\\', "/");
        let base = name.rsplit('/').next().unwrap_or(&name).to_lowercase();
        if base == "pack.json" && manifest.is_none() {
            let mut s = String::new();
            if f.read_to_string(&mut s).is_ok() {
                manifest = serde_json::from_str(&s).ok();
            }
            return Ok(());
        }
        if base == "pack.png" && preview.is_none() && size < 8_000_000 {
            let mut b = vec![];
            if f.read_to_end(&mut b).is_ok() {
                preview = Some(b64(&b));
            }
            return Ok(());
        }
        if let Some(rel) = target_rel(&name) {
            let exists = textures_dir.join(&rel).is_file();
            entries.push(PackEntry { zip_path: name, rel_path: rel, size, exists });
        }
        Ok(())
    })?;
    entries.sort_by(|a, b| a.rel_path.to_lowercase().cmp(&b.rel_path.to_lowercase()));
    Ok(PackInfo { manifest, entries, preview })
}

/// Installe les fichiers choisis. `backup` est appelé avant d'écraser un fichier.
pub fn install(
    zip_path: &Path,
    textures_dir: &Path,
    only: &[String],
    mut backup: impl FnMut(&Path) -> Result<(), String>,
) -> Result<Vec<String>, String> {
    let mut written = vec![];
    walk(zip_path, |name, _size, f| {
        let name = name.replace('\\', "/");
        if !only.is_empty() && !only.contains(&name) {
            return Ok(());
        }
        let Some(rel) = target_rel(&name) else { return Ok(()) };
        let target: PathBuf = textures_dir.join(&rel);
        if !target.starts_with(textures_dir) {
            return Ok(());
        }
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        if target.is_file() {
            backup(&target)?;
        }
        let mut bytes = vec![];
        f.read_to_end(&mut bytes).map_err(|e| e.to_string())?;
        fs::write(&target, bytes).map_err(|e| format!("Écriture impossible de {rel} : {e}"))?;
        written.push(rel);
        Ok(())
    })?;
    Ok(written)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rel() {
        assert_eq!(target_rel("MyPack/objects_textures/sub/A.png").as_deref(), Some("sub/A.png"));
        assert_eq!(target_rel("A.PNG").as_deref(), Some("A.PNG"));
        assert_eq!(target_rel("../evil.png"), None);
        assert_eq!(target_rel("C:/x.png"), None);
        assert_eq!(target_rel("pack.png"), None);
        assert_eq!(target_rel("readme.txt"), None);
        assert_eq!(b64(b"hi!"), "aGkh");
        assert_eq!(b64(b"h"), "aA==");
    }
}
