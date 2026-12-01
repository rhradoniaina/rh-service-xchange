// Simulateur de frais au guichet — règles du fichier « Tarifs_Mobile_Money_Madagascar_RH_Service.xlsx ».
//
// Contexte « À proximité » : frais standards de la grille ; dépôt gratuit (0 Ar).
// Contexte « À distance » (l'agent envoie depuis son compte) :
//   - milieu de tranche :  frais = frais de transfert × 2              (colonne « Transfert à Distance (Normal) »)
//   - borne haute (montant = Max de la tranche) :
//       frais = frais (tranche actuelle) + frais (tranche suivante)    (colonne « … (Limite Borne Haute) »)
//       dernière tranche de la grille : frais × 2 (comme le fichier).
// Maka Tsy Banga (TTC, tout frais inclus) : le destinataire reçoit le capital net exact après retrait.
//   Capital envoyé = Capital net + Frais retrait (tranche du net)
//   Frais totaux   = Frais transfert + Frais retrait, avec le frais de transfert du contexte :
//     proximité : C ; à distance : C × 2 ; à distance sur borne haute : C (actuelle) + C (suivante).
//   (Airtel : si le retrait n'est pas disponible pour la tranche, seul le transfert est compté.)
// Toutes les tranches sont lues sur le montant saisi (capital net pour Maka Tsy Banga), comme
// dans le fichier.

import { feeFor, resolveKey } from './tarifs.js';

export const SIM_OPERATIONS = {
  depot: 'Dépôt',
  retrait: 'Retrait',
  transfert: 'Transfert',
  mtb: 'Maka Tsy Banga (TTC)',
};
export const SIM_CONTEXTS = { proximite: 'À proximité', distance: 'À distance' };

const rowIndex = (grid, m) => grid.rows.findIndex((r) => m >= r.min && m <= r.max);

/** Services proposés pour une opération (dépôts « distance » : règle de transfert). */
export function simServices(tarifs, op, operation) {
  const g = tarifs?.operators?.[op];
  if (!g) return [];
  if (operation === 'retrait') return g.services.filter((s) => s.type === 'Retrait');
  if (operation === 'transfert') return g.services.filter((s) => s.type === 'Transfert');
  return [];
}

/**
 * Frais d'un service selon le contexte.
 * @returns {{ status, fee, base, next, borne, last, row:{min,max}, rule }}
 */
export function contextFee(tarifs, op, rawKey, amount, distance) {
  const g = tarifs?.operators?.[op];
  const key = resolveKey(g, rawKey);
  const m = Math.round(+amount || 0);
  const base = feeFor(tarifs, op, key, m);
  if (base.status !== 'ok') return { ...base, base: null, next: null, borne: false, rule: base.status };
  if (!distance) return { status: 'ok', fee: base.fee, base: base.fee, next: null, borne: false, row: { min: base.min, max: base.max }, rule: 'proximite' };
  const i = rowIndex(g, m);
  const borne = m === g.rows[i].max;
  if (!borne) return { status: 'ok', fee: base.fee * 2, base: base.fee, next: null, borne: false, row: { min: base.min, max: base.max }, rule: 'distance-milieu' };
  const nextRow = g.rows[i + 1];
  const nextFee = nextRow ? nextRow.values[key] : null;
  if (nextFee == null) {
    // Dernière tranche (ou tranche suivante indisponible) : le fichier applique × 2.
    return { status: 'ok', fee: base.fee * 2, base: base.fee, next: null, borne: true, last: true, row: { min: base.min, max: base.max }, rule: 'distance-borne-derniere' };
  }
  return { status: 'ok', fee: base.fee + nextFee, base: base.fee, next: nextFee, borne: true, row: { min: base.min, max: base.max }, nextRow: { min: nextRow.min, max: nextRow.max }, rule: 'distance-borne' };
}

const fmt = (n) => `${new Intl.NumberFormat('fr-FR').format(Math.round(n)).replace(/\s/g, ' ')} Ar`;
const ruleText = (r) => ({
  proximite: 'grille standard',
  'distance-milieu': 'à distance, milieu de tranche : frais × 2',
  'distance-borne': 'à distance, borne haute : tranche actuelle + tranche suivante',
  'distance-borne-derniere': 'à distance, borne haute de la dernière tranche : frais × 2',
}[r] || r);

/**
 * Simulation complète.
 * @param {Object} input { op, operation: 'depot'|'retrait'|'transfert'|'mtb', context: 'proximite'|'distance', amount, service?, appli? }
 * @returns {{ ok, error?, lines:[{label, value, strong?}], frais, total, recu, envoye, registry:{type, service, m, f, sim}, notes:[] }}
 */
