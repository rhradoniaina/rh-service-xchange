// Masques de saisie et validation de la fiche collaborateur.
import { MARITAL_STATUS, PROFILE_FIELDS } from '../constants.js';

/** Applique le masque d'un champ pendant la frappe. */
export function mask(kind, value) {
  let d = String(value).replace(/\D/g, '');
  if (kind === 'date') {
    const x = d.slice(0, 8);
    if (x.length > 4) return `${x.slice(0, 2)}-${x.slice(2, 4)}-${x.slice(4)}`;
    if (x.length > 2) return `${x.slice(0, 2)}-${x.slice(2)}`;
    return x;
  }
  if (kind === 'cin') return d.slice(0, 12).replace(/(\d{3})(?=\d)/g, '$1 ');
  if (kind === 'tel') {
    // +261 34 12 345 67 → 034 12 345 67
    if (d.startsWith('261') && d.length > 10) d = `0${d.slice(3)}`;
    const x = d.slice(0, 10);
    return [x.slice(0, 3), x.slice(3, 5), x.slice(5, 8), x.slice(8, 10)].filter(Boolean).join(' ');
  }
  return value;
}

/** Convertit JJ-MM-AAAA en Date, ou null si la date n'existe pas. */
export function parseDate(s) {
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(s || '');
  if (!m) return null;
  const [dd, mm, yy] = [+m[1], +m[2], +m[3]];
  const dt = new Date(yy, mm - 1, dd);
  if (dt.getFullYear() !== yy || dt.getMonth() !== mm - 1 || dt.getDate() !== dd || yy < 1900) return null;
  return dt;
}

/** Date au format JJ-MM-AAAA, réelle et non future. */
export const isValidDate = (s) => { const d = parseDate(s); return !!d && d <= new Date(); };

const ageAt = (birth, at = new Date()) => {
  let a = at.getFullYear() - birth.getFullYear();
  if (at.getMonth() < birth.getMonth() || (at.getMonth() === birth.getMonth() && at.getDate() < birth.getDate())) a--;
  return a;
};

export const MIN_AGE = 16;
export const normalizePhone = (s) => {
  let d = String(s || '').replace(/\D/g, '');
  if (d.startsWith('261') && d.length > 10) d = `0${d.slice(3)}`;
  return d;
};
export const isValidPhone = (s) => /^0\d{9}$/.test(normalizePhone(s));
export const isValidCIN = (s) => /^\d{3} \d{3} \d{3} \d{3}$/.test(s || '');

function dateError(s) {
  if (!/^\d{2}-\d{2}-\d{4}$/.test(s || '')) return 'Format attendu : JJ-MM-AAAA.';
  const d = parseDate(s);
  if (!d) return 'Cette date n’existe pas.';
  if (d > new Date()) return 'La date ne peut pas être dans le futur.';
  return null;
}

/** Retourne { champ: message } pour chaque erreur. `only` limite la vérification à certains champs. */
export function validateProfile(v, only) {
  const e = {};
  for (const [k, , kind] of PROFILE_FIELDS) {
    if (only && !only.includes(k)) continue;
    const x = (v[k] || '').trim();
    if (kind === 'text' && x.length < 2) e[k] = 'Champ obligatoire.';
    if (kind === 'date') { const de = dateError(x); if (de) e[k] = de; }
    if (kind === 'tel' && !isValidPhone(x)) e[k] = 'Numéro à 10 chiffres, ex. 034 12 345 67.';
    if (kind === 'cin' && !isValidCIN(x)) e[k] = 'Format strict : XXX XXX XXX XXX (12 chiffres).';
    if (kind === 'marital' && !MARITAL_STATUS.includes(x)) e[k] = 'Cochez une situation familiale.';
  }
  // Cohérence entre les dates
  const birth = parseDate(v.naissance), cin = parseDate(v.cinDate);
  if (!e.naissance && birth && (!only || only.includes('naissance')) && ageAt(birth) < MIN_AGE) e.naissance = `Le collaborateur doit avoir au moins ${MIN_AGE} ans.`;
  if (!e.cinDate && !e.naissance && birth && cin && (!only || only.includes('cinDate')) && cin <= birth) e.cinDate = 'La date de délivrance doit être postérieure à la date de naissance.';
  // Le numéro de secours doit être différent du numéro principal
  if (!e.tel2 && v.tel2 && normalizePhone(v.tel2) === normalizePhone(v.tel1) && (!only || only.includes('tel2'))) e.tel2 = 'Indiquez un numéro différent du numéro principal.';
  return e;
}

export function validatePassword(p1, p2) {
  const e = {};
  if ((p1 || '').length < 6) e.pw1 = '6 caractères minimum.';
  else if (p1 !== p2) e.pw2 = 'Les deux mots de passe ne correspondent pas.';
  return e;
}

/** Le numéro principal sert d'identifiant : il doit être unique. */
export const phoneTaken = (users, tel, exceptId) => Object.values(users).some((u) => u.id !== exceptId && normalizePhone(u.tel1) === normalizePhone(tel));
