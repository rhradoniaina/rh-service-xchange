// Images et fichiers côté navigateur : photo de profil réduite, captures d'écran
// compressées, lecture en data URL. Aucun envoi réseau.

export const fileToDataURL = (file) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result));
  r.onerror = () => reject(r.error || new Error('Lecture du fichier impossible'));
  r.readAsDataURL(file);
});

const loadImage = (src) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error('Image illisible'));
  img.src = src;
});

/**
 * Redimensionne une image (data URL, objet File ou <video>) dans un carré max × max.
 * square = true : recadrage centré (photo de profil).
 */
export async function resizeImage(source, { max = 1600, quality = 0.85, square = false, type = 'image/jpeg' } = {}) {
  let el = source;
  if (source instanceof Blob) el = await loadImage(await fileToDataURL(source));
  else if (typeof source === 'string') el = await loadImage(source);
  const w0 = el.videoWidth || el.naturalWidth || el.width, h0 = el.videoHeight || el.naturalHeight || el.height;
  let sx = 0, sy = 0, sw = w0, sh = h0;
  if (square) { const s = Math.min(w0, h0); sx = (w0 - s) / 2; sy = (h0 - s) / 2; sw = sh = s; }
  const k = Math.min(1, max / Math.max(sw, sh));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(sw * k)); c.height = Math.max(1, Math.round(sh * k));
  const g = c.getContext('2d');
  if (type === 'image/jpeg') { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); }
  g.drawImage(el, sx, sy, sw, sh, 0, 0, c.width, c.height);
  return c.toDataURL(type, quality);
}

/** Taille réelle (octets) du contenu d'une data URL. */
export const dataURLBytes = (d) => { const b = String(d).split(',')[1] || ''; return Math.floor(b.length * 3 / 4) - (b.endsWith('==') ? 2 : b.endsWith('=') ? 1 : 0); };

export const humanSize = (n) => (n < 1024 ? `${n} o` : n < 1048576 ? `${(n / 1024).toFixed(0)} Ko` : `${(n / 1048576).toFixed(1)} Mo`);
