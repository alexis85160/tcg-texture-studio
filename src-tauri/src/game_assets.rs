//! Index des assets du jeu exportés par AssetRipper.
//!
//! But : à partir du nom d'une texture (celui du fichier PNG du mod), retrouver
//! le ou les modèles 3D du jeu qui l'utilisent, et l'emplacement de matériau
//! (sous-mesh) concerné. Chaîne suivie :
//!
//!   texture (.meta → guid) → matériaux (.mat qui la citent)
//!   → composants MeshRenderer / SkinnedMeshRenderer des prefabs et scènes
//!   → mesh du MeshFilter du même GameObject (fichier .asset du dossier Mesh).

use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

#[derive(Default)]
pub struct Index {
    root: PathBuf,
    /// nom de texture en minuscules → guids
    textures: HashMap<String, Vec<String>>,
    /// fichiers image : (nom, chemin, taille, guid)
    texture_files: Vec<(String, String, u64, String)>,
    /// guid de matériau → (nom, guids des textures)
    materials: HashMap<String, (String, Vec<String>)>,
    /// guid de mesh → (nom, chemin)
    meshes: HashMap<String, (String, String)>,
    /// (guid mesh, guid matériau, emplacement) → nombre d'occurrences
    links: HashMap<(String, String, usize), u32>,
}

