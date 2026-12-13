//! Données des cartes du jeu (SO_MonsterData) : monstres, extensions et images
//! utilisées pour monter une carte (fond, cadre, bordure, rareté, masques…).
//!
//! Le fichier Unity est lu en YAML puis converti en JSON ; chaque référence de
//! sprite ({fileID: 21300000, guid: …}) est remplacée par { sprite, path } avec
//! le chemin de la texture PNG correspondante dans l'export AssetRipper.

use crate::game_assets::Index;
use serde_json::{json, Map, Value};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

static CACHE: Mutex<Option<(PathBuf, Value)>> = Mutex::new(None);

/// Images référencées directement par le prefab de la carte (Card3dUIGroup).
const NAMED: [&str; 8] = ["CardFullMask", "CardFoilMask", "CardBack", "CardDarkFadeBar", "EvoBorder", "EvoBasicIcon", "CardBorderMask", "CardCenterFrameMask"];

fn meta_guid(path: &Path) -> Option<String> {
    let text = fs::read_to_string(path).ok()?;
    text.lines().find_map(|l| l.strip_prefix("guid: ").map(|g| g.trim().to_string()))
}

/// guid de sprite → (nom du sprite, guid de sa texture).
fn sprite_map(assets: &Path) -> HashMap<String, (String, String)> {
    let mut out = HashMap::new();
    let Ok(dir) = fs::read_dir(assets.join("Sprite")) else { return out };
    for e in dir.flatten() {
        let p = e.path();
        if p.extension().map(|x| x != "asset").unwrap_or(true) {
            continue;
        }
        let Some(guid) = meta_guid(&PathBuf::from(format!("{}.meta", p.to_string_lossy()))) else { continue };
        let Ok(text) = fs::read_to_string(&p) else { continue };
        let tex = text.lines().find_map(|l| {
            let l = l.trim_start();
            l.strip_prefix("texture: {fileID: 2800000, guid: ")
                .map(|r| r.split(',').next().unwrap_or("").trim().to_string())
        });
        if let Some(tex) = tex {
            let name = p.file_stem().unwrap_or_default().to_string_lossy().to_string();
            out.insert(guid, (name, tex));
        }
    }
    out
}

fn convert(v: serde_yaml::Value, resolve: &dyn Fn(&str) -> Option<Value>) -> Value {
    match v {
        serde_yaml::Value::Null => Value::Null,
        serde_yaml::Value::Bool(b) => Value::Bool(b),
        serde_yaml::Value::Number(n) => {
            if let Some(i) = n.as_i64() {
                json!(i)
            } else if let Some(f) = n.as_f64() {
                json!(f)
            } else {
                Value::Null
            }
        }
        serde_yaml::Value::String(s) => Value::String(s),
        serde_yaml::Value::Sequence(seq) => Value::Array(seq.into_iter().map(|x| convert(x, resolve)).collect()),
        serde_yaml::Value::Mapping(m) => {
            // Référence d'objet Unity : {fileID: …, guid: …, type: …}
            if m.contains_key("fileID") && m.len() <= 3 {
                let guid = m.get("guid").and_then(|g| g.as_str().map(str::to_string));
                return match guid {
                    Some(g) => resolve(&g).unwrap_or(Value::Null),
                    None => Value::Null,
                };
            }
            let mut out = Map::new();
            for (k, val) in m {
                let key = match k {
                    serde_yaml::Value::String(s) => s,
                    other => serde_yaml::to_string(&other).unwrap_or_default().trim().to_string(),
                };
                out.insert(key, convert(val, resolve));
            }
            Value::Object(out)
        }
        serde_yaml::Value::Tagged(t) => convert(t.value, resolve),
    }
}

fn find_monster_data(assets: &Path) -> Option<PathBuf> {
    let direct = assets.join("MonoBehaviour").join("SO_MonsterData.asset");
    if direct.is_file() {
        return Some(direct);
    }
    fs::read_dir(assets.join("MonoBehaviour")).ok()?.flatten().map(|e| e.path()).find(|p| {
        p.extension().map(|x| x == "asset").unwrap_or(false)
            && fs::read_to_string(p).map(|t| t.contains("m_CardUISettingList:")).unwrap_or(false)
    })
}

pub fn card_data(idx: &Index) -> Result<Value, String> {
    let assets = idx.root().to_path_buf();
    if let Ok(guard) = CACHE.lock() {
        if let Some((root, v)) = guard.as_ref() {
            if *root == assets {
                return Ok(v.clone());
            }
        }
    }
    let file = find_monster_data(&assets).ok_or("Données des cartes introuvables (SO_MonsterData.asset).")?;
    let raw = fs::read_to_string(&file).map_err(|e| e.to_string())?;
    // En-têtes Unity (%YAML, %TAG, --- !u!114 &…) : on ne garde que le document.
    let body: String = raw
        .lines()
        .filter(|l| !l.starts_with('%') && !l.starts_with("--- "))
        .collect::<Vec<_>>()
        .join("\n");
    let yaml: serde_yaml::Value = serde_yaml::from_str(&body).map_err(|e| format!("SO_MonsterData illisible : {e}"))?;
    let mono = yaml.get("MonoBehaviour").cloned().unwrap_or(yaml);

    let sprites = sprite_map(&assets);
    let textures = idx.texture_files_by_guid();
    let resolve = |guid: &str| -> Option<Value> {
        let (name, path) = match sprites.get(guid) {
            Some((sname, tguid)) => (sname.clone(), textures.get(tguid.as_str())?.1.to_string()),
            None => {
                let (n, p) = textures.get(guid)?;
                (n.to_string(), p.to_string())
            }
        };
        Some(json!({ "sprite": name, "path": path }))
    };
    let mut data = convert(mono, &resolve);
    let named: Map<String, Value> = NAMED
        .iter()
        .filter_map(|n| idx.texture_path(n).map(|p| (n.to_string(), json!({ "sprite": n, "path": p }))))
        .collect();
    if let Value::Object(m) = &mut data {
        m.insert("named".into(), Value::Object(named));
    }
    if let Ok(mut guard) = CACHE.lock() {
        *guard = Some((assets, data.clone()));
    }
    Ok(data)
}
