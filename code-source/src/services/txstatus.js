// Statuts, validation irréversible et demandes de modification des transactions — v1.8.
//
// Statuts : Dépôt / Transfert / Crédit → Envoyé | Échec | À revoir ; Retrait → Reçu.
// Seule une transaction « comptée » (Envoyé ou Reçu) cumule ses frais et sa commission dans la
// COMMISSION DU JOUR. « À revoir » et « Échec » n'ajoutent aucun gain.
//
// Validation : bouton « Valider » sur la ligne du registre. Une transaction validée est figée :
// aucune modification directe, ni par l'agent ni par l'Admin. Pour la corriger, l'agent adresse une
// DEMANDE expliquée à l'Administrateur (journal inaltérable, kind « txreq »). L'Admin accorde (ou
// refuse) une autorisation à usage unique ; c'est l'agent qui modifie puis re-valide — l'Admin ne
// réécrit jamais une saisie.
export const TX_STATUS = {
  envoye: 'Envoyé',
  echec: 'Échec',
  revoir: 'À revoir',
  recu: 'Reçu',
};
export const TX_STATUS_TONE = { envoye: 'ok', recu: 'ok', echec: 'off', revoir: 'wait' };
/** Statuts proposés selon le type de transaction ('' = pas de statut). */
export const statusChoices = (type) => (type === 'Retrait' ? ['recu'] : type === 'Fonds à déduire' ? [] : ['envoye', 'echec', 'revoir']);
export const defaultStatus = (type) => statusChoices(type)[0] || '';
/** Statut valide pour ce type (sinon le statut par défaut). */
export const statusOf = (t) => (statusChoices(t.type).includes(t.st) ? t.st : defaultStatus(t.type));
/** La transaction cumule-t-elle frais et commission ? */
export const isCounted = (t) => { const s = statusOf(t); return s !== 'revoir' && s !== 'echec'; };

export const TXREQ_KIND = 'txreq';

/**
 * Index des demandes de modification : { [txId]: { requests, pending, granted, last } }.
 * Lu en rejouant les entrées du journal dans l'ordre.
 *   request : l'agent explique pourquoi une transaction validée doit changer ;
 *   grant   : l'Admin autorise UNE modification (usage unique) ;
 *   refuse  : l'Admin refuse ;
 *   used    : l'agent a modifié la transaction (autorisation consommée) ;
 *   revalidate : nouvelle validation par l'agent.
 */
export function txReqIndex(ledger) {
  const out = {};
  for (const e of [...(ledger || [])].filter((x) => x.kind === TXREQ_KIND).sort((a, b) => a.seq - b.seq)) {
    const p = e.payload || {};
    if (!p.txId) continue;
    const s = (out[p.txId] ||= { requests: [], pending: null, granted: null, last: null });
    s.last = e;
    if (p.action === 'request') { s.requests.push(e); s.pending = e; }
    else if (p.action === 'grant') { s.granted = e; s.pending = null; }
    else if (p.action === 'refuse') { s.pending = null; }
    else if (p.action === 'used' || p.action === 'revalidate') { s.granted = null; s.pending = null; }
  }
  return out;
}
/** Peut-on modifier cette transaction ? Non validée, ou validée avec autorisation de l'Admin. */
export const txEditable = (t, reqIndex) => !t.valid || !!reqIndex?.[t.id]?.granted;

/** Photographie d'une transaction (valeurs avant / après une rectification). */
export const txSnap = (t) => ({ t: t.t, op: t.op, type: t.type, ctx: t.ctx, num: t.num, ref: t.ref, m: t.m, f: t.f, c: t.c, st: statusOf(t), service: t.service || '' });
/** Champs qui diffèrent entre deux photographies. */
export const snapDiff = (a, b) => Object.keys(b || {}).filter((k) => String(a?.[k] ?? '') !== String(b[k] ?? ''));