pub static INDEX: Mutex<Option<Index>> = Mutex::new(None);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelMatch {
    pub mesh_name: String,
    pub mesh_path: String,
    pub slot: usize,
    pub material: String,
    pub uses: u32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameTexture {
    pub name: String,
    pub path: String,
    pub size: u64,
    /// Utilisée par un modèle 3D du jeu (aperçu 3D et faces disponibles).
    pub has_model: bool,
    /// Noms des modèles qui l'utilisent (au plus 3).
    pub models: Vec<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IndexStats {
    pub textures: usize,
    pub materials: usize,
    pub meshes: usize,
    pub links: usize,
}

const IMAGE_EXT: [&str; 8] = ["png", "tga", "jpg", "jpeg", "psd", "exr", "tif", "bmp"];

fn meta_guid(meta: &Path) -> Option<String> {
    let text = fs::read_to_string(meta).ok()?;
    text.lines().find_map(|l| l.strip_prefix("guid: ").map(|g| g.trim().to_string()))
}

/// Extrait `guid: xxx` d'une référence `{fileID: N, guid: xxx, type: T}`.
fn ref_guid(line: &str) -> Option<(i64, String)> {
    let fid = line.split("fileID: ").nth(1)?.split(|c| c == ',' || c == '}').next()?.trim().parse().ok()?;
    let guid = line.split("guid: ").nth(1)?.split(|c| c == ',' || c == '}').next()?.trim().to_string();
    Some((fid, guid))
}

fn local_ref(line: &str) -> Option<i64> {
    line.split("fileID: ").nth(1)?.split(|c| c == ',' || c == '}').next()?.trim().parse().ok()
}

fn walk(dir: &Path, out: &mut Vec<PathBuf>, depth: usize) {
    if depth > 12 {
        return;
    }
    let Ok(entries) = fs::read_dir(dir) else { return };
    for e in entries.flatten() {
        let p = e.path();
        if p.is_dir() {
            walk(&p, out, depth + 1);
        } else {
            out.push(p);
        }
    }
}

/// Composants utiles d'un fichier YAML (prefab ou scène).
#[derive(Default)]
struct YamlFile {
    /// fileID composant → GameObject
    filters: HashMap<i64, (i64, Option<String>)>,
    renderers: HashMap<i64, (i64, Vec<String>, Option<String>)>,
    /// PrefabInstance : (guid source, modifications (cible fileID, propriété, guid référencé))
    instances: Vec<(String, Vec<(i64, String, Option<String>)>)>,
    /// Liens trouvés dans des données de script (MonoBehaviour) : (mesh, matériau)
    data_links: Vec<(String, String)>,
}

fn parse_yaml(text: &str) -> YamlFile {
    let mut f = YamlFile::default();
    let mut cls = 0u32;
    let mut id = 0i64;
    let mut go = 0i64;
    let mut mesh: Option<String> = None;
    let mut mats: Vec<String> = Vec::new();
    let mut in_mats = false;
    let mut source = String::new();
    let mut mods: Vec<(i64, String, Option<String>)> = Vec::new();
    let mut cur_target = 0i64;
    let mut cur_prop = String::new();
    let mut last_mesh: Option<(String, usize)> = None;

    let flush = |f: &mut YamlFile, cls: u32, id: i64, go: i64, mesh: &mut Option<String>, mats: &mut Vec<String>, source: &mut String, mods: &mut Vec<(i64, String, Option<String>)>| {
        match cls {
            33 => {
                f.filters.insert(id, (go, mesh.take()));
            }
            23 => {
                f.renderers.insert(id, (go, std::mem::take(mats), None));
            }
            137 => {
                f.renderers.insert(id, (go, std::mem::take(mats), mesh.take()));
            }
            1001 if !source.is_empty() => {
                f.instances.push((std::mem::take(source), std::mem::take(mods)));
            }
            _ => {}
        }
        *mesh = None;
        mats.clear();
        source.clear();
        mods.clear();
    };

    for (n, line) in text.lines().enumerate() {
        if let Some(rest) = line.strip_prefix("--- !u!") {
            flush(&mut f, cls, id, go, &mut mesh, &mut mats, &mut source, &mut mods);
            let mut parts = rest.split_whitespace();
            cls = parts.next().and_then(|c| c.parse().ok()).unwrap_or(0);
            id = parts.next().and_then(|s| s.trim_start_matches('&').parse().ok()).unwrap_or(0);
            go = 0;
            in_mats = false;
            last_mesh = None;
            continue;
        }
        let t = line.trim_start();
        match cls {
            33 | 23 | 137 => {
                if t.starts_with("m_GameObject:") {
                    go = local_ref(t).unwrap_or(0);
                } else if t.starts_with("m_Mesh:") {
                    mesh = ref_guid(t).filter(|(fid, _)| *fid == 4300000).map(|(_, g)| g);
                } else if t.starts_with("m_Materials:") {
                    in_mats = true;
                } else if in_mats && t.starts_with("- {fileID") {
                    mats.push(ref_guid(t).map(|(_, g)| g).unwrap_or_default());
                } else if in_mats && !t.starts_with('-') {
                    in_mats = false;
                }
            }
            1001 => {
                if t.starts_with("m_SourcePrefab:") {
                    if let Some((_, g)) = ref_guid(t) {
                        source = g;
                    }
                } else if t.starts_with("- target:") {
                    cur_target = local_ref(t).unwrap_or(0);
                } else if let Some(p) = t.strip_prefix("propertyPath: ") {
                    cur_prop = p.trim().to_string();
                } else if t.starts_with("objectReference:") {
                    if cur_prop == "m_Mesh" || cur_prop.starts_with("m_Materials.Array.data[") {
                        mods.push((cur_target, cur_prop.clone(), ref_guid(t).map(|(_, g)| g)));
                    }
                }
            }
            114 => {
                // Données de script : on associe chaque matériau au dernier mesh cité juste avant.
                if let Some((fid, g)) = ref_guid(t) {
                    if fid == 4300000 {
                        last_mesh = Some((g, n));
                    } else if fid == 2100000 {
                        if let Some((m, at)) = &last_mesh {
                            if n - at < 40 {
                                f.data_links.push((m.clone(), g));
                            }
                        }
                    }
                }
            }
            _ => {}
        }
    }
    flush(&mut f, cls, id, go, &mut mesh, &mut mats, &mut source, &mut mods);
    f
}

pub fn build(root: &Path) -> Result<Index, String> {
    if !root.is_dir() {
        return Err(format!("Dossier introuvable : {}", root.display()));
    }
    let mut files = Vec::new();
    walk(root, &mut files, 0);
    let mut idx = Index { root: root.to_path_buf(), ..Default::default() };

    let mut yaml_files: Vec<PathBuf> = Vec::new();
    let mut prefab_guid: HashMap<PathBuf, String> = HashMap::new();
    for p in &files {
        let name = p.file_name().and_then(|n| n.to_str()).unwrap_or("");
        let lower = name.to_lowercase();
        if let Some(asset) = lower.strip_suffix(".meta") {
            let ext = asset.rsplit('.').next().unwrap_or("");
            let base = &name[..name.len() - 5];
            let stem = base.rsplit_once('.').map(|(s, _)| s).unwrap_or(base);
            if IMAGE_EXT.contains(&ext) {
                if let Some(g) = meta_guid(p) {
                    idx.textures.entry(stem.to_lowercase()).or_default().push(g.clone());
                    let img = p.with_file_name(base);
                    let size = fs::metadata(&img).map(|m| m.len()).unwrap_or(0);
                    idx.texture_files.push((stem.to_string(), img.to_string_lossy().into_owned(), size, g));
                }
            } else if ext == "mat" {
                let mat = p.with_file_name(base);
                if let (Some(g), Ok(text)) = (meta_guid(p), fs::read_to_string(&mat)) {
                    let texs = text
                        .lines()
                        .filter(|l| l.contains("m_Texture: {fileID: 2800000"))
                        .filter_map(|l| ref_guid(l).map(|(_, g)| g))
                        .collect();
                    idx.materials.insert(g, (stem.to_string(), texs));
                }
            } else if ext == "asset" {
                let asset_path = p.with_file_name(base);
                // Un mesh exporté commence par « --- !u!43 ».
                if let Ok(head) = fs::read(&asset_path).map(|b| b.into_iter().take(200).collect::<Vec<u8>>()) {
                    if String::from_utf8_lossy(&head).contains("!u!43 ") {
                        if let Some(g) = meta_guid(p) {
                            idx.meshes.insert(g, (stem.to_string(), asset_path.to_string_lossy().into_owned()));
                        }
                    } else if String::from_utf8_lossy(&head).contains("!u!114 ") {
                        yaml_files.push(asset_path);
                    }
                }
            } else if ext == "prefab" {
                if let Some(g) = meta_guid(p) {
                    prefab_guid.insert(p.with_file_name(base), g);
                }
            }
        } else if lower.ends_with(".prefab") || lower.ends_with(".unity") {
            yaml_files.push(p.clone());
        }
    }

    // Lecture des prefabs et scènes.
    let mut parsed: Vec<(PathBuf, YamlFile)> = Vec::new();
    for p in yaml_files {
        if let Ok(text) = fs::read_to_string(&p) {
            parsed.push((p, parse_yaml(&text)));
        }
    }
    let by_guid: HashMap<String, usize> = parsed
        .iter()
        .enumerate()
        .filter_map(|(i, (p, _))| prefab_guid.get(p).map(|g| (g.clone(), i)))
        .collect();

    let add = |links: &mut HashMap<(String, String, usize), u32>, mesh: &str, mat: &str, slot: usize| {
        if !mesh.is_empty() && !mat.is_empty() {
            *links.entry((mesh.to_string(), mat.to_string(), slot)).or_insert(0) += 1;
        }
    };

    for (_, f) in &parsed {
        // Composants directs : MeshFilter + MeshRenderer du même GameObject.
        let mesh_of_go: HashMap<i64, &String> = f.filters.values().filter_map(|(go, m)| m.as_ref().map(|m| (*go, m))).collect();
        for (go, mats, own_mesh) in f.renderers.values() {
            let mesh = own_mesh.as_ref().or_else(|| mesh_of_go.get(go).copied());
            if let Some(mesh) = mesh {
                for (slot, mat) in mats.iter().enumerate() {
                    add(&mut idx.links, mesh, mat, slot);
                }
            }
        }
        for (mesh, mat) in &f.data_links {
            add(&mut idx.links, mesh, mat, 0);
        }
        // Instances de prefab : on applique les remplacements sur les composants du prefab source.
        for (source, mods) in &f.instances {
            let Some(&si) = by_guid.get(source) else { continue };
            let src = &parsed[si].1;
            for (rid, (go, mats, own_mesh)) in &src.renderers {
                let mut mats = mats.clone();
                let mut mesh = own_mesh.clone();
                let filter = src.filters.iter().find(|(_, (g, _))| g == go);
                if mesh.is_none() {
                    mesh = filter.and_then(|(_, (_, m))| m.clone());
                }
                for (target, prop, value) in mods {
                    if target == rid {
                        if let Some(n) = prop.strip_prefix("m_Materials.Array.data[").and_then(|s| s.strip_suffix(']')).and_then(|s| s.parse::<usize>().ok()) {
                            if let Some(v) = value {
                                if n >= mats.len() {
                                    mats.resize(n + 1, String::new());
                                }
                                mats[n] = v.clone();
                            }
                        } else if prop == "m_Mesh" {
                            mesh = value.clone();
                        }
                    } else if prop == "m_Mesh" && filter.map(|(fid, _)| fid == target).unwrap_or(false) {
                        mesh = value.clone();
                    }
                }
                if let Some(mesh) = mesh {
                    for (slot, mat) in mats.iter().enumerate() {
                        add(&mut idx.links, &mesh, mat, slot);
                    }
                }
            }
        }
    }
    Ok(idx)
}

impl Index {
    pub fn stats(&self) -> IndexStats {
        IndexStats { textures: self.textures.len(), materials: self.materials.len(), meshes: self.meshes.len(), links: self.links.len() }
    }

    pub fn find(&self, texture: &str) -> Vec<ModelMatch> {
        let key = texture.to_lowercase();
        let Some(tex_guids) = self.textures.get(&key) else { return Vec::new() };
        let tex: HashSet<&String> = tex_guids.iter().collect();
        let mats: HashSet<&String> = self.materials.iter().filter(|(_, (_, t))| t.iter().any(|g| tex.contains(g))).map(|(g, _)| g).collect();
        let mut out: Vec<ModelMatch> = self
            .links
            .iter()
            .filter(|((_, mat, _), _)| mats.contains(mat))
            .filter_map(|((mesh, mat, slot), uses)| {
                let (mesh_name, mesh_path) = self.meshes.get(mesh)?;
                Some(ModelMatch {
                    mesh_name: mesh_name.clone(),
                    mesh_path: mesh_path.clone(),
                    slot: *slot,
                    material: self.materials.get(mat).map(|m| m.0.clone()).unwrap_or_default(),
                    uses: *uses,
                })
            })
            .collect();
        // Regroupe les doublons (même mesh et même emplacement via plusieurs matériaux).
        let mut seen: HashMap<(String, usize), usize> = HashMap::new();
        let mut merged: Vec<ModelMatch> = Vec::new();
        out.sort_by(|a, b| b.uses.cmp(&a.uses).then(a.mesh_name.cmp(&b.mesh_name)));
        for m in out {
            let k = (m.mesh_path.clone(), m.slot);
            if let Some(&i) = seen.get(&k) {
                merged[i].uses += m.uses;
            } else {
                seen.insert(k, merged.len());
                merged.push(m);
            }
        }
        merged.sort_by(|a, b| b.uses.cmp(&a.uses).then(a.mesh_name.cmp(&b.mesh_name)));
        merged
    }

    /// Toutes les textures d'origine du jeu, avec les modèles qui les utilisent.
    pub fn list_textures(&self) -> Vec<GameTexture> {
        // guid de texture → noms de meshes
        let mut mat_meshes: HashMap<&String, Vec<&String>> = HashMap::new();
        for (mesh, mat, _) in self.links.keys() {
            if let Some((name, _)) = self.meshes.get(mesh) {
                mat_meshes.entry(mat).or_default().push(name);
            }
        }
        let mut tex_models: HashMap<&String, Vec<String>> = HashMap::new();
        for (mg, (_, texs)) in &self.materials {
            if let Some(names) = mat_meshes.get(mg) {
                for t in texs {
                    let e = tex_models.entry(t).or_default();
                    for n in names {
                        if !e.contains(n) {
                            e.push((*n).clone());
                        }
                    }
                }
            }
        }
        let mut out: Vec<GameTexture> = self
            .texture_files
            .iter()
            .map(|(name, path, size, guid)| {
                let models = tex_models.get(guid).cloned().unwrap_or_default();
                GameTexture { name: name.clone(), path: path.clone(), size: *size, has_model: !models.is_empty(), models: models.into_iter().take(3).collect() }
            })
            .collect();
        out.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
        out
    }

    /// guid de texture → (nom, chemin du fichier image).
    pub fn texture_files_by_guid(&self) -> HashMap<&str, (&str, &str)> {
        self.texture_files.iter().map(|(n, p, _, g)| (g.as_str(), (n.as_str(), p.as_str()))).collect()
    }

    /// Chemin d'une texture d'après son nom (sans extension, casse ignorée).
    pub fn texture_path(&self, name: &str) -> Option<&str> {
        let lower = name.to_lowercase();
        self.texture_files.iter().find(|(n, ..)| n.to_lowercase() == lower).map(|(_, p, ..)| p.as_str())
    }

    /// (nom, chemin) de toutes les textures d'origine.
    pub fn texture_names(&self) -> impl Iterator<Item = (&str, &str)> {
        self.texture_files.iter().map(|(n, p, ..)| (n.as_str(), p.as_str()))
    }

    pub fn root(&self) -> &Path {
        &self.root
    }
}
