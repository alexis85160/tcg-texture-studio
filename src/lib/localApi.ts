/**
 * Phase 15 : API REST locale (127.0.0.1). Le serveur tourne côté Rust et
 * transmet chaque requête ici ; la réponse repart par `api_reply`.
 * Documentation : docs/API.md.
 */
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

export const DEFAULT_API_PORT = 27271;

export interface ApiRequest {
  method: string;
  path: string;
  query: URLSearchParams;
  contentType: string;
  body: Uint8Array;
}

export interface ApiResponse {
  status?: number;
  contentType?: string;
  body: Uint8Array | string | object;
}

function fromB64(s: string) {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function toB64(b: Uint8Array) {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

export function newToken() {
  const b = new Uint8Array(24);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

export const startApi = (port: number, token: string) => invoke<number>("api_start", { port, token });
export const stopApi = () => invoke("api_stop");

/** Écoute les requêtes et y répond avec `handler`. */
export function listenApi(handler: (r: ApiRequest) => Promise<ApiResponse>) {
  return listen<{ id: number; method: string; path: string; query: string; contentType: string; body: string }>("api-request", async (ev) => {
    const r = ev.payload;
    let res: ApiResponse;
    try {
      res = await handler({ method: r.method.toUpperCase(), path: r.path.replace(/\/+$/, "") || "/", query: new URLSearchParams(r.query), contentType: r.contentType, body: fromB64(r.body) });
    } catch (e) {
      res = { status: 500, body: { ok: false, error: e instanceof Error ? e.message : String(e) } };
    }
    let bytes: Uint8Array;
    let type = res.contentType;
    if (res.body instanceof Uint8Array) bytes = res.body;
    else if (typeof res.body === "string") {
      bytes = new TextEncoder().encode(res.body);
      type ??= "text/plain; charset=utf-8";
    } else {
      bytes = new TextEncoder().encode(JSON.stringify(res.body, null, 2));
      type ??= "application/json; charset=utf-8";
    }
    await invoke("api_reply", { reply: { id: r.id, status: res.status ?? 200, contentType: type ?? "application/octet-stream", body: toB64(bytes) } });
  });
}

export const API_ROUTES = [
  ["GET", "/api", "Liste des routes"],
  ["GET", "/api/status", "Version, mod trouvé, document ouvert"],
  ["GET", "/api/textures", "Textures du mod"],
  ["GET", "/api/document.png", "Image du document ouvert (PNG)"],
  ["POST", "/api/open?name=CardBG_Fire", "Ouvre une texture du mod"],
  ["PUT", "/api/textures/CardBG_Fire", "Écrit une image (PNG, JPG…) dans le mod sous ce nom"],
  ["POST", "/api/save", "Enregistre le document ouvert dans le mod"],
  ["POST", "/api/macro?name=Ma macro", "Rejoue une macro sur le document ouvert"],
  ["POST", "/api/reload-game", "Recharge les textures dans le jeu"],
] as const;
