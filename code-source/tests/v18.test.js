// v1.8 : statuts et exclusion « À revoir », retraits sans frais PDV, validation irréversible,
// formatage téléphone / Trans ID, barèmes par opérateur, clôture Admin, historique des erreurs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { computeAll, emptyDay, normTx, txTotals, ecartLabel } from '../src/services/calc.js';
import { autofillTx } from '../src/services/commissions.js';
import { rowFee } from '../src/services/registre.js';
import { TX_STATUS, defaultStatus, isCounted, statusChoices, statusOf, txEditable, txReqIndex } from '../src/services/txstatus.js';
import { buildBareme, mergeBareme, parseCSV, scheduleCommission, importBaremeFile } from '../src/services/bareme.js';
import { adminCloseIndex } from '../src/services/closing.js';
import { errorRows } from '../src/services/erreurs.js';
import { sealHash } from '../src/services/seal.js';
import { formatPhone, formatTransId, phoneDigits, rawTransId } from '../src/utils/format.js';
import { APP_VERSION } from '../src/constants.js';

const T = JSON.parse(readFileSync(new URL('../src/data/tarifs.json', import.meta.url)));

test('Statuts par type de transaction', () => {
  assert.deepEqual(statusChoices('DÉPÔT'), ['envoye', 'echec', 'revoir']);
  assert.deepEqual(statusChoices('Transfert'), ['envoye', 'echec', 'revoir']);
  assert.deepEqual(statusChoices('Crédit'), ['envoye', 'echec', 'revoir']);
  assert.deepEqual(statusChoices('Retrait'), ['recu']);
  assert.equal(defaultStatus('Retrait'), 'recu');
  assert.equal(statusOf({ type: 'Retrait', st: 'revoir' }), 'recu'); // statut hors type : défaut
  assert.equal(statusOf({ type: 'Transfert', st: 'revoir' }), 'revoir');
  assert.equal(TX_STATUS.revoir, 'À revoir');
});

test('« À revoir » et « Échec » ne cumulent ni frais ni commission', () => {
  const ok = normTx({ id: 'a', date: 'x', type: 'Transfert', f: 300, c: 100, st: 'envoye' });
  const rev = normTx({ id: 'b', date: 'x', type: 'Transfert', f: 500, c: 200, st: 'revoir' });
  const ech = normTx({ id: 'c', date: 'x', type: 'Crédit', c: 50, st: 'echec' });
  const rec = normTx({ id: 'd', date: 'x', type: 'Retrait', f: 0, c: 70 });
  assert.equal(isCounted(rev), false);
  assert.equal(isCounted(rec), true);
  const t = txTotals([ok, rev, ech, rec]);
  assert.equal(t.fPdv, 300);
  assert.equal(t.c, 170); // 100 + 70 ; 200 (à revoir) et 50 (échec) exclus
  assert.deepEqual([t.nOut, t.nRevoir, t.nEchec, t.pendC, t.pendF], [2, 1, 1, 250, 500]);
  // Écart résiduel : la transaction « À revoir » n'entre pas dans la commission du jour.
  const d = emptyDay('2026-12-01'); d.o.b[20000] = 10; d.c.b[20000] = 10; d.c.v.mvola = 470;
  const r = computeAll({ '2026-12-01': d }, { '2026-12-01': [ok, rev, ech, rec] }, { depart: 0 })['2026-12-01'];
  assert.equal(r.commTx, 470);
  assert.equal(r.residuel, 0);
  assert.equal(ecartLabel(r.residuel).text, 'LE COMPTE EST BON');
});

test('Retrait : aucun frais PDV, seule la commission s’applique', () => {
  const ctx = { tarifs: T, rules: [{ op: 'MVola', type: 'Retrait', mode: 'fixe', value: 120 }] };
  assert.deepEqual([rowFee(T, { op: 'MVola', type: 'Retrait', service: 'retrait-cash-point', m: 75000 }).fee], [0]);
  let t = autofillTx({ op: 'MVola', type: 'Retrait', service: '', m: 75000, f: 1900, fManual: true }, 'm', ctx);
  assert.equal(t.f, 0);
  assert.equal(t.fOp, 0);
  assert.equal(t.c, 120);
  assert.equal(t.st, 'recu');
  t = autofillTx({ op: 'MVola', type: 'Transfert', m: 20000, st: 'recu' }, 'type', ctx);
  assert.equal(t.st, 'envoye'); // changement de type : statut du type
});

