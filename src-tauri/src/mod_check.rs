//! Vérification du dossier de textures du mod : noms inconnus du jeu, tailles
//! différentes de l'original, doublons, formats non pris en charge.

use crate::game_assets::Index;
use serde::Serialize;
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Issue {
    /// "error" | "warning" | "info"
    pub severity: &'static str,
    /// unknown | size | duplicate | format | case | unreadable | empty
    pub kind: &'static str,
    pub path: String,
    pub name: String,
    pub message: String,
    pub suggestions: Vec<String>,
    pub original: Option<String>,
    pub original_size: Option<(u32, u32)>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Report {
    pub files: usize,
    pub ok: usize,
    pub with_game: bool,
    pub issues: Vec<Issue>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NameCheck {
    pub known: bool,
    pub original: Option<String>,
    pub original_size: Option<(u32, u32)>,
    pub suggestions: Vec<String>,
}

fn walk(dir: &Path, out: &mut Vec<PathBuf>, depth: usize) {
    if depth > 12 {
        return;
    }
    let Ok(rd) = fs::read_dir(dir) else { return };
    for e in rd.flatten() {
        let p = e.path();
        if p.is_dir() {
            walk(&p, out, depth + 1);
        } else {
            out.push(p);
        }
    }
}

fn levenshtein(a: &str, b: &str) -> usize {
    let a: Vec<char> = a.chars().collect();
    let b: Vec<char> = b.chars().collect();
    let mut prev: Vec<usize> = (0..=b.len()).collect();
    let mut cur = vec![0; b.len() + 1];
    for i in 1..=a.len() {
        cur[0] = i;
        for j in 1..=b.len() {
            let cost = if a[i - 1] == b[j - 1] { 0 } else { 1 };
            cur[j] = (prev[j] + 1).min(cur[j - 1] + 1).min(prev[j - 1] + cost);
        }
        std::mem::swap(&mut prev, &mut cur);
    }
    prev[b.len()]
}

/// Les noms du jeu les plus proches (3 au plus), du plus proche au moins proche.
pub fn suggest(names: &[(String, String)], name: &str) -> Vec<String> {
    let low = name.to_lowercase();
    let max = (low.chars().count() / 3).clamp(2, 8);
    let mut scored: Vec<(usize, &String)> = names
        .iter()
        .filter_map(|(l, n)| {
            let d = levenshtein(&low, l);
            // un nom contenu dans l'autre est une piste aussi (suffixe ajouté…)
            let d = if d > max && (l.contains(&low) || low.contains(l.as_str())) && l.len() > 3 { max } else { d };
            (d <= max).then_some((d, n))
        })
        .collect();
    scored.sort_by(|a, b| a.0.cmp(&b.0).then(a.1.cmp(b.1)));
    scored.dedup_by(|a, b| a.1 == b.1);
    scored.into_iter().take(3).map(|(_, n)| n.clone()).collect()
}

fn lower_names(idx: &Index) -> (HashMap<String, (String, String)>, Vec<(String, String)>) {
    let mut map = HashMap::new();
    let mut list = vec![];
    for (n, p) in idx.texture_names() {
        let l = n.to_lowercase();
        map.entry(l.clone()).or_insert((n.to_string(), p.to_string()));
        list.push((l, n.to_string()));
    }
    list.sort();
    list.dedup();
    (map, list)
}

pub fn check_name(idx: &Index, name: &str) -> NameCheck {
    let (map, list) = lower_names(idx);
    match map.get(&name.to_lowercase()) {
        Some((_, p)) => NameCheck {
            known: true,
            original: Some(p.clone()),
            original_size: image::image_dimensions(p).ok(),
            suggestions: vec![],
        },
        None => NameCheck { known: false, original: None, original_size: None, suggestions: suggest(&list, name) },
    }
}

const IMAGE_EXT: [&str; 10] = ["png", "jpg", "jpeg", "tga", "bmp", "tif", "tiff", "webp", "dds", "psd"];

pub fn check(textures_dir: &Path, idx: Option<&Index>) -> Result<Report, String> {
    if !textures_dir.is_dir() {
        return Err(format!("Dossier introuvable : {}", textures_dir.display()));
    }
    let mut files = vec![];
    walk(textures_dir, &mut files, 0);
    files.sort();
    let names = idx.map(lower_names);
    let mut issues = vec![];
    let mut by_name: HashMap<String, Vec<String>> = HashMap::new();
    let mut count = 0usize;

    for f in &files {
        let fname = f.file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
        if fname.starts_with('.') || fname.eq_ignore_ascii_case("thumbs.db") || fname.eq_ignore_ascii_case("desktop.ini") {
            continue;
        }
        let ext = f.extension().map(|e| e.to_string_lossy().to_string()).unwrap_or_default();
        let lext = ext.to_lowercase();
        if !IMAGE_EXT.contains(&lext.as_str()) {
            continue;
        }
        count += 1;
        let path = f.to_string_lossy().to_string();
        let stem = f.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
        let push = |issues: &mut Vec<Issue>, severity, kind, message: String, suggestions: Vec<String>, original: Option<String>| {
            issues.push(Issue { severity, kind, path: path.clone(), name: stem.clone(), message, suggestions, original, original_size: None });
        };

        if lext != "png" {
            push(&mut issues, "error", "format", format!("Format .{ext} : le mod ne charge que les PNG. Exporte-la en PNG."), vec![], None);
            continue;
        }
        if ext != "png" {
            push(&mut issues, "info", "case", format!("Extension en majuscules (.{ext}). Préfère .png en minuscules."), vec![], None);
        }
        let size = fs::metadata(f).map(|m| m.len()).unwrap_or(0);
        if size == 0 {
            push(&mut issues, "error", "empty", "Fichier vide.".into(), vec![], None);
            continue;
        }
        let dims = match image::image_dimensions(f) {
            Ok(d) => d,
            Err(_) => {
                push(&mut issues, "error", "unreadable", "Image illisible ou abîmée.".into(), vec![], None);
                continue;
            }
        };
        by_name.entry(stem.to_lowercase()).or_default().push(path.clone());

        if let Some((map, list)) = &names {
            match map.get(&stem.to_lowercase()) {
                None => {
                    let sug = suggest(list, &stem);
                    let msg = if sug.is_empty() {
                        "Aucune texture du jeu ne porte ce nom : le mod l'ignorera.".to_string()
                    } else {
                        format!("Aucune texture du jeu ne porte ce nom. Vouliez-vous dire « {} » ?", sug[0])
                    };
                    push(&mut issues, "error", "unknown", msg, sug, None);
                }
                Some((real, orig)) => {
                    if real != &stem {
                        push(&mut issues, "info", "case", format!("Le jeu l'écrit « {real} » (majuscules différentes)."), vec![real.clone()], Some(orig.clone()));
                    }
                    if let Ok((ow, oh)) = image::image_dimensions(orig) {
                        if (ow, oh) != dims {
                            let ratio_mod = dims.0 as f64 / dims.1.max(1) as f64;
                            let ratio_orig = ow as f64 / oh.max(1) as f64;
                            let (sev, extra) = if (ratio_mod - ratio_orig).abs() > 0.01 {
                                ("warning", " Les proportions diffèrent : l'image sera déformée en jeu.")
                            } else {
                                ("info", " Mêmes proportions, ça marche mais pèse plus ou moins lourd.")
                            };
                            push(
                                &mut issues,
                                sev,
                                "size",
                                format!("{}×{} au lieu de {}×{} dans le jeu.{extra}", dims.0, dims.1, ow, oh),
                                vec![],
                                Some(orig.clone()),
                            );
                            if let Some(last) = issues.last_mut() {
                                last.original_size = Some((ow, oh));
                            }
                        }
                    }
                }
            }
        }
    }

    for (_, paths) in by_name.iter().filter(|(_, p)| p.len() > 1) {
        for p in paths {
            let stem = Path::new(p).file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
            let others: Vec<String> = paths
                .iter()
                .filter(|o| *o != p)
                .map(|o| Path::new(o).strip_prefix(textures_dir).map(|r| r.to_string_lossy().replace('\\', "/")).unwrap_or_else(|_| o.clone()))
                .collect();
            issues.push(Issue {
                severity: "warning",
                kind: "duplicate",
                path: p.clone(),
                name: stem,
                message: format!("Même nom ailleurs dans le mod ({}) : une seule sera utilisée.", others.join(", ")),
                suggestions: vec![],
                original: None,
                original_size: None,
            });
        }
    }

    let rank = |s: &str| match s {
        "error" => 0,
        "warning" => 1,
        _ => 2,
    };
    issues.sort_by(|a, b| rank(a.severity).cmp(&rank(b.severity)).then(a.kind.cmp(b.kind)).then(a.path.cmp(&b.path)));
    let flagged: std::collections::HashSet<&str> = issues.iter().map(|i| i.path.as_str()).collect();
    let ok = count.saturating_sub(flagged.len());
    Ok(Report { files: count, ok, with_game: idx.is_some(), issues })
}

/// Renomme un fichier en restant dans le même dossier (pas de chemin dans le nom).
pub fn rename_in_place(path: &Path, new_stem: &str) -> Result<String, String> {
    if new_stem.is_empty() || new_stem.contains(['/', '\\', ':', '*', '?', '"', '<', '>', '|']) || new_stem.contains("..") {
        return Err("Nom invalide.".into());
    }
    let mut ext = path.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_else(|| "png".into());
    if path.to_string_lossy().to_lowercase().ends_with(".png.off") {
        ext = "png.off".into(); // texture désactivée : elle le reste
    }
    let dir = path.parent().ok_or("Chemin invalide.")?;
    let target = dir.join(format!("{new_stem}.{ext}"));
    if target.exists() && target.to_string_lossy().to_lowercase() != path.to_string_lossy().to_lowercase() {
        return Err(format!("« {new_stem}.{ext} » existe déjà dans ce dossier."));
    }
    fs::rename(path, &target).map_err(|e| format!("Renommage impossible : {e}"))?;
    Ok(target.to_string_lossy().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn lev() {
        assert_eq!(levenshtein("cardbg_fire", "cardbg_fir"), 1);
        let names = vec![("cardbg_fire".to_string(), "CardBG_Fire".to_string()), ("cardback".to_string(), "CardBack".to_string())];
        assert_eq!(suggest(&names, "CardBG_Fier")[0], "CardBG_Fire");
        assert!(suggest(&names, "zzzzzzzzzzzzzz").is_empty());
    }
}
