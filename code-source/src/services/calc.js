// Logique métier de la caisse : comptes matin / soir, bénéfice, écarts, épargne.
import { DENOMINATIONS, VIRTUAL_ACCOUNTS, NO_FEE_TYPES, TX_OPERATORS, TX_TYPES } from '../constants.js';
import { sumBy, uid } from '../utils/format.js';
import { isCounted, statusOf } from './txstatus.js';

/** Point de vente par défaut : toutes les données antérieures à la v1.2 lui sont rattachées. */
export const DEFAULT_PDV = 'PDV-01';
/** Clé d'une journée : une journée par point de vente et par date. */
export const dayId = (pdv, date) => `${pdv || DEFAULT_PDV}|${date}`;

// Chaque ligne de fonds a un identifiant stable : il sert à lui rattacher une preuve.
const fundLines = (a) => (Array.isArray(a) ? a.map((r, i) => ({ id: String(r.id || `l${i}`), n: String(r.n ?? ''), m: +r.m || 0, r: String(r.r ?? '') })) : []);

/** Un « côté » de la journée : matin (o) ou soir (c). */
export function normSide(x = {}) {
  const s = { b: {}, v: {}, add: [], ded: [] };
  for (const k of DENOMINATIONS) s.b[k] = +(x.b && x.b[k]) || 0;
  const v = x.v || {};
  for (const { key } of VIRTUAL_ACCOUNTS) s.v[key] = +v[key] || 0;
  for (const k in v) if (!(k in s.v)) s.v[k] = +v[k] || 0;
  // compatibilité avec les sauvegardes de l'ancienne application
  if (x.telma !== undefined) s.v.mvola += +x.telma || 0;
  if (x.airtel !== undefined) s.v.airtel += +x.airtel || 0;
  if (x.orange !== undefined) s.v.orange += +x.orange || 0;
  if (+x.comm) s.v.commairtel = (s.v.commairtel || 0) + +x.comm;
  s.add = fundLines(x.add || x.cr);
  s.ded = fundLines(x.ded);
  if (!x.ded && +x.rf) s.ded = [{ id: 'rf', n: 'R F', m: +x.rf, r: '' }];
  return s;
}

export function normDay(d) {
  const lines = (a) => (Array.isArray(a) ? a.map((r) => ({ l: String(r.l ?? ''), m: +r.m || 0 })) : []);
  const obj = (x) => (x && typeof x === 'object' ? { ...x } : null);
  const pdv = String(d.pointDeVenteId || d.pdv || DEFAULT_PDV);
  const date = String(d.date);
  const ent = d.entraide && typeof d.entraide === 'object' ? { out: +d.entraide.out || 0, in: +d.entraide.in || 0, ids: Array.isArray(d.entraide.ids) ? d.entraide.ids.map(String) : [] } : null;
  return {
    id: dayId(pdv, date),
    pointDeVenteId: pdv,
    date,
    o: normSide(d.o),
    c: normSide(d.c),
    bonus: lines(d.bonus),
    dep: lines(d.dep),
    retrait: +d.retrait || 0,
    note: String(d.note ?? ''),
    validation: obj(d.validation),
    closed: obj(d.closed),
    entraide: ent, // entraide inter-PDV figée à la clôture (null tant que la journée est ouverte)
    updatedAt: d.updatedAt || null,
    updatedBy: d.updatedBy || null,
  };
}
export const emptyDay = (date, pdv = DEFAULT_PDV) => normDay({ date, pointDeVenteId: pdv });

export function normTx(t) {
  const type = TX_TYPES.includes(t.type) ? t.type : 'Transfert';
  return {
    id: String(t.id || uid()),
    pointDeVenteId: String(t.pointDeVenteId || t.pdv || DEFAULT_PDV),
    date: String(t.date),
    t: String(t.t || ''),
    op: TX_OPERATORS.includes(t.op) ? t.op : 'MVola',
    type,
    m: +t.m || 0,
    // Dépôt à proximité (hors Banque → AM) et types sans frais : 0 Ar.
    f: NO_FEE_TYPES.includes(type) || (type === 'DÉPÔT' && t.ctx !== 'distance' && !t.service) ? 0 : +t.f || 0,
    c: +t.c || 0,
    // Part des frais prélevée par l'opérateur (opération à distance), isolée des frais du PDV.
    // null : ligne d'avant la v1.7, complétée à l'affichage (journée ouverte) ou comptée 0.
    fOp: t.fOp == null || t.fOp === '' ? null : Math.max(0, Math.min(+t.fOp || 0, +t.f || 0)),
    ref: String(t.ref ?? ''), // référence de transaction (Trans ID de l'opérateur / ID de preuve)
    num: String(t.num ?? ''), // numéro du client ou du destinataire
    ctx: t.ctx === 'distance' ? 'distance' : 'proximite', // modalité d'exécution
    rem: String(t.rem ?? ''), // remarque client
    by: String(t.by || ''),
    service: String(t.service ?? ''), // colonne de la grille tarifaire (ex. « retrait-cashpoint-bni »)
    fManual: !!t.fManual, // frais ajustés à la main : plus de pré-remplissage
    cManual: !!t.cManual, // commission ajustée à la main
    sim: String(t.sim ?? ''), // opération saisie depuis le simulateur (ex. « Maka Tsy Banga à distance — … »)
    st: String(t.st ?? ''), // statut (Envoyé / Échec / À revoir ; Reçu pour un retrait) — v1.8
    valid: t.valid && typeof t.valid === 'object' ? { by: String(t.valid.by || ''), at: String(t.valid.at || '') } : null, // validation irréversible — v1.8
    cBar: t.cBar == null || t.cBar === '' ? null : +t.cBar || 0, // commission proposée par le barème (trace d'un ajustement manuel)
  };
}

