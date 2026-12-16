# Feuille de route de TCG Texture Studio Ultimate

Mise à jour : 16 décembre 2026, version 1.0.2.

Légende : ✅ fait · 🔨 commencé · ⏳ pas commencé · ⚠️ demande un choix ou un service externe

## Résumé

| Phase | Sujet | État |
| --- | --- | --- |
| 1 | Fondation | ✅ terminée |
| 2 | Éditeur 2D | ✅ terminée |
| 3 | 3D | ✅ terminée |
| 4 | Bibliothèque et formats | ✅ terminée |
| 5 | Générateurs | ✅ terminée |
| 6 | IA | ✅ terminée (en ligne, Stability AI avec ta clé) |
| 7 | Effets en 1 clic | ✅ terminée |
| 8 | Live sync | ✅ terminée (rechargement en jeu par envoi de F5) |
| 9 | Gestionnaire de mods | ✅ terminée (sauf les .rar) |
| 10 | Marketplace | ⚠️ pas commencée, serveur nécessaire |
| 11 | Collaboration | ⚠️ pas commencée, serveur nécessaire |
| 12 | Plugins | ✅ terminée (JavaScript ; Lua, C# et Python écartés) |
| 13 | Scripting | ✅ terminée |
| 14 | Performances | ✅ (0.27) |
| 15 | Fonctionnalités « Ultimate » | ✅ terminée (sauf cloud : serveur nécessaire ; VR et FBX mis de côté) |
| 1.0 | Version finale : finitions, animations, aide | ✅ (1.0.0, correctifs en 1.0.1 et 1.0.2) |

## Phase 1 : fondation ✅

| Élément | État |
| --- | --- |
| Splash screen, fenêtre principale | ✅ |
| Système de dock, interface personnalisable | ✅ |
| Mode sombre, mode clair, thèmes | ✅ |
| Nouveau projet, ouvrir, sauvegarder (format `.ttsu`) | ✅ |
| Autosave et récupération | ✅ |
| Historique, backups | ✅ |
| Undo et redo illimités | ✅ |

## Phase 2 : éditeur 2D ✅

- Outils : pinceau, crayon, aérographe, gomme, remplissage, dégradé (linéaire, radial), texte, ligne, rectangle, ellipse, polygone, plume (courbes de Bézier), tampon, flou, netteté, densité − (dodge), densité + (burn), clone. ✅
- Calques : groupes (dossiers imbriqués), verrouillage total et de transparence, opacité, 24 modes de fusion type Photoshop, masques de fusion, masques d'écrêtage, effets (ombre portée, contour, lueur externe). ✅
- Sélections : rectangle, ellipse, lasso, lasso polygonal, baguette magique, ajout, soustraction, intersection, inversion, contour progressif, copier, couper, coller, calque par copier. ✅ La sélection par IA arrive en Phase 6.

## Phase 3 : 3D ✅

- Viewer (Three.js) : rotation, zoom, déplacement, environnement HDR intégré ou fichier `.hdr`, exposition, soleil réglable (direction, hauteur, couleur, ombres), lumière ambiante, grille, fil de fer, matériau (rugosité, métal, teinte, double face). ✅
- Vues 2D, 3D et 2D + 3D côte à côte (F2, F3, F4), texture mise à jour en direct. ✅
- Modèles intégrés : carte, booster, box, display, étagère, poster, table, mur. Import OBJ, GLB, GLTF, FBX, et liste des meshes OBJ du dossier `objects_meshes` du mod. ✅
- Paint 3D : tous les outils de peinture (pinceau, crayon, aérographe, gomme, clone, tampon, flou, netteté, densité, remplissage, pipette) fonctionnent directement sur le modèle. ✅
- Faces séparées : patron déplié pour les modèles intégrés, noms des faces sur l'image 2D, calque gabarit. ✅
- UV : maillage UV et coutures affichés sur l'image 2D (Ctrl+U), coutures visibles sur le modèle, décalage, échelle et rotation des UV avec application dans le modèle, export OBJ. Repères 2D : centre, tiers, marges. ✅
- Cartes du jeu : carte assemblée comme dans le jeu (fond, cadre, bordure, monstre, textes, dos), foil, peinture 3D sur la carte. ✅ (0.10)
- Modèles du jeu : lus directement depuis l'export AssetRipper (meshes Unity), avec détection automatique des faces. ✅ (0.4 à 0.7). Il faut juste faire l'export AssetRipper une fois.

## Phase 4 : bibliothèque ✅

- Formats : png, jpg, jpeg, bmp, webp, gif, svg (natifs), tga, dds, tif, ico, psd avec calques (décodés en Rust). Export png, jpg, webp, tga, bmp, tif. ✅
- Assets : logos, stickers, effets, holographiques, textures, icônes, cadres (≈ 60 intégrés, dessinés à la résolution du document) + bibliothèque perso par catégorie. ✅
- Gestionnaire de textures : onglets Mod / Jeu, miniatures en cache, favoris, tri, vue liste, menu clic droit. ✅

## Phase 5 : générateurs ✅ (0.14)

- Templates : carte, booster, pack scellé, box, display, poster, bannière, étagère, mur, sol. ✅
- Chaque template suit le patron de son modèle 3D : face avant (titre, illustration), dos, côtés (nom à la verticale), dessus. ✅
- Styles (Classique, Néon, Holo, Feu, Glace, Nature, Luxe, Rétro), 3 couleurs, 12 motifs, finitions mate, brillante, foil, holographique. ✅
- Résultat en calques séparés (Fond, Motif, Cadres, Illustration, Titre, Sous-titre, Reflet) à retoucher. ✅
- Génération directe sur le patron d'un modèle du jeu affiché en 3D, l'original gardé en calque de référence. ✅
- 0.15 : 16 templates (dos de carte, tapis, deck box, enseigne, étiquette de prix, logo en plus), 12 styles, 16 motifs réglables, 6 fonds, 5 finitions, 10 polices, 7 effets de titre, 7 formes d'illustration, badges, cadres, décorations, rôle de chaque face, aperçu 3D, variantes, Surprends-moi, presets. ✅

## Phase 6 : IA ✅ (0.17)

Choix fait : tout en ligne avec la clé API de l'utilisateur, via Stability AI (payant à l'usage, coût affiché avant chaque opération).

