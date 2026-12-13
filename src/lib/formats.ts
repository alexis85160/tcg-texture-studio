import { decodeImage, type DecodedImage } from "./api";

/** Formats lus directement par le WebView. */
export const NATIVE_EXT = ["png", "jpg", "jpeg", "webp", "bmp", "gif", "svg"];
/** Formats décodés côté Rust. */
export const DECODED_EXT = ["tga", "dds", "tif", "tiff", "psd", "ico"];
export const IMAGE_EXT = [...NATIVE_EXT, ...DECODED_EXT];
/** Formats proposés à l'export d'une copie. */
export const EXPORT_FORMATS = [
  { ext: "png", name: "PNG (transparence, recommandé pour le mod)" },
  { ext: "jpg", name: "JPEG (sans transparence)" },
  { ext: "webp", name: "WebP (sans perte)" },
  { ext: "tga", name: "TGA" },
  { ext: "bmp", name: "BMP" },
  { ext: "tif", name: "TIFF" },
];

export const extOf = (name: string) => {
  const m = /\.([a-z0-9]+)$/i.exec(name);
  return m ? m[1].toLowerCase() : "";
};
export const isImageName = (name: string) => IMAGE_EXT.includes(extOf(name));

export interface LoadedLayer {
  name: string;
  opacity: number;
  visible: boolean;
  blend: string;
  source: ImageBitmap | ImageData;
}
export interface LoadedImage {
  width: number;
  height: number;
  layers: LoadedLayer[];
}

function fromDecoded(d: DecodedImage): LoadedImage {
  return {
    width: d.width,
    height: d.height,
    layers: d.layers.map((l) => ({ ...l, source: new ImageData(new Uint8ClampedArray(l.data), d.width, d.height) })),
  };
}

/** Lit une image de n'importe quel format pris en charge (calques PSD conservés). */
export async function loadImage(bytes: Uint8Array, fileName: string): Promise<LoadedImage> {
  const ext = extOf(fileName);
  if (DECODED_EXT.includes(ext)) return fromDecoded(await decodeImage(bytes, ext));
  try {
    const blob = new Blob([bytes as BlobPart], { type: ext === "svg" ? "image/svg+xml" : undefined });
    const bmp = await createImageBitmap(blob);
    return { width: bmp.width, height: bmp.height, layers: [{ name: "Original", opacity: 1, visible: true, blend: "source-over", source: bmp }] };
  } catch (e) {
    // Extension trompeuse : on laisse Rust deviner le vrai format.
    try {
      return fromDecoded(await decodeImage(bytes, ext));
    } catch {
      throw e;
    }
  }
}

/** Aplatit les calques visibles en une seule image (pour l'import dans un document existant). */
export async function flattenLoaded(img: LoadedImage): Promise<ImageBitmap> {
  if (img.layers.length === 1 && img.layers[0].source instanceof ImageBitmap) return img.layers[0].source;
  const c = document.createElement("canvas");
  c.width = img.width;
  c.height = img.height;
  const ctx = c.getContext("2d")!;
  const tmp = document.createElement("canvas");
  tmp.width = img.width;
  tmp.height = img.height;
  const tctx = tmp.getContext("2d")!;
  for (const l of img.layers) {
    if (!l.visible) continue;
    let src: CanvasImageSource = l.source as ImageBitmap;
    if (l.source instanceof ImageData) {
      tctx.clearRect(0, 0, img.width, img.height);
      tctx.putImageData(l.source, 0, 0);
      src = tmp;
    }
    ctx.globalAlpha = l.opacity;
    ctx.globalCompositeOperation = (l.blend as GlobalCompositeOperation) || "source-over";
    ctx.drawImage(src, 0, 0);
  }
  return createImageBitmap(c);
}
