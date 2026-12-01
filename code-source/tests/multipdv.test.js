// Multi-points de vente, non-ingérence de l'Admin et entraide inter-PDV supervisée.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeAll, dayId, emptyDay, normDay, normTx } from '../src/services/calc.js';
import { legacyDay, legacyOp } from '../src/services/db.js';
import { entraideBalances, entraideByDate, pendingFor, reduceProofs } from '../src/services/proofs.js';
import { sealHash, verifySeals } from '../src/services/seal.js';

const users = { admin: { id: 'admin', role: 'admin' }, a: { id: 'a', role: 'collab' }, b: { id: 'b', role: 'collab' }, c: { id: 'c', role: 'collab' } };
const affect = { a: ['PDV-01'], b: ['PDV-02'], c: ['PDV-01'] };
const agentOf = (uid, pdv) => !affect[uid] || affect[uid].includes(pdv);
let seq = 0;
const e = (payload) => ({ seq: ++seq, at: `2026-11-29T09:${String(seq).padStart(2, '0')}:00.000Z`, hash: `e${seq}0000`, kind: 'proof', payload });
const send = (id, extra = {}) => e({ id, action: 'emit', by: 'a', kind: 'entraide', pdv: 'PDV-01', fromPdv: 'PDV-01', toPdv: 'PDV-02', montant: 200000, mode: 'Espèces', date: '2026-11-29', motif: 'manque d’espèces', ...extra });

test('Données d’avant la v1.2 : rattachées au PDV-01, clés « PDV|date »', () => {
  const d = normDay({ date: '2026-11-28' });
  assert.equal(d.pointDeVenteId, 'PDV-01');
  assert.equal(d.id, 'PDV-01|2026-11-28');
  assert.equal(normTx({ date: '2026-11-28' }).pointDeVenteId, 'PDV-01');
  assert.equal(emptyDay('2026-11-29', 'PDV-02').id, dayId('PDV-02', '2026-11-29'));
  assert.equal(legacyDay({ date: '2026-11-01', o: {} }).id, 'PDV-01|2026-11-01');
  assert.deepEqual(legacyOp({ store: 'days', key: '2026-11-01', del: true }).key, 'PDV-01|2026-11-01');
  assert.equal(legacyOp({ store: 'days', value: { date: '2026-11-01' } }).value.id, 'PDV-01|2026-11-01');
  assert.equal(legacyOp({ store: 'tx', value: { id: 'x' } }).value.id, 'x');
});

test('Entraide : seul un agent du PDV récepteur confirme ; émetteur et autres PDV ignorés', () => {
  const p = reduceProofs([send('m1'), e({ id: 'm1', action: 'confirm', by: 'a' }), e({ id: 'm1', action: 'confirm', by: 'c' }), e({ id: 'm1', action: 'confirm', by: 'b' })], users, agentOf).m1;
  assert.equal(p.status, 'confirme');
  assert.equal(p.answeredBy, 'b');
  assert.equal(p.history.length, 2);
  assert.deepEqual(pendingFor({ m1: { ...p, status: 'emis' } }, users.b, agentOf).map((x) => x.id), ['m1']);
  assert.deepEqual(pendingFor({ m1: { ...p, status: 'emis' } }, users.c, agentOf), []);
});

test('Non-ingérence : l’Admin n’émet pas d’entraide ; un mouvement relie deux PDV distincts', () => {
  const proofs = reduceProofs([send('m2', { by: 'admin' }), send('m3', { toPdv: 'PDV-01' }), send('m4', { toPdv: '' })], users, agentOf);
  assert.deepEqual(Object.keys(proofs), []);
});

