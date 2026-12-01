// Scellement des journées clôturées : à la clôture, une empreinte SHA-256 de la
// journée (comptes matin/soir, fonds, bonus, dépenses, note) et de son registre
// est écrite dans le journal inaltérable. Toute modification ultérieure, même faite
// hors de l'application, est détectée en recalculant l'empreinte.
import { sha256Hex } from '../utils/crypto.js';
import { statusOf } from './txstatus.js';

/** JSON à clés triées : même contenu ⇒ même texte, quel que soit l'ordre des champs. */
export function stableStringify(v) {
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => `${JSON.stringify(k)}:${stableStringify(v[k])}`).join(',')}}`;
  return JSON.stringify(v);
}

/** Contenu scellé d'une journée (sans les métadonnées de validation / clôture). */
// v1 (1.1.0) : sans point de vente ; v2 (1.2.0) : avec point de vente et entraide figée.
// v3 (1.6.0) : + numéro, modalité et remarque de chaque transaction.
// v4 (1.8.0) : + statut de chaque transaction.
export function sealContent(day, txList = [], v = 4) {
  const tx = [...txList].sort((a, b) => a.id.localeCompare(b.id)).map(({ id, t, op, type, service, m, f, c, ref, by, num, ctx, rem, st }) => (v >= 4 ? { id, t, op, type, service, m, f, c, ref, by, num, ctx, rem, st: statusOf({ type, st }) } : v >= 3 ? { id, t, op, type, service, m, f, c, ref, by, num, ctx, rem } : { id, t, op, type, service, m, f, c, ref, by }));
  const base = { date: day.date, o: day.o, c: day.c, bonus: day.bonus, dep: day.dep, retrait: day.retrait, note: day.note, tx };
  return v === 1 ? base : { ...base, pdv: day.pointDeVenteId, entraide: day.entraide || null };
}

export const sealHash = (day, txList, v = 4) => sha256Hex(stableStringify(sealContent(day, txList, v)));

/**
 * Vérifie les journées clôturées contre leur sceau.
 * @returns {Promise<Array<{date, status: 'ok'|'modifiee'|'non-scellee'}>>}
 */
export async function verifySeals(days, txByDate, seals) {
  const out = [];
  for (const date of Object.keys(days).sort()) {
    const d = days[date];
    if (!d.closed) continue;
    const seal = seals[date];
    if (!seal) { out.push({ date, status: 'non-scellee' }); continue; }
    const h = await sealHash(d, txByDate[date] || [], seal.payload.v || 1);
    out.push({ date, status: h === seal.payload.hash ? 'ok' : 'modifiee', hash: seal.payload.hash });
  }
  return out;
}
