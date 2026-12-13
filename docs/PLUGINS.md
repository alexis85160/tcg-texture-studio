# Écrire un plugin pour TCG Texture Studio

Un plugin ajoute des **filtres** (avec réglages et aperçu) et des **commandes** au menu
**Plugins** de l'appli. Il est écrit en JavaScript et tourne dans un Web Worker isolé : il n'a
accès ni à tes fichiers, ni à Internet, ni à l'interface. Il échange seulement des images
(`ImageData`) avec l'appli.

## Où mettre un plugin

```
%APPDATA%\com.ttsu.studio\plugins\
  ttsu.d.ts            types de l'API (écrit par l'appli, pour l'autocomplétion)
  exemples\            plugin d'exemple installé au premier lancement
  mon-plugin\
    plugin.json
    main.js
```

Le plus simple : **Plugins › Gestionnaire de plugins › Créer un plugin**. L'appli crée le
dossier, un `plugin.json` et un `main.js` de départ, puis ouvre le dossier. Après chaque
modification, clique **Recharger**.

## plugin.json

```json
{
  "id": "mon-plugin",
  "name": "Mon plugin",
  "version": "1.0.0",
  "author": "Moi",
  "description": "Ce que fait le plugin.",
  "main": "main.js"
}
```

## L'API `ttsu`

| Fonction | Rôle |
| --- | --- |
| `ttsu.registerFilter({ id, label, description?, params?, apply(image, params) })` | Filtre avec aperçu. `apply` reçoit une copie de l'image et rend l'image modifiée. |
| `ttsu.registerCommand({ id, label, description?, run() })` | Commande du menu Plugins. |
| `await ttsu.getInfo()` | `{ name, width, height, textureName, layer, hasSelection }` ou `null`. |
| `await ttsu.getImage()` | Pixels du calque actif. |
| `await ttsu.getComposite()` | Image entière, calques visibles fusionnés. |
| `await ttsu.getSelection()` | Sélection (alpha 255 = sélectionné) ou `null`. |
| `await ttsu.setImage(image, "Nom dans l'historique")` | Remplace le calque actif, seulement dans la sélection s'il y en a une. Annulable. |
| `await ttsu.addLayer(image, "Nom du calque")` | Nouveau calque. |
| `ttsu.notify(texte, "ok" \| "warn" \| "error")` | Message en bas de l'écran. |
| `ttsu.log(...)` / `console.log(...)` | Journal du plugin (bouton `>_` du gestionnaire). |
| `ttsu.createImage(w, h)`, `ttsu.clamp(v)` | Aides. `OffscreenCanvas` est aussi disponible pour dessiner. |

Réglages d'un filtre (`params`) : `range` (min, max, step), `checkbox`, `color` (`#rrggbb`),
`select` (options `{ value, label }`), chacun avec `id`, `label` et `default`.

## Exemple

```js
ttsu.registerFilter({
  id: "sepia",
  label: "Sépia",
  params: [{ id: "force", label: "Force", type: "range", min: 0, max: 100, default: 80 }],
  apply(img, p) {
    const d = img.data, k = p.force / 100;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2];
      d[i] += (r * 0.393 + g * 0.769 + b * 0.189 - r) * k;
      d[i + 1] += (r * 0.349 + g * 0.686 + b * 0.168 - g) * k;
      d[i + 2] += (r * 0.272 + g * 0.534 + b * 0.131 - b) * k;
    }
    return img;
  },
});
```

Une erreur au chargement est affichée dans le gestionnaire avec le numéro de ligne de `main.js`.
Pour partager un plugin, zippe son dossier : il suffit de le décompresser dans `plugins\`.