/** Totaux d'un côté. Compte total = Total 1 − fonds à déduire + vola any @ olona. */
export function calcSide(s) {
  let esp = 0, nb = 0, virt = 0;
  for (const k of DENOMINATIONS) { esp += k * s.b[k]; nb += s.b[k]; }
  for (const k in s.v) virt += s.v[k];
  const t1 = esp + virt;
  const add = sumBy(s.add);
  const ded = sumBy(s.ded);
  return { esp, nb, virt, t1, add, ded, total: t1 - ded + add };
}

/**
 * Totaux du registre. Seules les transactions « comptées » (Envoyé / Reçu) cumulent frais et
 * commission : « À revoir » et « Échec » restent à part (pendF / pendC) et n'entrent ni dans la
 * commission du jour ni dans l'écart résiduel.
 */
export const txTotals = (list) => {
  const ok = list.filter(isCounted);
  const out = list.filter((t) => !isCounted(t));
  const f = sumBy(ok, 'f');
  const fOp = ok.reduce((a, t) => a + (+t.fOp || 0), 0);
  const revoir = out.filter((t) => statusOf(t) === 'revoir');
  return {
    n: list.length, m: sumBy(list, 'm'), f, fOp, fPdv: f - fOp, c: sumBy(ok, 'c'),
    nOut: out.length, nRevoir: revoir.length, nEchec: out.length - revoir.length,
    pendF: out.reduce((a, t) => a + Math.max(0, (+t.f || 0) - (+t.fOp || 0)), 0), pendC: sumBy(out, 'c'),
    nValid: list.filter((t) => t.valid).length,
  };
};

/**
 * Calcule toutes les journées dans l'ordre, avec l'épargne cumulée.
 * BÉNÉFICE = compte total soir − compte total matin.
 * Commission du jour = Σ frais + Σ commissions du registre (+ bonus hors registre).
 * Écart de contrôle = bénéfice + retrait gérant − (commission − dépenses).
 * Entraide inter-PDV (soir) : fonds envoyés à un autre PDV = créance (+),
 * fonds reçus d'un autre PDV = argent d'autrui en caisse (−). Une journée clôturée
 * utilise les montants figés à sa clôture.
 * @param {Object} days journées d'UN point de vente, par date
 * @param {Object} [entByDate] { date: { out, in } } entraide en cours
 */
export function computeAll(days, txByDate, settings, entByDate = {}) {
  let cum = +settings.depart || 0;
  const out = {};
  for (const k of Object.keys(days).sort()) {
    const d = days[k];
    const o = calcSide(d.o), c = calcSide(d.c), tx = txTotals(txByDate[k] || []);
    const ent = d.closed && d.entraide ? d.entraide : (entByDate[k] || { out: 0, in: 0 });
    c.entOut = +ent.out || 0; c.entIn = +ent.in || 0;
    c.total += c.entOut - c.entIn;
    const bonus = sumBy(d.bonus), dep = sumBy(d.dep);
    // Commission du registre = frais propres du PDV + commissions (frais opérateur à distance exclus).
    const commTx = tx.fPdv + tx.c, comm = commTx + bonus;
    // Écart de caisse = caisse du soir − caisse du matin.
    // Écart résiduel = écart de caisse − Σ(frais PDV + commissions du registre),
    //   corrigé des bonus hors registre, des dépenses et du retrait gérant (nuls ⇒ formule stricte).
    const benef = c.total - o.total, attendu = comm - dep, ecart = benef + d.retrait - attendu;
    const hier = cum;
    cum = hier + attendu - d.retrait;
    out[k] = { o, c, tx, bonus, dep, commTx, comm, benef, ecartCaisse: benef, residuel: ecart, attendu, ecart, hier, cum, retrait: d.retrait, closed: d.closed, validation: d.validation };
  }
  return out;
}

export const ecartStatus = (e, tol) => (Math.abs(e) <= (+tol || 0) ? 'ok' : e < 0 ? 'bad' : 'warn');

/**
 * Affichage normalisé de l'écart résiduel (v1.7), sans signe :
 *   0      → « LE COMPTE EST BON » (vert)
 *   < 0    → « TSY AMPY 20 000 Ar » (rouge, manquant)
 *   > 0    → « Miohatra 20 000 Ar » (vert, surplus)
 */
export function ecartLabel(e) {
  const v = Math.round(+e || 0);
  const n = `${new Intl.NumberFormat('fr-FR').format(Math.abs(v)).replace(/[\s\u202f]/g, '\u00a0')}\u00a0Ar`;
  if (v === 0) return { tone: 'bon', text: 'LE COMPTE EST BON', amount: '' };
  return v < 0 ? { tone: 'tsyampy', text: `TSY AMPY ${n}`, prefix: 'TSY AMPY', amount: n } : { tone: 'miohatra', text: `Miohatra ${n}`, prefix: 'Miohatra', amount: n };
}