| Élément | État |
| --- | --- |
| Génération d'images par prompt (Core, Ultra, SD 3.5, styles, formats, 1 à 4 images) | ✅ |
| Création automatique de cartes, boosters, box, displays, logos, affiches | ✅ générateurs de la phase 5 + illustration par IA |
| Suppression du fond | ✅ |
| Upscaling (rapide ×4, fidèle, créatif, netteté à taille égale) | ✅ |
| Nettoyage, suppression de texte (effacer la sélection) | ✅ |
| Recoloration d'un objet décrit par texte | ✅ |
| Inpainting (remplir la sélection), outpainting (étendre), remplacement d'objet, variantes | ✅ |
| Sélection par IA (sélectionner le sujet) | ✅ |

## Phase 7 : effets en 1 clic ✅ (0.18)

Tout est calculé sur le PC, sans service en ligne. Galerie avec aperçu, réglages, résultat sur un calque, limité à la sélection ou à la face choisie.

| Élément | État |
| --- | --- |
| Foil, holographique, paillettes | ✅ |
| Chrome, métal brossé, or, argent, bronze, or rose | ✅ |
| Plastique, carton, papier, tissu | ✅ |
| Usé, rayures, poussière, brûlé, taches | ✅ |
| Magique, anime, manga, pixel, néon, rétro | ✅ |

## Phase 8 : live sync ✅

| Élément | État |
| --- | --- |
| Détection de Steam et du jeu | ✅ |
| Détection de TextureReplacer | ✅ |
| Ctrl+S écrit directement dans le mod, avec sauvegarde de l'ancienne version | ✅ |
| Export et copie | ✅ |
| Avertissement si le nom ou la taille ne correspondent pas au jeu | ✅ (0.11) |
| Rechargement en jeu depuis l'appli (Ctrl+Maj+R, bouton, ou automatique après Ctrl+S) | ✅ (0.19) |

Rechargement : TextureReplacer n'offre pas de commande externe, donc l'appli passe le jeu au premier plan, lui envoie la touche de rechargement (F5, réglable) puis revient. Un petit plugin BepInEx compagnon reste possible plus tard pour éviter le changement de fenêtre.

## Phase 9 : gestionnaire de mods ✅

