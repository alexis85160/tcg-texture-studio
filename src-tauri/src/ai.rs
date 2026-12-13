//! Phase 6 : IA en ligne (Stability AI) avec la clé API de l'utilisateur.
//!
//! La clé est rangée dans le dossier de données de l'appli (`ai.json`) et ne
//! passe jamais par l'interface : seules les requêtes vers les adresses connues
//! de Stability AI sont acceptées.

use base64::Engine;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

const HOST: &str = "https://api.stability.ai";

/// Adresses autorisées (pas d'appel arbitraire depuis l'interface).
const ALLOWED: &[&str] = &[
    "/v2beta/stable-image/generate/ultra",
    "/v2beta/stable-image/generate/core",
    "/v2beta/stable-image/generate/sd3",
    "/v2beta/stable-image/edit/erase",
    "/v2beta/stable-image/edit/inpaint",
    "/v2beta/stable-image/edit/outpaint",
    "/v2beta/stable-image/edit/search-and-replace",
    "/v2beta/stable-image/edit/search-and-recolor",
    "/v2beta/stable-image/edit/remove-background",
    "/v2beta/stable-image/upscale/fast",
    "/v2beta/stable-image/upscale/conservative",
    "/v2beta/stable-image/upscale/creative",
];

#[derive(Serialize, Deserialize, Default)]
struct Config {
    #[serde(default)]
    key: String,
}

fn config_path(dir: &Path) -> PathBuf {
    dir.join("ai.json")
}

pub fn load_key(dir: &Path) -> Option<String> {
    let text = fs::read_to_string(config_path(dir)).ok()?;
    let c: Config = serde_json::from_str(&text).ok()?;
    let k = c.key.trim().to_string();
    (!k.is_empty()).then_some(k)
}

pub fn save_key(dir: &Path, key: &str) -> Result<(), String> {
    let key = key.trim();
    if key.is_empty() {
        let _ = fs::remove_file(config_path(dir));
        return Ok(());
    }
    if key.len() < 20 || key.chars().any(char::is_whitespace) {
        return Err("Cette clé ne ressemble pas à une clé Stability AI (elle commence en général par « sk- »).".into());
    }
    let text = serde_json::to_string(&Config { key: key.into() }).map_err(|e| e.to_string())?;
    fs::write(config_path(dir), text).map_err(|e| e.to_string())
}

/// Clé masquée pour l'affichage (« sk-…a1b2 »).
pub fn masked(key: &str) -> String {
    let tail: String = key.chars().rev().take(4).collect::<Vec<_>>().into_iter().rev().collect();
    let head: String = key.chars().take(3).collect();
    format!("{head}…{tail}")
}

#[derive(Deserialize)]
pub struct Call {
    pub endpoint: String,
    #[serde(default)]
    pub fields: HashMap<String, String>,
    /// Images en base64 (PNG), par nom de champ (`image`, `mask`…).
    #[serde(default)]
    pub files: HashMap<String, String>,
}

fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(240))
        .user_agent("TCG-Texture-Studio")
        .build()
        .map_err(|e| e.to_string())
}

/// Message clair à partir d'une réponse d'erreur du service.
fn error_text(status: u16, body: &[u8]) -> String {
    let detail = serde_json::from_slice::<serde_json::Value>(body)
        .ok()
        .and_then(|v| {
            let list = v.get("errors").and_then(|e| e.as_array()).map(|a| {
                a.iter().filter_map(|x| x.as_str()).collect::<Vec<_>>().join(" ")
            });
            list.filter(|s| !s.is_empty())
                .or_else(|| v.get("message").and_then(|m| m.as_str()).map(String::from))
                .or_else(|| v.get("name").and_then(|m| m.as_str()).map(String::from))
        })
        .unwrap_or_else(|| String::from_utf8_lossy(body).chars().take(300).collect());
    match status {
        401 => "Clé API refusée. Vérifie-la dans l'Atelier IA (onglet Clé API).".into(),
        402 => "Plus assez de crédits sur ton compte Stability AI.".into(),
        403 => format!("Demande refusée par la modération du service. {detail}"),
        413 => "Image trop lourde pour le service. Réduis sa taille.".into(),
        429 => "Trop de demandes d'un coup : réessaie dans quelques secondes.".into(),
        400 | 422 => format!("Le service a refusé la demande : {detail}"),
        s if s >= 500 => format!("Le service a un problème (erreur {s}). Réessaie plus tard."),
        s => format!("Erreur {s} : {detail}"),
    }
}

