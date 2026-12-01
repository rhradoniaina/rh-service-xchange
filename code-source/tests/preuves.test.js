// Preuves inter-agents : circuit émetteur → destinataire → supervision Admin, et scellement des clôtures.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { linesWithoutProof, pendingFor, reduceProofs } from '../src/services/proofs.js';
import { sealHash, verifySeals } from '../src/services/seal.js';
import { emptyDay, normDay } from '../src/services/calc.js';

const users = { admin: { id: 'admin', role: 'admin' }, a: { id: 'a', role: 'collab' }, b: { id: 'b', role: 'collab' } };
let seq = 0;
const e = (payload) => ({ seq: ++seq, at: `2026-11-29T08:${String(seq).padStart(2, '0')}:00.000Z`, hash: `h${seq}abcdef`, kind: 'proof', payload });
const emit = (id, extra = {}) => e({ id, action: 'emit', by: 'a', to: 'b', montant: 100000, date: '2026-11-29', motif: 'remise', ...extra });

test('Circuit complet : émission → confirmation → validation', () => {
  const p = reduceProofs([emit('p1'), e({ id: 'p1', action: 'confirm', by: 'b' }), e({ id: 'p1', action: 'validate', by: 'admin' })], users).p1;
  assert.equal(p.status, 'valide');
  assert.deepEqual(p.history.map((h) => h.action), ['emit', 'confirm', 'validate']);
  assert.match(p.ref, /^PRV-20261129-/);
});

test('Actions non autorisées ignorées : seul le destinataire confirme, seul l’Admin valide', () => {
  const p = reduceProofs([emit('p2'), e({ id: 'p2', action: 'confirm', by: 'a' }), e({ id: 'p2', action: 'validate', by: 'b' })], users).p2;
  assert.equal(p.status, 'emis');
  assert.equal(p.history.length, 1);
});

test('Une preuve finalisée ne change plus', () => {
  const p = reduceProofs([emit('p3'), e({ id: 'p3', action: 'dispute', by: 'b', comment: 'montant faux' }), e({ id: 'p3', action: 'reject', by: 'admin' }), e({ id: 'p3', action: 'validate', by: 'admin' })], users).p3;
  assert.equal(p.status, 'rejete');
});

test('Vers un tiers : supervision directe par l’Admin ; listes « à traiter »', () => {
  const proofs = reduceProofs([emit('p4', { to: null, toName: 'Client Hery' }), emit('p5')], users);
  assert.equal(proofs.p4.status, 'a_superviser');
  assert.deepEqual(pendingFor(proofs, users.b).map((p) => p.id), ['p5']);
  assert.deepEqual(pendingFor(proofs, users.admin).map((p) => p.id), ['p4']);
});

test('Signal automatique : lignes de fonds du soir sans preuve', () => {
  const d = normDay({ date: '2026-11-29', c: { ded: [{ id: 'x1', n: 'Client', m: 50000 }, { id: 'x2', n: 'Vide', m: 0 }], add: [{ id: 'y1', n: 'Agent', m: 20000 }] } });
  const proofs = reduceProofs([emit('p6', { link: { date: '2026-11-29', kind: 'add', lineId: 'y1' } })], users);
  assert.deepEqual(linesWithoutProof(d, proofs).map((x) => x.line.id), ['x1']);
});

test('Scellement : une journée clôturée modifiée après coup est détectée', async () => {
  const d = emptyDay('2026-11-29');
  d.c.b[20000] = 10;
  const tx = [{ id: 't1', t: '2026-11-29T09:00', op: 'MVola', type: 'Retrait', service: 'r', m: 50000, f: 1300, c: 0, ref: '', by: 'a' }];
  const hash = await sealHash(d, tx);
  const closed = { ...d, closed: { by: 'a', at: 'x', hash } };
  const seals = { '2026-11-29': { payload: { v: 4, hash } } };
  assert.equal((await verifySeals({ [d.date]: closed }, { [d.date]: tx }, seals))[0].status, 'ok');
  const tampered = { ...closed, c: { ...closed.c, b: { ...closed.c.b, 20000: 11 } } };
  assert.equal((await verifySeals({ [d.date]: tampered }, { [d.date]: tx }, seals))[0].status, 'modifiee');
  assert.equal((await verifySeals({ [d.date]: closed }, { [d.date]: [{ ...tx[0], f: 0 }] }, seals))[0].status, 'modifiee');
});
