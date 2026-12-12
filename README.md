# TCG Texture Studio Ultimate (TTSU)

Éditeur de textures pour **TCG Card Shop Simulator**, pensé pour le mod
[TextureReplacer](https://www.nexusmods.com/tcgcardshopsimulator/mods/69).

## Ce que fait la version actuelle (étape 1)

- Trouve le dossier `BepInEx\plugins\TextureReplacer` du jeu (détection Steam ou choix manuel).
- Liste toutes les textures PNG de `objects_textures` avec aperçus, recherche et filtre par dossier.
- Éditeur 2D : calques (opacité, modes de fusion, fusion, duplication), pinceau doux ou dur,
  gomme, pot de peinture, pipette, rectangle, texte, déplacement, miroir, redimensionnement,
  réglages de couleur (luminosité, contraste, saturation, teinte), historique annuler/rétablir.
- Import d'images par bouton, glisser-déposer ou Ctrl+V.
- Enregistrement direct dans le mod, avec copie de l'ancienne version dans
  `%APPDATA%\com.ttsu.studio\backups`. Appuie ensuite sur **F5** dans le jeu.

### Raccourcis

| Touche | Action |
| --- | --- |
| B / E / G / I / U / T / V | Pinceau, gomme, remplissage, pipette, rectangle, texte, déplacer |
| [ et ] | Taille du pinceau |
| Alt + clic | Pipette depuis n'importe quel outil |
| Espace + glisser, molette | Déplacer et zoomer la vue |
| Ctrl+Z / Ctrl+Y | Annuler / rétablir |
| Ctrl+S / Ctrl+Maj+S | Enregistrer dans le mod / enregistrer sous |
| Ctrl+N / Ctrl+O / Ctrl+0 | Nouvelle texture / importer / ajuster la vue |

## Installer

Chaque push sur `main` compile l'installateur Windows dans GitHub Actions
(onglet **Actions**, artefact `TCG-Texture-Studio-Windows`). Un tag `v*` crée une release.

## Développer

Prérequis : Node 22+, Rust stable, et WebView2 (déjà présent sur Windows 10/11).

```bash
npm install
npm run tauri dev     # lance l'appli en mode développement
npm run tauri build   # produit l'installateur
```

Technos : [Tauri 2](https://tauri.app) (Rust) pour l'accès aux fichiers, React + TypeScript pour l'interface.

## Feuille de route

1. **Fondations et éditeur 2D** (cette version)
2. Aperçu 3D et peinture directe sur les modèles du jeu
3. Projets, packs de mods partageables et synchronisation avec le jeu
4. IA, plugins et scripting, puis marketplace et collaboration
