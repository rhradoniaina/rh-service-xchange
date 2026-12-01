// Compte du matin (ouverture) et contrôles intermédiaires — v1.7.
//
// Tout passe par le journal chaîné (inaltérable, partagé par le serveur local) :
//   - « dispatch » : le gérant prépare le compte du matin d'un PDV pour une date
//                    { date, pdv, by, o: côté matin (billets, soldes, fonds), note, text } ;
//   - « morning »  : action de l'agent ou du gérant sur ce compte
//       validate        agent : VALIDER → le compte du matin est verrouillé ;
//       signal          agent : SIGNALER un écart entre le réel et le dispatch ;
//       unlock-request  agent : demande de déverrouillage au gérant ;
//       unlock          gérant : déverrouillage accordé (l'agent doit revalider ensuite) ;
//   - « check »    : VÉRIFIER, contrôle intermédiaire de la caisse sans clôture.
// L'état d'un compte du matin se déduit en relisant ces entrées dans l'ordre.
import { DENOMINATIONS, VIRTUAL_ACCOUNTS } from '../constants.js';
import { calcSide, normSide, DEFAULT_PDV } from './calc.js';

export const MORNING_KINDS = ['dispatch', 'morning', 'check'];

const blank = () => ({ dispatch: null, dispatches: [], validated: null, lastValidated: null, locked: false, signals: [], requests: [], pendingRequest: null, unlocks: [], checks: [] });

/**
 * Index { pdv: { date: état } } de tous les comptes du matin et contrôles.
 * état = { dispatch, validated (validation en vigueur), locked, signals, pendingRequest, unlocks, checks }
 */
export function morningIndex(ledger) {
  const out = {};
  const list = [...(ledger || [])].filter((e) => MORNING_KINDS.includes(e.kind)).sort((a, b) => a.seq - b.seq);
  for (const e of list) {
    const p = e.payload || {};
    if (!p.date) continue;
    const st = ((out[p.pdv || DEFAULT_PDV] ||= {})[p.date] ||= blank());
    if (e.kind === 'dispatch') {
      st.dispatches.push(e);
      st.dispatch = e;
    } else if (e.kind === 'check') {
      st.checks.push(e);
    } else if (p.action === 'validate') {
      st.validated = e; st.lastValidated = e; st.locked = true; st.pendingRequest = null;
    } else if (p.action === 'signal') {
      st.signals.push(e);
    } else if (p.action === 'unlock-request') {
      st.requests.push(e);
      if (st.locked) st.pendingRequest = e;
    } else if (p.action === 'unlock') {
      st.unlocks.push(e);
      st.locked = false; st.validated = null; st.pendingRequest = null;
    }
  }
  return out;
}

export const morningOf = (index, pdv, date) => index?.[pdv || DEFAULT_PDV]?.[date] || blank();

/** Postes comparés entre le compte dispatché et le compte saisi par l'agent. */
export function compareMorning(dispatched, counted) {
  const d = normSide(dispatched || {}), s = normSide(counted || {});
  const cd = calcSide(d), cs = calcSide(s);
  const rows = [
    { key: 'esp', label: 'Espèces (billetage)', d: cd.esp, s: cs.esp },
    ...VIRTUAL_ACCOUNTS.map((v) => ({ key: v.key, label: v.label, d: d.v[v.key] || 0, s: s.v[v.key] || 0 })),
    { key: 'ded', label: 'Fonds à déduire (−)', d: cd.ded, s: cs.ded },
    { key: 'add', label: 'Vola any @ olona (+)', d: cd.add, s: cs.add },
  ].map((r) => ({ ...r, diff: r.s - r.d }));
  const total = { key: 'total', label: 'Compte total du matin', d: cd.total, s: cs.total, diff: cs.total - cd.total };
  return { rows, total, same: rows.every((r) => r.diff === 0) };
}

/** Le côté matin a-t-il changé ? (billets, soldes, fonds) */
export function morningChanged(a, b) {
  const x = normSide(a || {}), y = normSide(b || {});
  if (DENOMINATIONS.some((k) => x.b[k] !== y.b[k])) return true;
  const keys = new Set([...Object.keys(x.v), ...Object.keys(y.v)]);
  for (const k of keys) if ((x.v[k] || 0) !== (y.v[k] || 0)) return true;
  const lines = (l) => JSON.stringify(l.map(({ n, m, r }) => [n, m, r]));
  return lines(x.add) !== lines(y.add) || lines(x.ded) !== lines(y.ded);
}

/**
 * Contrôle intermédiaire (VÉRIFIER) à partir des calculs de la journée (services/calc.js).
 * Compte soir théorique = compte du matin + commission du jour − dépenses − retrait gérant.
 * Compte soir réel     = billetage provisoire + soldes virtuels − fonds à déduire + vola any @ olona (± entraide).
 */
export function checkSnapshot(r) {
  if (!r) return null;
  const theo = r.o.total + r.attendu - r.retrait;
  const reel = r.c.total;
  return {
    matin: r.o.total, comm: r.comm, dep: r.dep, retrait: r.retrait,
    theo, reel, ecart: reel - theo,
    esp: r.c.esp, nb: r.c.nb, virt: r.c.virt, ded: r.c.ded, add: r.c.add,
    tx: r.tx.n,
  };
}