| Élément | État |
| --- | --- |
| Installation de packs .zip (aperçu, nouvelles / remplacées, sauvegarde) | ✅ (0.12) |
| Export de son mod en pack .zip | ✅ (0.12) |
| Détection des doublons | ✅ (0.11) |
| Vérification du mod et corrections automatiques | ✅ (0.11, 0.12) |
| Glisser-déposer d'un pack dans la fenêtre | ✅ (0.19) |
| Format 7z | ✅ (0.22) |
| Format rar | ⏳ pas de lecteur rar libre et fiable : l'appli demande de le convertir |
| Activation ON / OFF d'une texture (clic droit ou en lot, fichier `.png.off`) | ✅ (0.19) |
| Liste des packs installés et activation ON / OFF d'un pack entier | ✅ (0.20) |
| Priorité entre packs, textures en commun signalées, « Mettre en priorité » | ✅ (0.22) |

## Phase 10 : marketplace ⚠️ pas commencée

| Élément | État |
| --- | --- |
| Publication (texture, box, display, carte, logo, projet, pack) | ⏳ |
| Notation, commentaires | ⏳ |
| Téléchargement depuis l'app | ⏳ |

⚠️ Demande un serveur en ligne (base de données, stockage des fichiers, comptes) et donc un hébergement. Le droit de redistribuer des assets dérivés du jeu est aussi à vérifier. En attendant, les packs .zip (phase 9) se partagent à la main.

## Phase 11 : collaboration ⚠️ pas commencée

| Élément | État |
| --- | --- |
| Travail à plusieurs en direct, commentaires | ⏳ serveur nécessaire |
| Versionning, historique, rollback | 🔨 en local seulement : historique d'annulation, sauvegardes de chaque fichier écrasé avec restauration ✅ |

## Phase 12 : plugins ✅

| Élément | État |
| --- | --- |
| Dossier `Plugins/MonPlugin/plugin.json` | ✅ (0.25) |
| SDK et API (filtres avec réglages et aperçu, commandes, calques, sélection, messages, journal) | ✅ (0.25) |
| Plugins JavaScript (isolés dans un Web Worker, sans fichiers ni réseau) | ✅ (0.25) |
| Gestionnaire (activer, erreurs avec ligne, journal, créer un plugin, recharger) | ✅ (0.25) |
| Types pour l'autocomplétion (`ttsu.d.ts`) et guide `docs/PLUGINS.md` | ✅ (0.25) |
| Plugins Lua (interpréteur intégré) | ⏳ écarté pour l'instant : JavaScript fait déjà tout, sans rien installer |
| C# et Python (processus séparé, demandent .NET ou Python chez l'utilisateur) | ⏳ écarté pour l'instant, même raison |

## Phase 13 : scripting ✅