test('Formatage du numéro (03X XX XXX XX) et du Trans ID (3 par 3), valeur brute conservée', () => {
  assert.equal(formatPhone('0384255881'), '038 42 558 81');
  assert.equal(formatPhone('03842'), '038 42');
  assert.equal(formatPhone('+261 38 42 558 81'), '038 42 558 81');
  assert.equal(phoneDigits('038 42 558 81'), '0384255881');
  assert.equal(formatTransId('1234567890123'), '123 456 789 012 3');
  assert.equal(formatTransId('mp26 1201 abc'), 'MP2 612 01A BC');
  assert.equal(rawTransId('123 456 789'), '123456789'); // doublons : comparés sur la chaîne brute
});

test('Barème par opérateur : import CSV, tranche × type × modalité, intégration au registre', async () => {
  const csv = 'Opérateur;Min;Max;Dépôt;Retrait;Transfert;Transfert à distance\nMVola;100;10000;0;100;50;80\nMVola;10001;50000;0;300;1,5 %;200\nOrange Money;100;10000;0;90;40;-';
  const b = buildBareme([{ name: 'bareme.csv', rows: parseCSV(csv) }], 'bareme.csv');
  assert.deepEqual(Object.keys(b.operators).sort(), ['MVola', 'Orange']);
  const sch = mergeBareme({}, b);
  assert.equal(scheduleCommission(sch, { op: 'MVola', type: 'Retrait', m: 5000 }).value, 100);
  assert.equal(scheduleCommission(sch, { op: 'MVola', type: 'Retrait', m: 20000 }).value, 300);
  assert.equal(scheduleCommission(sch, { op: 'MVola', type: 'Transfert', ctx: 'proximite', m: 20000 }).value, 300); // 1,5 % de 20 000
  assert.equal(scheduleCommission(sch, { op: 'MVola', type: 'Transfert', ctx: 'distance', m: 20000 }).value, 200); // colonne « à distance »
  assert.equal(scheduleCommission(sch, { op: 'Orange', type: 'Transfert', ctx: 'distance', m: 5000 }).value, 40); // colonne valable pour les deux
  assert.equal(scheduleCommission(sch, { op: 'Airtel', type: 'Retrait', m: 5000 }), null); // pas de barème : règles générales
  // Relié au registre : pré-remplissage puis ajustement manuel conservé et tracé (cBar).
  const ctx = { tarifs: T, rules: [], schedule: sch };
  let t = autofillTx({ op: 'MVola', type: 'Retrait', service: '', m: 5000 }, 'm', ctx);
  assert.equal(t.c, 100);
  t = autofillTx({ ...t, c: 150 }, 'c', ctx);
  assert.deepEqual([t.c, t.cManual, t.cBar], [150, true, 100]);
  t = autofillTx({ ...t, m: 20000 }, 'm', ctx);
  assert.deepEqual([t.c, t.cBar], [150, 300]);
  const x = await importBaremeFile('mvola.csv', new TextEncoder().encode(csv));
  assert.ok(x.operators.MVola.rows.length === 2);
});

test('Validation irréversible : seule une autorisation de l’Admin rouvre la transaction', () => {
  let seq = 0;
  const e = (payload) => ({ seq: ++seq, kind: 'txreq', at: new Date(2026, 11, 1, 8, seq).toISOString(), payload });
  const tx = normTx({ id: 't1', date: '2026-12-01', type: 'Transfert', m: 1000, valid: { by: 'a1', at: '2026-12-01T08:00:00Z' } });
  assert.equal(txEditable(tx, {}), false);
  assert.equal(txEditable({ ...tx, valid: null }, {}), true);
  let L = [e({ txId: 't1', action: 'request', by: 'a1', text: 'x : montant erroné' })];
  let idx = txReqIndex(L);
  assert.equal(idx.t1.pending.seq, 1);
  assert.equal(txEditable(tx, idx), false); // demande seule ≠ autorisation
  L.push(e({ txId: 't1', action: 'grant', by: 'admin' }));
  idx = txReqIndex(L);
  assert.equal(txEditable(tx, idx), true);
  assert.equal(idx.t1.pending, null);
  L.push(e({ txId: 't1', action: 'used', by: 'a1', before: { m: 1000 }, after: { m: 1200 } }));
  idx = txReqIndex(L);
  assert.equal(txEditable(tx, idx), false); // autorisation à usage unique
  L = [e({ txId: 't2', action: 'request', by: 'a1' }), e({ txId: 't2', action: 'refuse', by: 'admin', comment: 'non' })];
  assert.equal(txEditable({ id: 't2', valid: {} }, txReqIndex(L)), false);
});

