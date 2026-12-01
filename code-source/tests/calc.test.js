// Règles de caisse : comptes matin / soir, bénéfice, commission, écart, épargne.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcSide, computeAll, ecartStatus, emptyDay, normDay, normTx, txTotals } from '../src/services/calc.js';

const side = (o) => normDay({ date: '2026-01-01', o }).o;

test('Total 1 = billetage + soldes virtuels ; compte total = Total 1 − déduire + vola any @ olona', () => {
  const s = side({
    b: { 20000: 10, 1000: 5, 100: 3 },
    v: { mvola: 500000, airtel: 100000, orange: 50000, speed: 1000, deuxtoi: 2000, erecharge: 3000 },
    ded: [{ n: 'Client', m: 70000 }],
    add: [{ n: 'Agent', m: 25000 }],
  });
  const r = calcSide(s);
  assert.equal(r.esp, 200000 + 5000 + 300);
  assert.equal(r.nb, 18);
  assert.equal(r.virt, 656000);
  assert.equal(r.t1, 205300 + 656000);
  assert.equal(r.total, 861300 - 70000 + 25000);
});

test('Bénéfice = soir − matin, commission = Σ frais + Σ commissions, écart de contrôle', () => {
  const d = emptyDay('2026-01-02');
  d.o.b[20000] = 50; // 1 000 000
  d.c.b[20000] = 50;
  d.c.v.mvola = 5200; // bénéfice 5 200
  d.dep = [{ l: 'Fournitures', m: 1000 }];
  const tx = [
    normTx({ date: '2026-01-02', type: 'Transfert', m: 100000, f: 3000, c: 500 }),
    normTx({ date: '2026-01-02', type: 'DÉPÔT', m: 50000, f: 999, c: 700 }), // frais ignorés pour un dépôt
  ];
  const r = computeAll({ '2026-01-02': d }, { '2026-01-02': tx }, { depart: 10000, tol: 500 })['2026-01-02'];
  assert.equal(r.benef, 5200);
  assert.equal(r.commTx, 3000 + 500 + 700);
  assert.equal(r.attendu, 4200 - 1000);
  assert.equal(r.ecart, 5200 - 3200);
  assert.equal(r.cum, 10000 + 3200);
});

test('DÉPÔT et Crédit : frais forcés à 0', () => {
  assert.equal(normTx({ date: 'x', type: 'DÉPÔT', f: 500 }).f, 0);
  assert.equal(normTx({ date: 'x', type: 'DÉPÔT', ctx: 'distance', f: 500 }).f, 500); // dépôt à distance = frais de transfert
  assert.equal(normTx({ date: 'x', type: 'Fonds à déduire', f: 500 }).f, 0);
  assert.equal(normTx({ date: 'x', type: 'Crédit', f: 500 }).f, 0);
  assert.equal(normTx({ date: 'x', type: 'Transfert', f: 500 }).f, 500);
  const tt = txTotals([normTx({ date: 'x', m: 10, f: 2, c: 1 })]);
  assert.deepEqual({ n: tt.n, m: tt.m, f: tt.f, fOp: tt.fOp, fPdv: tt.fPdv, c: tt.c }, { n: 1, m: 10, f: 2, fOp: 0, fPdv: 2, c: 1 });
});

test('Le retrait gérant baisse l’épargne sans créer d’écart', () => {
  const d = emptyDay('2026-01-03');
  d.o.b[20000] = 10; // 200 000
  d.c.b[20000] = 7; //  140 000 : 60 000 retirés
  d.retrait = 60000;
  const r = computeAll({ '2026-01-03': d }, {}, { depart: 100000, tol: 0 })['2026-01-03'];
  assert.equal(r.ecart, 0);
  assert.equal(r.cum, 40000);
});

test('Épargne cumulée enchaînée sur plusieurs jours', () => {
  const mk = (date, benef) => { const d = emptyDay(date); d.c.v.mvola = benef; d.bonus = [{ l: 'b', m: benef }]; return d; };
  const all = computeAll({ '2026-01-05': mk('2026-01-05', 3000), '2026-01-04': mk('2026-01-04', 2000) }, {}, { depart: 0, tol: 0 });
  assert.equal(all['2026-01-04'].cum, 2000);
  assert.equal(all['2026-01-05'].hier, 2000);
  assert.equal(all['2026-01-05'].cum, 5000);
});

test('Statut de l’écart selon la tolérance', () => {
  assert.equal(ecartStatus(400, 500), 'ok');
  assert.equal(ecartStatus(-501, 500), 'bad');
  assert.equal(ecartStatus(501, 500), 'warn');
});

test('Reprise des sauvegardes de l’ancienne application (Telma, R F, Comm Airtel)', () => {
  const d = normDay({ date: '2022-07-01', o: { telma: 261520, airtel: 94662, comm: 1150, orange: 75917, rf: 396849, cr: [{ n: 'MAMISOA', m: 200000 }] } });
  assert.equal(d.o.v.mvola, 261520);
  assert.equal(d.o.v.commairtel, 1150);
  assert.deepEqual(d.o.ded, [{ id: 'rf', n: 'R F', m: 396849, r: '' }]);
  assert.equal(d.o.add[0].n, 'MAMISOA');
});
