// Historique des erreurs (v1.8) : anomalies, signalements, notes de correction après clôture,
// valeurs initiales vs rectifiées, explications, décisions de l'Admin et empreintes SHA-256.
// Tout est lu dans le journal inaltérable : chaque ligne porte l'empreinte de son entrée (chaînée
// à la précédente), donc aucune ligne ne peut être retouchée sans casser la chaîne.
import { TXREQ_KIND, TX_STATUS, snapDiff } from './txstatus.js';
import { ecartLabel } from './calc.js';

export const ERROR_TYPES = {
  signal: 'Signalement du compte du matin',
  deverrouillage: 'Déverrouillage du compte du matin',
  correction: 'Note de correction après clôture',
  observation: 'Observation de l’Admin',
  'tx-demande': 'Demande de modification (transaction validée)',
  'tx-decision': 'Décision de l’Admin (transaction)',
  'tx-rectif': 'Transaction rectifiée',
  'ecart-cloture': 'Écart résiduel à la clôture',
  'signal-fonds': 'Signal (fonds sans preuve)',
};

const n = (v) => new Intl.NumberFormat('fr-FR').format(Math.round(+v || 0)).replace(/[\s\u202f]/g, '\u00a0');
const FIELD = { t: 'date', op: 'opérateur', type: 'type', ctx: 'modalité', num: 'numéro', ref: 'référence', m: 'montant', f: 'frais', c: 'commission', st: 'statut', service: 'cible' };
const showVal = (k, v) => (k === 'st' ? TX_STATUS[v] || v : ['m', 'f', 'c'].includes(k) ? `${n(v)} Ar` : String(v ?? '') || '—');
const snapText = (snap, keys) => (snap ? (keys || Object.keys(FIELD)).map((k) => `${FIELD[k]} : ${showVal(k, snap[k])}`).join(' · ') : '');

/**
 * Lignes de l'historique, de la plus récente à la plus ancienne.
 * @returns {Array<{ seq, at, hash, pdv, date, type, who, avant, apres, explication, decision }>}
 */
export function errorRows(ledger, nameOf = (x) => x) {
  const rows = [];
  for (const e of [...(ledger || [])].sort((a, b) => b.seq - a.seq)) {
    const p = e.payload || {};
    const base = { seq: e.seq, at: e.at, hash: e.hash, pdv: p.pdv || 'PDV-01', date: p.date || '', who: nameOf(p.by) };
    if (e.kind === 'morning' && p.action === 'signal') {
      const lines = Array.isArray(p.lignes) && p.lignes.length ? p.lignes : [];
      rows.push({ ...base, type: 'signal', avant: lines.map((l) => `${l.label} : dispatché ${n(l.attendu)} Ar`).join(' · '), apres: lines.map((l) => `${l.label} : constaté ${n(l.constate)} Ar (${l.ecart > 0 ? '+' : ''}${n(l.ecart)})`).join(' · '), explication: p.motif || '', decision: '' });
    } else if (e.kind === 'morning' && p.action === 'unlock-request') {
      rows.push({ ...base, type: 'deverrouillage', avant: 'Compte du matin verrouillé', apres: '', explication: p.motif || '', decision: 'En attente' });
    } else if (e.kind === 'morning' && p.action === 'unlock') {
      rows.push({ ...base, type: 'deverrouillage', avant: 'Compte du matin verrouillé', apres: 'Déverrouillé : l’agent corrige puis re-valide', explication: '', decision: `Accordé par ${nameOf(p.by)}` });
    } else if (e.kind === 'correction') {
      rows.push({ ...base, type: p.obs ? 'observation' : 'correction', avant: 'Journée scellée (montants inchangés)', apres: p.montant ? `${p.montant > 0 ? '+' : '−'}${n(Math.abs(p.montant))} Ar` : '—', explication: p.text || '', decision: p.obs ? 'Observation de supervision' : '' });
    } else if (e.kind === TXREQ_KIND) {
      if (p.action === 'request') rows.push({ ...base, type: 'tx-demande', avant: snapText(p.before), apres: '', explication: String(p.text || '').split(' : ').slice(1).join(' : '), decision: 'En attente' });
      else if (p.action === 'grant' || p.action === 'refuse') rows.push({ ...base, type: 'tx-decision', avant: `Demande n° ${p.reqSeq || '—'}`, apres: '', explication: p.comment || '', decision: p.action === 'grant' ? `Autorisée par ${nameOf(p.by)}` : `Refusée par ${nameOf(p.by)}` });
      else if (p.action === 'used') {
        const keys = snapDiff(p.before, p.after);
        rows.push({ ...base, type: 'tx-rectif', avant: snapText(p.before, keys), apres: snapText(p.after, keys), explication: 'Rectification autorisée, à re-valider par l’agent', decision: 'Autorisée' });
      }
    } else if (e.kind === 'seal' && Math.round(+p.ecart || 0) !== 0) {
      rows.push({ ...base, type: 'ecart-cloture', avant: 'Écart résiduel attendu : LE COMPTE EST BON', apres: ecartLabel(p.ecart).text, explication: `Journée du ${String(p.date).split('-').reverse().join('/')} clôturée avec un écart`, decision: '' });
    } else if (e.kind === 'proof' && p.kind === 'signal' && p.action === 'emit') {
      rows.push({ ...base, type: 'signal-fonds', avant: `${p.toName || '—'} : ${n(p.montant)} Ar`, apres: '', explication: p.motif || '', decision: '' });
    }
  }
  return rows;
}
