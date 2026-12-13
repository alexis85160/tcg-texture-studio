//! Lecture et écriture des formats d'image que le WebView ne sait pas décoder
//! (TGA, DDS, TIF, PSD…) et conversion à l'export.

use serde::Serialize;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct LayerInfo {
    name: String,
    opacity: f32,
    visible: bool,
    blend: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Header {
    width: u32,
    height: u32,
    layers: Vec<LayerInfo>,
}

/// Résultat binaire : u32 (LE) longueur du JSON, JSON d'en-tête, puis les pixels RGBA
/// de chaque calque (largeur × hauteur × 4 octets), du bas vers le haut.
fn pack(header: Header, pixels: Vec<Vec<u8>>) -> Vec<u8> {
    let json = serde_json::to_vec(&header).unwrap_or_default();
    let mut out = Vec::with_capacity(4 + json.len() + pixels.iter().map(|p| p.len()).sum::<usize>());
    out.extend_from_slice(&(json.len() as u32).to_le_bytes());
    out.extend_from_slice(&json);
    for p in pixels {
        out.extend_from_slice(&p);
    }
    out
}

/// Mode de fusion Photoshop → nom utilisé par l'éditeur (le type n'est pas exporté par la crate).
fn psd_blend(mode: &str) -> &'static str {
    match mode {
        "Multiply" => "multiply",
        "Screen" => "screen",
        "Overlay" => "overlay",
        "Darken" => "darken",
        "Lighten" => "lighten",
        "ColorDodge" => "color-dodge",
        "ColorBurn" => "color-burn",
        "LinearBurn" => "linear-burn",
        "LinearDodge" => "lighter",
        "HardLight" => "hard-light",
        "SoftLight" => "soft-light",
        "VividLight" => "vivid-light",
        "LinearLight" => "linear-light",
        "PinLight" => "pin-light",
        "HardMix" => "hard-mix",
        "Difference" => "difference",
        "Exclusion" => "exclusion",
        "Subtract" => "subtract",
        "Divide" => "divide",
        "Hue" => "hue",
        "Saturation" => "saturation",
        "Color" => "color",
        "Luminosity" => "luminosity",
        _ => "source-over",
    }
}

fn decode_psd(bytes: &[u8]) -> Result<Vec<u8>, String> {
    let file = psd::Psd::from_bytes(bytes).map_err(|e| format!("PSD illisible : {e}"))?;
    let (w, h) = (file.width(), file.height());
    let size = (w * h * 4) as usize;
    let mut layers = Vec::new();
    let mut pixels = Vec::new();
    // psd liste les calques du bas vers le haut.
    for l in file.layers() {
        let rgba = l.rgba();
        if rgba.len() != size {
            continue;
        }
        layers.push(LayerInfo {
            name: l.name().to_string(),
            opacity: l.opacity() as f32 / 255.0,
            // Dans un PSD, le bit « visible » vaut 1 quand le calque est masqué (la crate ne l'inverse pas).
            visible: !l.visible(),
            blend: psd_blend(&format!("{:?}", l.blend_mode())).to_string(),
        });
        pixels.push(rgba);
    }
    if layers.is_empty() {
        layers.push(LayerInfo { name: "Image".into(), opacity: 1.0, visible: true, blend: "source-over".into() });
        pixels.push(file.rgba());
    }
    Ok(pack(Header { width: w, height: h, layers }, pixels))
}

/// Décode une image (octets du fichier + extension) en calques RGBA.
pub fn decode(bytes: &[u8], ext: &str) -> Result<Vec<u8>, String> {
    if ext.eq_ignore_ascii_case("psd") {
        // La crate psd peut paniquer sur des fichiers exotiques : on isole l'appel.
        return std::panic::catch_unwind(|| decode_psd(bytes))
            .unwrap_or_else(|_| Err("Ce PSD utilise une fonction non prise en charge (16/32 bits, CMJN…). Enregistre-le en 8 bits RVB.".into()));
    }
    let format = image::ImageFormat::from_extension(ext)
        .or_else(|| image::guess_format(bytes).ok())
        .ok_or_else(|| format!("Format .{ext} non pris en charge."))?;
    let img = image::load_from_memory_with_format(bytes, format).map_err(|e| format!("Image illisible : {e}"))?;
    let rgba = img.to_rgba8();
    let (w, h) = rgba.dimensions();
    Ok(pack(
        Header {
            width: w,
            height: h,
            layers: vec![LayerInfo { name: "Image".into(), opacity: 1.0, visible: true, blend: "source-over".into() }],
        },
        vec![rgba.into_raw()],
    ))
}

/// Convertit un PNG dans un autre format (png, jpg, webp, tga, bmp, tif).
pub fn convert(png: &[u8], ext: &str, quality: u8) -> Result<Vec<u8>, String> {
    let img = image::load_from_memory_with_format(png, image::ImageFormat::Png).map_err(|e| e.to_string())?;
    let mut out = std::io::Cursor::new(Vec::new());
    match ext.to_ascii_lowercase().as_str() {
        "jpg" | "jpeg" => {
            // JPEG n'a pas de transparence : on aplatit sur du blanc.
            let rgba = img.to_rgba8();
            let mut rgb = image::RgbImage::new(rgba.width(), rgba.height());
            for (p, q) in rgba.pixels().zip(rgb.pixels_mut()) {
                let a = p[3] as u32;
                for i in 0..3 {
                    q[i] = ((p[i] as u32 * a + 255 * (255 - a)) / 255) as u8;
                }
            }
            image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, quality.clamp(1, 100))
                .encode_image(&rgb)
                .map_err(|e| e.to_string())?;
        }
        e => {
            let format = image::ImageFormat::from_extension(e).ok_or_else(|| format!("Format .{e} non pris en charge."))?;
            if format == image::ImageFormat::Bmp {
                image::DynamicImage::ImageRgba8(img.to_rgba8()).write_to(&mut out, format).map_err(|e| e.to_string())?;
            } else {
                img.write_to(&mut out, format).map_err(|e| e.to_string())?;
            }
        }
    }
    Ok(out.into_inner())
}

/// Image aplatie en RGBA (PSD : image composite du fichier).
pub fn flatten(bytes: &[u8], ext: &str) -> Result<image::RgbaImage, String> {
    if ext.eq_ignore_ascii_case("psd") {
        return std::panic::catch_unwind(|| {
            let f = psd::Psd::from_bytes(bytes).map_err(|e| format!("PSD illisible : {e}"))?;
            image::RgbaImage::from_raw(f.width(), f.height(), f.rgba()).ok_or_else(|| "PSD illisible.".to_string())
        })
        .unwrap_or_else(|_| Err("Ce PSD utilise une fonction non prise en charge.".into()));
    }
    let format = image::ImageFormat::from_extension(ext)
        .or_else(|| image::guess_format(bytes).ok())
        .ok_or_else(|| format!("Format .{ext} non pris en charge."))?;
    Ok(image::load_from_memory_with_format(bytes, format).map_err(|e| format!("Image illisible : {e}"))?.to_rgba8())
}

pub fn encode_png(img: &image::RgbaImage) -> Result<Vec<u8>, String> {
    let mut out = std::io::Cursor::new(Vec::new());
    img.write_to(&mut out, image::ImageFormat::Png).map_err(|e| e.to_string())?;
    Ok(out.into_inner())
}
