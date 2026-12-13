# API REST locale de TCG Texture Studio

L'API permet de piloter l'appli depuis un script (Python, PowerShell, curl, Node…) ou depuis un
autre logiciel : ouvrir une texture, écrire une image dans le mod, lancer une macro, recharger
le jeu.

## Activer l'API

Paramètres › Avancé › **API locale (REST)**. L'appli affiche le port (27271 par défaut) et un
**jeton** secret. L'API n'écoute que sur `127.0.0.1` : elle n'est jamais accessible depuis un
autre PC.

Chaque requête doit donner le jeton, au choix :

- en-tête `Authorization: Bearer <jeton>` ;
- en-tête `X-TTSU-Token: <jeton>` ;
- paramètre `?token=<jeton>` dans l'adresse.

L'appli doit être ouverte pour répondre.

## Routes

| Méthode | Adresse | Rôle |
| --- | --- | --- |
| GET | `/api` | Liste des routes |
| GET | `/api/status` | Version, mod trouvé, document ouvert |
| GET | `/api/textures` | Textures du mod (nom, chemin, taille, en pause ou non) |
| GET | `/api/document.png` | Image du document ouvert, en PNG |
| POST | `/api/open?name=CardBG_Fire` | Ouvre une texture du mod |
| PUT | `/api/textures/CardBG_Fire` | Écrit l'image envoyée (PNG, JPG, PSD, TGA, WebP…) dans le mod sous ce nom, en PNG |
| POST | `/api/save` | Enregistre le document ouvert dans le mod |
| POST | `/api/macro?name=Ma%20macro` | Rejoue une macro sur le document ouvert |
| POST | `/api/reload-game` | Recharge les textures dans le jeu |

Les réponses sont en JSON (`{"ok": true, …}`), sauf `/api/document.png`. En cas d'erreur, le code
HTTP l'indique (401 jeton, 404 introuvable, 409 conflit…) avec `{"ok": false, "error": "…"}`.

## Exemples

```bash
TOKEN=ton-jeton
curl -H "Authorization: Bearer $TOKEN" http://127.0.0.1:27271/api/status
curl -X PUT -H "Authorization: Bearer $TOKEN" -H "Content-Type: image/png" \
     --data-binary @CardBG_Fire.png http://127.0.0.1:27271/api/textures/CardBG_Fire
curl -X POST -H "Authorization: Bearer $TOKEN" http://127.0.0.1:27271/api/reload-game
```

```python
import requests
API = "http://127.0.0.1:27271/api"
H = {"Authorization": "Bearer ton-jeton"}

print(requests.get(f"{API}/status", headers=H).json())
with open("CardBG_Fire.png", "rb") as f:
    requests.put(f"{API}/textures/CardBG_Fire", data=f, headers={**H, "Content-Type": "image/png"})
requests.post(f"{API}/reload-game", headers=H)
```

```powershell
$H = @{ Authorization = "Bearer ton-jeton" }
Invoke-RestMethod -Headers $H http://127.0.0.1:27271/api/textures
Invoke-RestMethod -Method Put -Headers $H -ContentType image/png -InFile .\CardBG_Fire.png `
  http://127.0.0.1:27271/api/textures/CardBG_Fire
```