export function simulate(tarifs, { op, operation, context = 'proximite', amount, service, appli = false }) {
  const g = tarifs?.operators?.[op];
  const m = Math.round(+amount || 0);
  const distance = context === 'distance';
  const notes = [];
  if (!g) return { ok: false, error: `Pas de grille tarifaire pour ${op}.` };
  if (!(m > 0)) return { ok: false, error: 'Saisissez un montant.' };
  const roles = g.roles || {};
  const transferKey = appli && roles.appli ? roles.appli : roles.transfer;
  const label = (k) => g.services.find((s) => s.key === resolveKey(g, k))?.label || k;
  const fail = (r, what) => ({ ok: false, error: r.status === 'indisponible' ? `${what} : non disponible pour ${fmt(m)} chez ${op}.` : `${fmt(m)} est hors de la grille ${op} (${fmt(g.rows[0].min)} à ${fmt(g.rows[g.rows.length - 1].max)}).` });

  if (operation === 'depot') {
    if (!distance) {
      return { ok: true, frais: 0, total: m, recu: m, envoye: m, rule: 'proximite',
        lines: [{ label: 'Montant déposé', value: m }, { label: 'Frais (dépôt à proximité : gratuit)', value: 0 }, { label: 'À percevoir du client', value: m, strong: true }],
        registry: { type: 'DÉPÔT', service: '', ctx: 'proximite', m, f: 0, sim: 'Dépôt à proximité' }, notes };
    }
    const r = contextFee(tarifs, op, transferKey, m, true);
    if (r.status !== 'ok') return fail(r, label(transferKey));
    notes.push(`Dépôt à distance = transfert depuis le compte de l’agent (${label(transferKey)}) : ${ruleText(r.rule)}.`);
    return { ok: true, frais: r.fee, total: m + r.fee, recu: m, envoye: m, rule: r.rule, detail: r,
      lines: [{ label: 'Montant à envoyer au client', value: m }, ...feeLines(r, 'Frais de transfert'), { label: 'À percevoir du client', value: m + r.fee, strong: true }],
      registry: { type: 'DÉPÔT', service: '', ctx: 'distance', m, f: r.fee, fOp: r.base, sim: `Dépôt à distance — ${ruleText(r.rule)}` }, notes };
  }

  if (operation === 'retrait') {
    const key = service || roles.retrait;
    if (distance) notes.push('Le retrait se fait toujours à proximité (au guichet) : grille standard appliquée.');
    const r = contextFee(tarifs, op, key, m, false);
    if (r.status !== 'ok') return fail(r, label(key));
    return { ok: true, frais: r.fee, total: m + r.fee, recu: m, envoye: m, rule: 'proximite', detail: r,
      lines: [{ label: 'Montant remis au client', value: m }, { label: `Frais ${label(key)} (tranche ${fmt(r.row.min)} – ${fmt(r.row.max)})`, value: r.fee }, { label: 'Le compte du client doit couvrir', value: m + r.fee, strong: true }],
      registry: { type: 'Retrait', service: key, ctx: 'proximite', m, f: 0, sim: `Retrait — ${label(key)} (frais opérateur, hors PDV)` }, notes };
  }

  if (operation === 'transfert') {
    const key = service || transferKey;
    const r = contextFee(tarifs, op, key, m, distance);
    if (r.status !== 'ok') return fail(r, label(key));
    return { ok: true, frais: r.fee, total: m + r.fee, recu: m, envoye: m, rule: r.rule, detail: r,
      lines: [{ label: 'Montant transféré', value: m }, ...feeLines(r, `Frais ${label(key)}`), { label: 'À percevoir du client', value: m + r.fee, strong: true }],
      registry: { type: 'Transfert', service: key, ctx: distance ? 'distance' : 'proximite', m, f: r.fee, fOp: distance ? r.base : 0, sim: `Transfert ${distance ? 'à distance' : 'à proximité'} — ${ruleText(r.rule)}` }, notes };
  }

  if (operation === 'mtb') {
    // Maka Tsy Banga : m = capital NET que le destinataire doit recevoir en espèces.
    const t = contextFee(tarifs, op, transferKey, m, distance);
    if (t.status !== 'ok') return fail(t, label(transferKey));
    const ret = feeFor(tarifs, op, roles.retrait, m);
    let fRet = 0;
    if (ret.status === 'ok') fRet = ret.fee;
    else notes.push(`${label(roles.retrait)} non disponible pour ${fmt(m)} : seuls les frais de transfert sont comptés (comme le fichier).`);
    const envoye = m + fRet;
    const total = m + fRet + t.fee;
    if (envoye > t.row.max) notes.push(`Le capital envoyé (${fmt(envoye)}) dépasse la tranche du net (${fmt(t.row.max)}) : le fichier calcule le transfert sur la tranche du net.`);
    return { ok: true, frais: t.fee + fRet, total, recu: m, envoye, rule: t.rule, detail: t,
      lines: [
        { label: 'Capital net reçu par le destinataire', value: m },
        { label: `Frais de retrait inclus (${label(roles.retrait)})`, value: fRet },
        { label: 'Capital envoyé = net + frais de retrait', value: envoye, strong: true },
        ...feeLines(t, 'Frais de transfert'),
        { label: 'Frais totaux Maka Tsy Banga', value: t.fee + fRet },
        { label: 'TOTAL à percevoir du client', value: total, strong: true },
      ],
      registry: { type: 'Transfert', service: transferKey, ctx: distance ? 'distance' : 'proximite', m: envoye, f: t.fee, fOp: distance ? t.base : 0, sim: `Maka Tsy Banga ${distance ? 'à distance' : 'à proximité'} — net ${fmt(m)}, ${ruleText(t.rule)}` }, notes };
  }
  return { ok: false, error: 'Opération inconnue.' };
}

