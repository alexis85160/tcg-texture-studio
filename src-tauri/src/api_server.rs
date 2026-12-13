//! Phase 15 : API REST locale. Un petit serveur HTTP sur 127.0.0.1 (jamais
//! accessible depuis le réseau), protégé par un jeton. Chaque requête est
//! transmise à l'interface, qui répond (ouvrir une texture, lancer une
//! macro, écrire dans le mod…).

use base64::Engine;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::io::Read;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter, State};

#[derive(Default)]
pub struct ApiState {
    server: Mutex<Option<Arc<tiny_http::Server>>>,
    pending: Arc<Mutex<HashMap<u64, mpsc::Sender<ApiReply>>>>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiReply {
    id: u64,
    status: u16,
    content_type: String,
    /// Corps de la réponse en base64.
    body: String,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct ApiRequest {
    id: u64,
    method: String,
    path: String,
    query: String,
    content_type: String,
    body: String,
}

static NEXT: AtomicU64 = AtomicU64::new(1);
const MAX_BODY: u64 = 128 * 1024 * 1024;

fn respond(req: tiny_http::Request, status: u16, content_type: &str, body: Vec<u8>) {
    let mut r = tiny_http::Response::from_data(body).with_status_code(status);
    if let Ok(h) = tiny_http::Header::from_bytes(&b"Content-Type"[..], content_type.as_bytes()) {
        r.add_header(h);
    }
    let _ = req.respond(r);
}

fn json_error(req: tiny_http::Request, status: u16, msg: &str) {
    let body = serde_json::json!({ "ok": false, "error": msg }).to_string().into_bytes();
    respond(req, status, "application/json; charset=utf-8", body);
}

fn handle(app: AppHandle, pending: Arc<Mutex<HashMap<u64, mpsc::Sender<ApiReply>>>>, token: String, mut req: tiny_http::Request) {
    let url = req.url().to_string();
    let (path, query) = match url.split_once('?') {
        Some((p, q)) => (p.to_string(), q.to_string()),
        None => (url.clone(), String::new()),
    };
    // Jeton : en-tête « Authorization: Bearer … », « X-TTSU-Token » ou « ?token=… ».
    let mut given = String::new();
    let mut content_type = String::new();
    for h in req.headers() {
        let name = h.field.as_str().as_str().to_ascii_lowercase();
        let value = h.value.as_str().to_string();
        if name == "authorization" {
            given = value.trim_start_matches("Bearer ").trim().to_string();
        } else if name == "x-ttsu-token" {
            given = value.trim().to_string();
        } else if name == "content-type" {
            content_type = value;
        }
    }
    if given.is_empty() {
        for part in query.split('&') {
            if let Some(v) = part.strip_prefix("token=") {
                given = v.to_string();
            }
        }
    }
    if given != token {
        return json_error(req, 401, "Jeton manquant ou incorrect (Paramètres › Avancé › API locale).");
    }
    let mut body = Vec::new();
    if req.body_length().unwrap_or(0) as u64 > MAX_BODY {
        return json_error(req, 413, "Corps trop gros.");
    }
    if req.as_reader().take(MAX_BODY).read_to_end(&mut body).is_err() {
        return json_error(req, 400, "Lecture du corps impossible.");
    }
    let id = NEXT.fetch_add(1, Ordering::SeqCst);
    let (tx, rx) = mpsc::channel();
    pending.lock().unwrap().insert(id, tx);
    let payload = ApiRequest {
        id,
        method: req.method().as_str().to_string(),
        path,
        query,
        content_type,
        body: base64::engine::general_purpose::STANDARD.encode(&body),
    };
    if app.emit("api-request", payload).is_err() {
        pending.lock().unwrap().remove(&id);
        return json_error(req, 503, "Interface indisponible.");
    }
    match rx.recv_timeout(Duration::from_secs(120)) {
        Ok(reply) => {
            let data = base64::engine::general_purpose::STANDARD.decode(reply.body).unwrap_or_default();
            respond(req, reply.status, &reply.content_type, data);
        }
        Err(_) => {
            pending.lock().unwrap().remove(&id);
            json_error(req, 504, "L'interface n'a pas répondu à temps.");
        }
    }
}

#[tauri::command]
pub fn api_start(app: AppHandle, state: State<'_, ApiState>, port: u16, token: String) -> Result<u16, String> {
    api_stop(state.clone());
    if token.len() < 16 {
        return Err("Jeton trop court.".into());
    }
    let server = tiny_http::Server::http(("127.0.0.1", port)).map_err(|e| format!("Port {port} indisponible : {e}"))?;
    let server = Arc::new(server);
    *state.server.lock().unwrap() = Some(server.clone());
    let pending = state.pending.clone();
    std::thread::spawn(move || {
        for req in server.incoming_requests() {
            let (app, pending, token) = (app.clone(), pending.clone(), token.clone());
            std::thread::spawn(move || handle(app, pending, token, req));
        }
    });
    Ok(port)
}

#[tauri::command]
pub fn api_stop(state: State<'_, ApiState>) {
    if let Some(s) = state.server.lock().unwrap().take() {
        s.unblock();
    }
}

#[tauri::command]
pub fn api_reply(state: State<'_, ApiState>, reply: ApiReply) {
    if let Some(tx) = state.pending.lock().unwrap().remove(&reply.id) {
        let _ = tx.send(reply);
    }
}
