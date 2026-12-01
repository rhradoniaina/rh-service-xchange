// Barème de commissions de l'agent / du cashpoint, paramétrable par l'Admin.
// Chaque opération (Dépôt, Retrait, Transfert, Crédit) peut rapporter une commission.
// Une règle s'applique à un opérateur, un type et un service (« * » = tous).
// En cas de plusieurs règles applicables, la plus précise l'emporte.
import { feeFor, serviceKey } from './tarifs.js';
import { cibleOptions, distanceAllowed, rowFee } from './registre.js';
import { scheduleCommission } from './bareme.js';
import { defaultStatus, statusChoices } from './txstatus.js';

export const COMMISSION_MODES = {
  fixe: 'Montant fixe (Ar)',
  pct_montant: '% du montant',
  pct_frais: '% des frais (grille)',
};

export const ANY = '*';

/** Nettoie une règle saisie. */
export function normRule(r) {
  return {
    id: String(r.id || ''),
    op: r.op || ANY,
    type: r.type || ANY,
    service: r.service && r.service !== ANY ? serviceKey(r.service) : ANY,
    mode: COMMISSION_MODES[r.mode] ? r.mode : 'fixe',
    value: Math.max(0, +r.value || 0),
    min: Math.max(0, +r.min || 0),
    max: Math.max(0, +r.max || 0), // 0 = pas de plafond
    active: r.active !== false,
  };
}

const score = (r) => (r.op !== ANY ? 4 : 0) + (r.type !== ANY ? 2 : 0) + (r.service !== ANY ? 1 : 0);

/** Règle applicable la plus précise, ou null. */
export function ruleFor(rules, { op, type, service }) {
  return (rules || [])
    .map(normRule)
    .filter((r) => r.active && (r.op === ANY || r.op === op) && (r.type === ANY || r.type === type) && (r.service === ANY || serviceKey(r.service) === serviceKey(service)))
    .sort((a, b) => score(b) - score(a))[0] || null;
}

/**
 * Commission d'une opération.
 * @param {object[]} rules barème
 * @param {{op, type, service, m, f}} tx opération (m = montant, f = frais retenus)
 * @param {object} tarifs grilles (pour le mode % des frais, si les frais ne sont pas saisis)
 */
export function commissionFor(rules, tx, tarifs) {
  const r = ruleFor(rules, tx);
  if (!r) return { value: 0, rule: null };
  let base;
  if (r.mode === 'fixe') base = r.value;
  else if (r.mode === 'pct_montant') base = ((+tx.m || 0) * r.value) / 100;
  else {
    const gridFee = feeFor(tarifs, tx.op, tx.service, tx.m).fee;
    base = (((+tx.f || 0) || gridFee || 0) * r.value) / 100;
  }
  let v = Math.round(base);
  if (r.min && v < r.min) v = r.min;
  if (r.max && v > r.max) v = r.max;
  return { value: (+tx.m || 0) > 0 || r.mode === 'fixe' ? v : 0, rule: r };
}

/** Texte lisible d'une règle. */
export function describeRule(r) {
  const n = new Intl.NumberFormat('fr-FR');
  const what = r.mode === 'fixe' ? `${n.format(r.value)} Ar` : `${String(r.value).replace('.', ',')} % ${r.mode === 'pct_montant' ? 'du montant' : 'des frais'}`;
  const caps = [r.min ? `min ${n.format(r.min)} Ar` : '', r.max ? `max ${n.format(r.max)} Ar` : ''].filter(Boolean).join(', ');
  return caps ? `${what} (${caps})` : what;
}

/**
 * Pré-remplissage d'une ligne du registre après modification d'un champ.
 * Les frais et la commission restent ajustables à la main : une saisie manuelle
 * n'est plus écrasée (fManual / cManual), jusqu'à un clic sur « Recalculer ».
 */
/**
 * Recalcule une ligne du registre après une modification (champ `changed`).
 *  - FRAIS : automatiques (moteur tarifaire : opérateur, type, cible, modalité, montant).
 *    Saisie à la main seulement pour un opérateur sans grille. Une ligne venue du simulateur
 *    garde ses frais tant que l'agent ne change ni montant, ni opérateur, ni type, ni cible,
 *    ni modalité.
 *  - COMMISSION : pré-remplie d'après le barème, modifiable (elle reste alors « manuelle »).
 * L'ancien appel (services, noFeeTypes) reste accepté.
 */
export function autofillTx(tx, changed, { tarifs, rules, schedule }) {
  const t = { ...tx };
  if (changed === 'c') t.cManual = true;
  if (changed === 'reset') { t.fManual = false; t.cManual = false; }
  if (['m', 'op', 'type', 'service', 'ctx'].includes(changed)) t.fManual = false;
  if (!distanceAllowed(t.type)) t.ctx = 'proximite';
  // Statut : propre au type (Envoyé / Échec / À revoir ; Reçu pour un retrait).
  if (!statusChoices(t.type).includes(t.st)) t.st = defaultStatus(t.type);
  const opts = cibleOptions(tarifs, t.op, t.type);
  if (['op', 'type'].includes(changed) || !opts.some((o) => o.value === serviceKey(t.service || ''))) t.service = opts[0]?.value || '';
  const g = rowFee(tarifs, t);
  t.gridStatus = g.status;
  t.gridFee = g.fee;
  if (g.status === 'sans-grille') { if (changed === 'f') t.fManual = true; }
  else if (!t.fManual) t.f = g.status === 'ok' || g.status === 'aucun' ? g.fee || 0 : 0;
  // Frais à distance : la part prélevée par l'opérateur sur le compte de l'agent (frais de
  // transfert de la tranche) est isolée ; elle ne constitue pas un produit de caisse.
  if (!t.fManual) t.fOp = g.status === 'ok' && /^distance/.test(g.rule || '') ? Math.min(g.base || 0, t.f) : 0;
  else if (t.fOp == null) t.fOp = 0;
  // Retrait : aucun frais PDV, jamais (frais déjà pris par l'opérateur).
  if (t.type === 'Retrait') { t.f = 0; t.fOp = 0; t.fManual = false; }
  // Commission proposée : barème par opérateur / type / modalité / tranche de montant (importé),
  // sinon règles générales. Un ajustement manuel reste possible ; la valeur du barème est gardée (cBar).
  const sched = scheduleCommission(schedule, t);
  const proposed = sched ? sched.value : commissionFor(rules, t, tarifs).value;
  t.cBar = proposed;
  t.cSrc = sched ? sched.label : 'règle';
  if (!t.cManual && changed !== 'c') t.c = proposed;
  return t;
}
