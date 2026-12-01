// Connexion mémorisée dans le navigateur pendant 15 jours (v1.7).
// Après une connexion réussie, l'identifiant du compte est gardé dans localStorage avec une
// date d'expiration : en rouvrant le navigateur (n'importe quelle page), l'utilisateur est
// reconnu sans ressaisir son mot de passe. Aucun mot de passe ni empreinte n'y est stocké.
// La mémorisation tombe d'elle-même :
//   - après 15 jours (à compter de la connexion) ;
//   - à la Déconnexion (dans cet onglet et dans tous les onglets ouverts) ;
//   - si le mot de passe a changé (le sel PBKDF2 du compte change à chaque nouveau mot de passe) ;
//   - si le compte est désactivé, refusé ou supprimé.
export const REMEMBER_DAYS = 15;
export const REMEMBER_KEY = 'rhx_remember_v1';
const DAY = 24 * 60 * 60 * 1000;

/** Marque du mot de passe actuel (sel aléatoire, inutile sans l'empreinte). */
const pwdTag = (u) => String(u?.pwd?.salt || '');

export function makeRemember(user, now = Date.now()) {
  return { uid: user.id, at: now, exp: now + REMEMBER_DAYS * DAY, tag: pwdTag(user) };
}

/** Le compte est-il encore autorisé à rester connecté ? */
export function rememberValid(rec, users, now = Date.now()) {
  if (!rec || !rec.uid || !(rec.exp > now)) return false;
  const u = users?.[rec.uid];
  if (!u) return false;
  if (u.role !== 'admin' && u.statut !== 'valide') return false;
  return pwdTag(u) === rec.tag;
}

export function readRemember(storage = globalThis.localStorage) {
  try {
    const r = JSON.parse(storage.getItem(REMEMBER_KEY) || 'null');
    return r && typeof r === 'object' ? r : null;
  } catch { return null; }
}
export function writeRemember(rec, storage = globalThis.localStorage) {
  try { rec ? storage.setItem(REMEMBER_KEY, JSON.stringify(rec)) : storage.removeItem(REMEMBER_KEY); } catch { /* stockage bloqué : connexion limitée à l'onglet */ }
}

/** localStorage utilisable ? (sinon la connexion reste limitée à l'onglet, comme avant) */
export function storageOk(storage = globalThis.localStorage) {
  try { const k = '__rhx_probe'; storage.setItem(k, '1'); storage.removeItem(k); return true; } catch { return false; }
}

/** Connexion automatique déjà tracée aujourd'hui pour cette mémorisation ? (une entrée par jour) */
const AUTO_KEY = 'rhx_remember_auto';
export function autoLoggedToday(rec, day, storage = globalThis.localStorage) {
  try {
    const mark = `${rec.uid}|${rec.at}|${day}`;
    if (storage.getItem(AUTO_KEY) === mark) return true;
    storage.setItem(AUTO_KEY, mark);
    return false;
  } catch { return true; }
}

/** Date de fin lisible (JJ/MM/AAAA HH:mm). */
export const rememberUntil = (rec) => {
  if (!rec?.exp) return '';
  const d = new Date(rec.exp), p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
};
