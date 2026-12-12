// Verkleinert Fotos vor dem Hochladen, damit der Speicher länger reicht.
//
// Belegfotos vom Handy sind oft 3–5 MB groß. Auf 2.000 Pixel lange Kante und
// JPEG-Qualität 0,82 gebracht, bleiben sie gut lesbar (auch Kleingedrucktes auf
// Kassenbons) und sind meist nur noch 0,3–0,6 MB groß.
//
// PDFs und alles, was kein Foto ist, bleiben unverändert. Kann der Browser ein
// Bild nicht lesen (z. B. HEIC in Chrome unter Windows) oder wird das Ergebnis
// nicht kleiner, wird ebenfalls das Original hochgeladen.

export interface Verkleinerung { maxKante: number; qualitaet: number }

export const FUER_BELEGE: Verkleinerung = { maxKante: 2000, qualitaet: 0.82 };
export const FUER_FOTOS: Verkleinerung = { maxKante: 1600, qualitaet: 0.8 };

const NICHT_ANFASSEN = ['image/gif', 'image/svg+xml'];

export async function verkleinern(datei: File, opt: Verkleinerung = FUER_BELEGE): Promise<File> {
  if (!datei.type.startsWith('image/') || NICHT_ANFASSEN.includes(datei.type)) return datei;
  try {
    // imageOrientation: Handyfotos stehen sonst manchmal auf dem Kopf
    const bild = await createImageBitmap(datei, { imageOrientation: 'from-image' } as ImageBitmapOptions);
    const faktor = Math.min(1, opt.maxKante / Math.max(bild.width, bild.height));
    const breite = Math.round(bild.width * faktor), hoehe = Math.round(bild.height * faktor);

    const canvas = document.createElement('canvas');
    canvas.width = breite; canvas.height = hoehe;
    const ctx = canvas.getContext('2d');
    if (!ctx) return datei;
    ctx.fillStyle = '#fff';                 // durchsichtige Bereiche (PNG) weiß statt schwarz
    ctx.fillRect(0, 0, breite, hoehe);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bild, 0, 0, breite, hoehe);
    bild.close();

    const blob = await new Promise<Blob | null>(r => canvas.toBlob(r, 'image/jpeg', opt.qualitaet));
    if (!blob || blob.size >= datei.size) return datei;

    const name = datei.name.replace(/\.[^.]*$/, '') + '.jpg';
    return new File([blob], name, { type: 'image/jpeg', lastModified: datei.lastModified });
  } catch {
    return datei;
  }
}

export const mb = (bytes: number) => (bytes / 1024 / 1024).toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' MB';
