// Médias de l'application (dossier « media/ » à côté des pages HTML).
// Billets : images officielles fournies par RH Service ; logos des opérateurs Mobile Money.
// Version fichier unique : les images sont intégrées au fichier (window.__RHX_MEDIA__).
const inline = (p) => (typeof window !== 'undefined' && window.__RHX_MEDIA__?.[p]) || p;
export const APP_LOGO_FILE = 'media/logos/rhservice-xchange-logo.svg';
export const APP_LOGO = inline(APP_LOGO_FILE);

/** Image d'un billet d'Ariary (100 à 20 000 Ar). */
const billFile = (n) => `media/billets/${n}AR.jfif`;
export const billImage = (n) => inline(billFile(n));

/** Logos par opérateur (clé du registre ou clé de compte virtuel). */
const LOGOS = {
  MVola: 'media/logos/MVola_brand_new_vert04.png',
  Orange: 'media/logos/Orange_Money-Logo.wine.svg',
  Airtel: 'media/logos/Airtel-Money-Logo-PNG.png',
};
const BY_ACCOUNT = { mvola: 'MVola', orange: 'Orange', airtel: 'Airtel' };
export const operatorLogo = (key) => { const f = LOGOS[key] || LOGOS[BY_ACCOUNT[key]]; return f ? inline(f) : null; };

/** Tous les fichiers médias (mis en cache hors ligne par la version serveur). */
export const MEDIA_FILES = [APP_LOGO_FILE, ...Object.values(LOGOS), ...[100, 200, 500, 1000, 2000, 5000, 10000, 20000].map(billFile)];