test('Historique des erreurs : valeurs initiales / rectifiées, décisions Admin, empreintes', () => {
  let seq = 0;
  const e = (kind, payload) => ({ seq: ++seq, kind, at: new Date(2026, 11, 1, 8, seq).toISOString(), hash: `h${seq}`.padEnd(64, '0'), payload });
  const L = [
    e('morning', { date: '2026-12-01', pdv: 'PDV-01', by: 'a1', action: 'signal', motif: 'billet manquant', lignes: [{ label: 'Espèces', attendu: 200000, constate: 180000, ecart: -20000 }] }),
    e('txreq', { txId: 't1', date: '2026-12-01', pdv: 'PDV-01', by: 'a1', action: 'request', before: { m: 1000, f: 0, c: 50, st: 'envoye' }, text: 'Demande ... : montant erroné' }),
    e('txreq', { txId: 't1', date: '2026-12-01', pdv: 'PDV-01', by: 'admin', action: 'grant', reqSeq: 2, comment: 'ok' }),
    e('txreq', { txId: 't1', date: '2026-12-01', pdv: 'PDV-01', by: 'a1', action: 'used', before: { m: 1000, c: 50, st: 'envoye' }, after: { m: 1200, c: 50, st: 'envoye' } }),
    e('correction', { date: '2026-11-30', pdv: 'PDV-01', by: 'a1', text: 'solde MVola réel 713 000', montant: -5000 }),
    e('seal', { date: '2026-11-30', pdv: 'PDV-01', ecart: -20000, hash: 'x' }),
    e('seal', { date: '2026-11-29', pdv: 'PDV-01', ecart: 0, hash: 'y' }),
  ];
  const rows = errorRows(L, (x) => x);
  assert.equal(rows.length, 6); // le scellé sans écart n'est pas une erreur
  assert.ok(rows.every((r) => r.hash.length === 64));
  const rect = rows.find((r) => r.type === 'tx-rectif');
  assert.match(rect.avant, /montant : 1\u00a0000 Ar/);
  assert.match(rect.apres, /montant : 1\u00a0200 Ar/);
  assert.equal(rows.find((r) => r.type === 'tx-decision').decision, 'Autorisée par admin');
  assert.match(rows.find((r) => r.type === 'ecart-cloture').apres, /TSY AMPY/);
  assert.equal(rows.find((r) => r.type === 'signal').explication, 'billet manquant');
});

test('Clôture du soir : double trace Agent + Admin', () => {
  const L = [{ seq: 1, kind: 'adminclose', at: 'x', payload: { date: '2026-12-01', pdv: 'PDV-02', by: 'admin' } }];
  assert.equal(adminCloseIndex(L)['PDV-02']['2026-12-01'].payload.by, 'admin');
  assert.equal(adminCloseIndex(L)['PDV-01'], undefined);
});

test('Sceau v4 : le statut de la transaction est scellé', async () => {
  const d = emptyDay('2026-12-01');
  const t = { id: 'a', t: 'x', op: 'MVola', type: 'Transfert', service: '', m: 1, f: 0, c: 0, ref: '', by: 'a', st: 'envoye' };
  assert.notEqual(await sealHash(d, [t]), await sealHash(d, [{ ...t, st: 'echec' }]));
  assert.equal(await sealHash(d, [t], 3), await sealHash(d, [{ ...t, st: 'echec' }], 3)); // anciens sceaux inchangés
});

test('Version 1.8.0', () => assert.equal(APP_VERSION, '1.8.0'));