async fn send_error(e: reqwest::Error) -> String {
    if e.is_timeout() {
        "Le service met trop de temps à répondre. Réessaie.".into()
    } else if e.is_connect() {
        "Impossible de joindre Stability AI. Vérifie ta connexion internet.".into()
    } else {
        format!("Erreur réseau : {e}")
    }
}

/// Envoie la demande et renvoie l'image produite (octets PNG, JPEG ou WebP).
pub async fn call(key: &str, c: Call) -> Result<Vec<u8>, String> {
    if !ALLOWED.contains(&c.endpoint.as_str()) {
        return Err("Opération IA inconnue.".into());
    }
    let b64 = base64::engine::general_purpose::STANDARD;
    let mut form = reqwest::multipart::Form::new();
    for (k, v) in c.fields {
        form = form.text(k, v);
    }
    for (k, data) in c.files {
        let bytes = b64.decode(data.as_bytes()).map_err(|e| format!("Image invalide : {e}"))?;
        let part = reqwest::multipart::Part::bytes(bytes)
            .file_name(format!("{k}.png"))
            .mime_str("image/png")
            .map_err(|e| e.to_string())?;
        form = form.part(k, part);
    }
    let http = client()?;
    let res = match http
        .post(format!("{HOST}{}", c.endpoint))
        .bearer_auth(key)
        .header("accept", "image/*")
        .multipart(form)
        .send()
        .await
    {
        Ok(r) => r,
        Err(e) => return Err(send_error(e).await),
    };
    let status = res.status().as_u16();
    let is_json = res
        .headers()
        .get("content-type")
        .and_then(|v| v.to_str().ok())
        .is_some_and(|v| v.contains("json"));
    let body = res.bytes().await.map_err(|e| e.to_string())?.to_vec();
    if !(200..300).contains(&status) {
        return Err(error_text(status, &body));
    }
    if !is_json {
        return Ok(body);
    }
    // Opération longue (agrandissement créatif) : on attend le résultat.
    let id = serde_json::from_slice::<serde_json::Value>(&body)
        .ok()
        .and_then(|v| v.get("id").and_then(|i| i.as_str()).map(String::from))
        .ok_or("Réponse inattendue du service.")?;
    poll(&http, key, &id).await
}

async fn poll(http: &reqwest::Client, key: &str, id: &str) -> Result<Vec<u8>, String> {
    let start = Instant::now();
    let mut url = format!("{HOST}/v2beta/results/{id}");
    loop {
        tokio_sleep(Duration::from_secs(4)).await;
        let res = http
            .get(&url)
            .bearer_auth(key)
            .header("accept", "image/*")
            .send()
            .await
            .map_err(|e| e.to_string())?;
        let status = res.status().as_u16();
        let body = res.bytes().await.map_err(|e| e.to_string())?.to_vec();
        match status {
            200 => return Ok(body),
            202 => {}
            404 if url.contains("/results/") => {
                url = format!("{HOST}/v2beta/stable-image/upscale/creative/result/{id}");
            }
            s => return Err(error_text(s, &body)),
        }
        if start.elapsed() > Duration::from_secs(300) {
            return Err("Le résultat n'est pas arrivé après 5 minutes.".into());
        }
    }
}

async fn tokio_sleep(d: Duration) {
    // Pas de dépendance à tokio : on dort dans un fil à part.
    let _ = tauri::async_runtime::spawn_blocking(move || std::thread::sleep(d)).await;
}

/// Crédits restants sur le compte.
pub async fn balance(key: &str) -> Result<f64, String> {
    let res = match client()?
        .get(format!("{HOST}/v1/user/balance"))
        .bearer_auth(key)
        .header("accept", "application/json")
        .send()
        .await
    {
        Ok(r) => r,
        Err(e) => return Err(send_error(e).await),
    };
    let status = res.status().as_u16();
    let body = res.bytes().await.map_err(|e| e.to_string())?;
    if status != 200 {
        return Err(error_text(status, &body));
    }
    serde_json::from_slice::<serde_json::Value>(&body)
        .ok()
        .and_then(|v| v.get("credits").and_then(|c| c.as_f64()))
        .ok_or_else(|| "Réponse inattendue du service.".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn masks_key() {
        assert_eq!(masked("sk-abcdefghijklmnopqrstuvwxyz1234"), "sk-…1234");
    }

    #[test]
    fn readable_errors() {
        assert!(error_text(402, b"{}").contains("crédits"));
        assert!(error_text(400, br#"{"errors":["prompt: required"]}"#).contains("prompt: required"));
    }
}