function feeLines(r, label) {
  if (r.rule === 'distance-borne') return [{ label: `${label} — tranche actuelle (${fmt(r.row.min)} – ${fmt(r.row.max)})`, value: r.base }, { label: `${label} — tranche suivante (${fmt(r.nextRow.min)} – ${fmt(r.nextRow.max)})`, value: r.next }, { label: `${label} à distance (borne haute)`, value: r.fee }];
  if (r.rule === 'distance-milieu' || r.rule === 'distance-borne-derniere') return [{ label: `${label} normal (tranche ${fmt(r.row.min)} – ${fmt(r.row.max)})`, value: r.base }, { label: `${label} à distance (× 2)`, value: r.fee }];
  return [{ label: `${label} (tranche ${fmt(r.row.min)} – ${fmt(r.row.max)})`, value: r.fee }];
}

/** Bornes hautes d'un opérateur (pour l'aide-mémoire du simulateur). */
export const bornes = (tarifs, op) => (tarifs?.operators?.[op]?.rows || []).map((r) => r.max);

/**
 * « Capital tout inclus » (Maka Tsy Banga / frais déduits du capital, ex-« enveloppe fixe ») : le client n'a qu'une somme E (son enveloppe ou son solde)
 * et demande que TOUT soit déduit dessus. On cherche le plus grand montant m tel que
 * coût total(m) ≤ E, où coût total = m + frais (transfert / dépôt à distance / retrait), ou,
 * pour Maka Tsy Banga, net + frais de retrait + frais de transfert.
 * Les frais sont constants à l'intérieur d'une tranche, sauf sur la borne haute à distance :
 * chaque tranche est donc examinée en deux points (intérieur, borne) — résultat exact.
 * @returns {{ ok, error?, m, sim, reste }} m = montant de l'opération (capital net pour Maka Tsy Banga),
 *   sim = simulation de ce montant, reste = monnaie à rendre (E − coût total).
 */
export function solveEnvelope(tarifs, input, envelope) {
  const E = Math.floor(+envelope || 0);
  const g = tarifs?.operators?.[input.op];
  if (!g) return { ok: false, error: `Pas de grille tarifaire pour ${input.op}.` };
  if (!(E > 0)) return { ok: false, error: 'Saisissez le capital total du client.' };
  const cost = (m) => { const s = simulate(tarifs, { ...input, amount: m }); return s.ok ? s.total : null; };
  // « Capital tout inclus » : on cherche d'abord M tel que M + F = capital EXACTEMENT ;
  // s'il n'existe pas (le capital tombe dans un saut de frais entre deux tranches), le plus
  // grand M possible, et la différence est rendue au client.
  let best = null, exact = null;
  for (const r of g.rows) {
    if (r.min > E) break;
    // Intérieur de la tranche [min, max − 1] : frais constants.
    if (r.max > r.min) {
      const c = cost(r.min);
      if (c != null) {
        const fee = c - r.min;
        const m = Math.min(r.max - 1, E - fee);
        if (m >= r.min && (best == null || m > best)) best = m;
        if (m >= r.min && m + fee === E && (exact == null || m > exact)) exact = m;
      }
    }
    // Borne haute de la tranche.
    const cb = cost(r.max);
    if (cb != null && cb <= E && (best == null || r.max > best)) best = r.max;
    if (cb === E && (exact == null || r.max > exact)) exact = r.max;
  }
  if (exact != null) best = exact;
  if (best == null) return { ok: false, error: `Le capital de ${new Intl.NumberFormat('fr-FR').format(E)} Ar ne couvre pas les frais de la plus petite opération possible.` };
  const sim = simulate(tarifs, { ...input, amount: best });
  return { ok: true, m: best, sim, reste: E - sim.total, envelope: E, exact: sim.total === E };
}
