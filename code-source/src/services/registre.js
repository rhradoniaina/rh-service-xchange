// Registre des transactions : cibles (destinataires) et frais automatiques.
// Les frais sont calculés par le moteur tarifaire d'après l'opérateur, le type, la cible
// (colonne de la grille), la modalité (à proximité / à distance) et le montant :
//   - Dépôt à proximité : 0 Ar ; Dépôt à distance : frais de transfert à distance du fichier
//     (milieu de tranche × 2, borne haute = tranche actuelle + tranche suivante).
//   - Retrait : toujours à proximité ; AUCUN frais PDV (les frais de retrait sont prélevés par
//     l'opérateur : FRAIS (AUTO) = 0 Ar). Seule la commission s'applique et se cumule (v1.8).
//   - Transfert : grille de la cible, à distance selon la même règle.
//   - Crédit, Fonds à déduire : sans frais.
//   - Opérateur sans grille (Speed, 2toi, E-Recharge) : frais saisis à la main.
import { NO_FEE_TYPES } from '../constants.js';
import { feeFor } from './tarifs.js';
import { contextFee } from './simulateur.js';

/** Libellé « cible / destinataire » d'une colonne de la grille. */
export function cibleLabel(s) {
  const l = s.label;
  if (/izy/i.test(l)) return 'IzyCash (non-abonné)';
  if (/non-?\s*abonn/i.test(l)) return 'Non-Abonné';
  if (/autre/i.test(l)) return 'Autre opérateur';
  if (/micro/i.test(l)) return 'Microfinance';
  if (/banque/i.test(l)) return 'Banque';
  if (/appli/i.test(l)) return 'Abonné (Appli −50 %)';
  if (/dab/i.test(l)) return 'DAB';
  if (/cash ?point/i.test(l)) return 'Cash Point';
  return 'Abonné';
}

/** Cibles proposées : [{ value: clé de colonne ('' = sans grille), label }]. */
export function cibleOptions(tarifs, op, type) {
  const g = tarifs?.operators?.[op];
  if (!g || NO_FEE_TYPES.includes(type)) return [{ value: '', label: type === 'Fonds à déduire' ? 'Tiers' : 'Abonné' }];
  if (type === 'DÉPÔT') {
    // La modalité décide des frais ; seule « Banque » (Banque → AM) est une colonne distincte.
    const bank = g.services.find((s) => s.type === 'DÉPÔT' && /banque/i.test(s.label));
    return [{ value: '', label: 'Abonné' }, ...(bank ? [{ value: bank.key, label: 'Banque' }] : [])];
  }
  const list = g.services.filter((s) => s.type === type).map((s) => ({ value: s.key, label: cibleLabel(s) }));
  return list.length ? list : [{ value: '', label: 'Abonné' }];
}

/** La modalité « à distance » a-t-elle un sens pour ce type ? */
export const distanceAllowed = (type) => type === 'DÉPÔT' || type === 'Transfert';

/**
 * Frais automatiques d'une ligne du registre.
 * @returns {{ status: 'ok'|'indisponible'|'hors-grille'|'sans-grille'|'aucun', fee, rule?, row?, nextRow? }}
 */
export function rowFee(tarifs, t) {
  if (NO_FEE_TYPES.includes(t.type)) return { status: 'aucun', fee: 0 };
  if (t.type === 'Retrait') return { status: 'ok', fee: 0, rule: 'retrait-operateur' };
  const g = tarifs?.operators?.[t.op];
  if (!g) return { status: 'sans-grille', fee: null };
  const distance = t.ctx === 'distance' && distanceAllowed(t.type);
  if (t.type === 'DÉPÔT') {
    if (t.service) return contextFee(tarifs, t.op, t.service, t.m, false); // Banque → AM
    if (!distance) return { status: 'ok', fee: 0, rule: 'depot-proximite' };
    return contextFee(tarifs, t.op, g.roles?.transfer, t.m, true);
  }
  if (!t.service) return { status: 'sans-grille', fee: null };
  if (!(t.m > 0)) return { status: 'ok', fee: 0, rule: 'vide' };
  return distance ? contextFee(tarifs, t.op, t.service, t.m, true) : { ...feeFor(tarifs, t.op, t.service, t.m), rule: 'proximite' };
}