test('Effet sur les caisses : + au PDV émetteur, − au PDV récepteur (sauf contestation / rejet)', () => {
  const base = [send('m5'), send('m6', { montant: 50000 }), e({ id: 'm6', action: 'dispute', by: 'b', comment: 'non reçu' }), send('m7', { montant: 30000 }), e({ id: 'm7', action: 'reject', by: 'admin' })];
  const proofs = reduceProofs(base, users, agentOf);
  const out = entraideByDate(proofs, 'PDV-01')['2026-11-29'];
  const inn = entraideByDate(proofs, 'PDV-02')['2026-11-29'];
  assert.equal(out.out, 250000); // m5 + m6 (contestée : la sortie reste déclarée), m7 rejetée
  assert.equal(inn.in, 200000); // seule m5
  const d1 = emptyDay('2026-11-29', 'PDV-01'); d1.c.b[20000] = 40; // 800 000 en caisse après l'envoi
  const r1 = computeAll({ [d1.date]: d1 }, {}, { depart: 0 }, { '2026-11-29': out })['2026-11-29'];
  assert.equal(r1.c.total, 800000 + 250000);
  const d2 = emptyDay('2026-11-29', 'PDV-02'); d2.c.b[20000] = 10;
  const r2 = computeAll({ [d2.date]: d2 }, {}, { depart: 0 }, { '2026-11-29': inn })['2026-11-29'];
  assert.equal(r2.c.total, 200000 - 200000); // l'argent reçu appartient au PDV-01 : pas de faux bénéfice
});

test('Journée clôturée : l’entraide figée l’emporte sur l’état courant', () => {
  const d = normDay({ date: '2026-11-29', pointDeVenteId: 'PDV-02', closed: { by: 'b', at: 'x' }, entraide: { out: 0, in: 200000, ids: ['m5'] } });
  const r = computeAll({ [d.date]: d }, {}, { depart: 0 }, { '2026-11-29': { out: 0, in: 0 } })['2026-11-29'];
  assert.equal(r.c.entIn, 200000);
});

test('Soldes nets entre PDV (mouvements confirmés ou validés)', () => {
  const proofs = reduceProofs([
    send('n1'), e({ id: 'n1', action: 'confirm', by: 'b' }),
    e({ id: 'n2', action: 'emit', by: 'b', kind: 'entraide', fromPdv: 'PDV-02', toPdv: 'PDV-01', montant: 50000, date: '2026-11-30', motif: 'remboursement partiel' }),
    e({ id: 'n2', action: 'confirm', by: 'a' }), e({ id: 'n2', action: 'validate', by: 'admin' }),
  ], users, agentOf);
  assert.equal(proofs.n2.status, 'valide');
  assert.deepEqual(entraideBalances(proofs), [{ creditor: 'PDV-01', debtor: 'PDV-02', amount: 150000 }]);
});

test('Sceaux : ceux de la v1.1 (sans PDV) restent vérifiables ; v1.2 couvre PDV et entraide', async () => {
  const d = normDay({ date: '2026-11-20', closed: { by: 'a', at: 'x' } });
  const v1 = await sealHash(d, [], 1);
  assert.equal((await verifySeals({ [d.date]: d }, {}, { [d.date]: { payload: { hash: v1 } } }))[0].status, 'ok');
  const d2 = normDay({ date: '2026-11-29', pointDeVenteId: 'PDV-02', closed: { by: 'b', at: 'x' }, entraide: { out: 0, in: 200000, ids: ['m5'] } });
  const v2 = await sealHash(d2, []);
  assert.equal((await verifySeals({ [d2.date]: d2 }, {}, { [d2.date]: { payload: { v: 2, hash: v2 } } }))[0].status, 'ok');
  const moved = { ...d2, pointDeVenteId: 'PDV-01' };
  assert.equal((await verifySeals({ [d2.date]: moved }, {}, { [d2.date]: { payload: { v: 2, hash: v2 } } }))[0].status, 'modifiee');
  const lessEnt = { ...d2, entraide: { out: 0, in: 0, ids: [] } };
  assert.equal((await verifySeals({ [d2.date]: lessEnt }, {}, { [d2.date]: { payload: { v: 2, hash: v2 } } }))[0].status, 'modifiee');
});