| Élément | État |
| --- | --- |
| Traitement par lot des couleurs (teinte, saturation, luminosité, contraste, teinte de couleur) | ✅ (0.13) |
| Corrections en lot (taille du jeu, PNG, majuscules) | ✅ (0.12) |
| Renommage d'une texture vers le bon nom du jeu | ✅ (0.11) |
| Export en lot vers d'autres formats et tailles | ✅ (0.19) |
| Renommage en lot avec règles (préfixe, suffixe, chercher/remplacer, casse, conflits signalés) | ✅ (0.19) |
| Macros (enregistrer une suite d'actions et la rejouer, aussi en lot) | ✅ (0.26) |
| Remplacement automatique (dossier de dépôt surveillé, conversion, taille du jeu, macro) | ✅ (0.26) |

## Phase 14 : performances ✅

L'appli dessine déjà avec le GPU : WebView2 utilise DirectX sous Windows pour le Canvas, WebGL et WebGPU. Il n'y a donc pas besoin de moteurs OpenGL ou Vulkan séparés.

| Élément | État |
| --- | --- |
| Cache des miniatures sur le disque | ✅ (0.8) |
| Chargement progressif (miniatures à l'affichage, pages de textures du jeu) | ✅ (0.8) |
| Décodage des formats lourds (PSD, DDS, TGA…) en Rust | ✅ (0.9) |
| Index des assets du jeu en Rust, en tâche de fond | ✅ |
| Web Workers (multithreading des effets et filtres) | ✅ (0.27) |
| WebGPU pour les filtres lourds (flou, netteté, bruit, éclairage) | ✅ (0.27) |
| LOD pour la 3D (modèle allégé pendant les mouvements, mode Économie) | ✅ (0.27) |

## Phase 15 : fonctionnalités « Ultimate » ✅

| Élément | État |
| --- | --- |
| Moteur de thèmes (JSON modifiables, éditeur de thèmes, suivi de Windows) | ✅ |
| Interface multilingue (FR, EN, ES, DE, PT) et langues perso en JSON | ✅ (0.23) |
| Vérification des textures du mod | ✅ (0.11) |
| Comparaison avant / après avec l'original du jeu | ✅ (0.11) |
| Packs complets en un clic | ✅ (0.12) |
| Recherche intelligente (palette Ctrl+K : actions, textures du mod et du jeu) | ✅ (0.11) |
| Import OBJ, GLB, glTF, FBX et meshes Unity | ✅ |
| Export OBJ | ✅ |
| Export glTF (.glb, avec texture et cartes PBR) | ✅ (0.28) |
| Export FBX | ❌ mis de côté : pas d'exporteur FBX libre fiable ; le glTF est lu par Blender, Unity et Godot |
| Prévisualisation avec différents éclairages (HDR, soleil, ombres, exposition) | ✅ |
| Réglages de matériau simples (rugosité, métal, teinte) | ✅ |
| Material Editor PBR complet (plusieurs textures par matériau) | ✅ (0.28) |
| Générateurs de normal, roughness, metallic, AO, height maps | ✅ (0.28) |
| Baking (lumière et ombres, ou rendu complet, dans la texture) | ✅ (0.28) |
| Éditeur nodal | ✅ (0.30) |
| Pinceaux procéduraux | ✅ (0.30) |
| Raccourcis entièrement personnalisables (menus et outils) | ✅ (0.29) |
| Profils utilisateur | ✅ (0.29) |
| Compression intelligente (PNG sans perte, optimisation du mod) | ✅ (0.29) |
| API REST locale | ✅ (0.30) |
| Sauvegarde cloud | ⚠️ serveur nécessaire |
| VR (optionnel) | ❌ mis de côté (WebXR peu fiable dans WebView2) |

## En plus de la feuille de route

Ajouts qui n'étaient pas prévus au départ :

- Mise à jour automatique de l'appli (vérification au lancement, installation en un clic, versions publiées par le build) (0.22).
- Avancement du mod dans l'onglet Jeu (à faire / déjà moddées), nettoyage automatique des sauvegardes, fenêtre « Quoi de neuf » (0.21).
- Versions précédentes d'une texture avec comparaison avant / après, pastille « jeu ouvert », relecture automatique d'une texture modifiée par un autre logiciel (0.20).
- Barre de titre intégrée (sans la barre blanche de Windows) et gestionnaire de textures à onglets Mod / Jeu, favoris, menu clic droit (0.8).
- Nouveau projet à partir d'une texture d'origine du jeu, avec son vrai modèle 3D (0.7).
- Détection automatique des faces des modèles du jeu (0.4 à 0.6).
- Cartes du jeu assemblées en 3D comme en jeu (0.10).
- Coup d'œil sur l'original (touche ²), reprise de la dernière session (0.13).
- Édition face par face (panneau Faces, double-clic sur le modèle 3D) et aides pour comprendre la texture : sens de chaque face, miroir, netteté, zone utilisée, damier de test, noms des faces en 3D (0.16).
- Pastilles de problèmes dans le panneau Textures (0.12).

## Version 1.0 : finitions ✅

| Élément | État |
| --- | --- |
| Animations d'interface à 4 niveaux (aucune, réduites, normales, maximales) | ✅ |
| Sorties animées des fenêtres, menus, notifications ; entrées en cascade | ✅ |
| Ondes au clic, reflets et cartes inclinées sous la souris, transitions de thème en cercle | ✅ |
| Arrivée animée après l'écran de démarrage, petite fête à l'enregistrement | ✅ |
| Centre de notifications (historique de la session) | ✅ |
| Menu Aide : visite guidée, raccourcis (F1), guide de l'API, signaler un bug, à propos | ✅ |
| Écran de secours en cas de plantage, journal des erreurs pour les rapports | ✅ |
| Barre du haut adaptée aux écrans de 1280 à 1440 px | ✅ |
