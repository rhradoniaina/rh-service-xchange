// Matricule collaborateur : MAT-AAAA-NNNN, attribué automatiquement à l'inscription,
// unique et définitif (jamais réattribué, jamais modifiable).

export const MATRICULE_RE = /^MAT-(\d{4})-(\d{4,})$/;

/** Prochain matricule libre pour l'année donnée (numérotation continue par année). */
export function nextMatricule(users, year = new Date().getFullYear()) {
  let max = 0;
  for (const u of Object.values(users || {})) {
    const m = MATRICULE_RE.exec(u?.matricule || '');
    if (m && +m[1] === year) max = Math.max(max, +m[2]);
  }
  return `MAT-${year}-${String(max + 1).padStart(4, '0')}`;
}

/**
 * Comptes collaborateurs créés avant la v1.3 (sans matricule) : matricules attribués dans
 * l'ordre d'inscription, avec l'année de création du compte.
 * @returns {Array<user>} comptes mis à jour (à enregistrer)
 */
export function assignMissingMatricules(users) {
  const all = { ...users };
  const missing = Object.values(all).filter((u) => u.role === 'collab' && !u.matricule)
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  const out = [];
  for (const u of missing) {
    const year = new Date(u.createdAt || Date.now()).getFullYear() || new Date().getFullYear();
    const next = { ...u, matricule: nextMatricule(all, year), matriculeAt: new Date().toISOString() };
    all[u.id] = next;
    out.push(next);
  }
  return out;
}
