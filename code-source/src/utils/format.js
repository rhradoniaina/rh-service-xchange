// Formatage des montants (Ariary) et des dates, en français.

const nf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });

export const formatNumber = (n) => nf.format(Math.round(n || 0));
export const fmt = (n) => `${formatNumber(n)} Ar`;
export const fmtSigned = (n) => {
  const v = Math.round(n || 0);
  return `${v > 0 ? '+' : v < 0 ? '−' : ''}${nf.format(Math.abs(v))} Ar`;
};

/** Lit un montant saisi : accepte les espaces et les additions (« 22637+3775 »). */
export function parseAmount(s) {
  const t = String(s ?? '').replace(/[\s  ]/g, '').replace(/,/g, '.');
  const m = t.match(/[+-]?\d+(?:\.\d+)?/g);
  return m ? m.reduce((a, x) => a + parseFloat(x), 0) : 0;
}

export const pad = (n) => String(n).padStart(2, '0');
export const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => isoDate(new Date());
export const addDays = (iso, n) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return isoDate(d);
};
export const localDateTime = (d = new Date()) => `${isoDate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

const D = (iso) => new Date(`${iso}T12:00:00`);
export const longDate = (iso) => D(iso).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export const shortDate = (iso) => D(iso).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
export const monthName = (ym) => new Date(`${ym}-15T12:00:00`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
export const hm = (iso) => (iso ? new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '—');
export const hms = (d) => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
export const dateTime = (iso) => (iso ? new Date(iso).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
export function duration(a, b) {
  if (!a || !b) return '—';
  const m = Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 60000));
  return `${Math.floor(m / 60)} h ${pad(m % 60)}`;
}
export const cap1 = (s) => String(s).replace(/^./, (c) => c.toUpperCase());
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const sumBy = (arr, k = 'm') => (arr || []).reduce((s, r) => s + (+r[k] || 0), 0);
export const clone = (o) => JSON.parse(JSON.stringify(o));

/** « 2026-11-30T14:05 » → « 30/11/2026 14:05 » (affichage du registre). */
export const toDisplay = (iso) => { const m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)/.exec(iso || ''); return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}` : ''; };
/** « 30/11/2026 14:05 » → « 2026-11-30T14:05 », ou null si la saisie est invalide. */
export function fromDisplay(s) {
  const m = /^\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2})[:h](\d{2})\s*$/.exec(s || '');
  if (!m) return null;
  const [d, mo, y, h, mi] = [+m[1], +m[2], +m[3], +m[4], +m[5]];
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  return `${y}-${pad(mo)}-${pad(d)}T${pad(h)}:${pad(mi)}`;
}


/* ---------- v1.8 : formatage automatique du registre ---------- */
/** Chiffres seuls d'un numéro (valeur exploitable pour recherche, contrôle et export). +261 / 261 → 0. */
export function phoneDigits(s) {
  let d = String(s ?? '').replace(/\D/g, '');
  if (d.startsWith('00261')) d = `0${d.slice(5)}`;
  else if (d.startsWith('261') && d.length > 10) d = `0${d.slice(3)}`;
  return d.slice(0, 10);
}
/** Numéro au format « 03X XX XXX XX » (ex. 038 42 558 81), progressif à la frappe. */
export function formatPhone(s) {
  const d = phoneDigits(s);
  return [d.slice(0, 3), d.slice(3, 5), d.slice(5, 8), d.slice(8, 10)].filter(Boolean).join(' ');
}
/** TRANS ID : chaîne brute (sans espaces, majuscules) pour doublons, recherche et export. */
export const rawTransId = (s) => String(s ?? '').replace(/\s+/g, '').toUpperCase();
/** TRANS ID affiché par groupes de trois caractères. */
export const formatTransId = (s) => (rawTransId(s).match(/.{1,3}/g) || []).join(' ');
