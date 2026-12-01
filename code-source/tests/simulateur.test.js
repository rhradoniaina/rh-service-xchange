// Le simulateur doit reproduire EXACTEMENT les formules du fichier
// « Tarifs_Mobile_Money_Madagascar_RH_Service.xlsx », ligne par ligne.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readXlsx } from '../src/services/xlsx.js';
import { buildTarifs } from '../src/services/tarifs.js';
import { contextFee, simulate } from '../src/services/simulateur.js';

const sheets = await readXlsx(await readFile(new URL('../data/Tarifs_Mobile_Money_Madagascar_RH_Service.xlsx', import.meta.url)));
const T = buildTarifs(sheets);
const sheet = (n) => sheets.find((s) => s.name === n);
const col = (c) => c.charCodeAt(0) - 65;
const num = (v) => (typeof v === 'number' ? v : 0); // une case vide vaut 0 dans une formule Excel
/** Lignes de données (à partir de la ligne 4), avec les minimums corrigés par l'import. */
function lines(name, op) {
  const rows = sheet(name).rows.slice(3).filter((r) => typeof r[0] === 'number');
  return rows.map((r, i) => ({ r, next: rows[i + 1], last: i === rows.length - 1, max: T.operators[op].rows[i].max, min: T.operators[op].rows[i].min }));
}
// Frais totaux Maka Tsy Banga calculés par le simulateur (transfert + retrait).
const mtbFees = (op, amount, context) => { const s = simulate(T, { op, operation: 'mtb', amount, context }); assert.ok(s.ok, s.error); return s.frais; };

test('Le fichier : colonnes calculées non importées, références repérées, aucune faute de tranche', () => {
  assert.deepEqual(T.operators.MVola.roles, { transfer: 'transfert-mvola', appli: null, retrait: 'retrait-cash-point' });
  assert.deepEqual(T.operators.Orange.roles, { transfer: 'transfert-om', appli: 'transfert-om-appli-50', retrait: 'retrait-cash-point' });
  assert.deepEqual(T.operators.Airtel.roles, { transfer: 'transfert-abonnes', appli: null, retrait: 'retrait-abonne' });
  assert.ok(!T.operators.MVola.services.some((s) => /distance|maka/i.test(s.label)));
  assert.equal(T.warnings.length, 0); // la grille officielle v1.7 n'a plus les minimums « 5 001 » erronés
});

test('Feuille « Bornes Hautes (Simulateur) » : chaque ligne reproduite à l’Ariary près', () => {
  const OP = { MVola: 'MVola', 'Orange Money': 'Orange', Orange: 'Orange', 'Airtel Money': 'Airtel', Airtel: 'Airtel' };
  const rows = sheet('Bornes Hautes (Simulateur)').rows.filter((r) => typeof r[0] === 'number');
  assert.ok(rows.length >= 30);
  for (const r of rows) {
    const op = OP[r[1]], g = T.operators[op];
    const t = contextFee(T, op, g.roles.transfer, r[0], true);
    const mtb = simulate(T, { op, operation: 'mtb', amount: r[0], context: 'distance' });
    const got = [t.base, t.next ?? t.base, t.fee, mtb.frais - t.fee, mtb.frais];
    assert.deepEqual(got, r.slice(2, 7).map((v) => (typeof v === 'number' ? v : 0)), `${op} ${r[0]}`);
  }
});

test('MVola, chaque tranche : H = C×2, I = C + C(suivante), J = C + F, K = I + F', () => {
  for (const { r, next, last, min, max } of lines('MVola', 'MVola')) {
    const C = r[col('C')], F = num(r[col('F')]);
    const I = last ? C * 2 : C + next[col('C')];
    if (max - 1 > min) assert.equal(contextFee(T, 'MVola', 'transfert-mvola', max - 1, true).fee, C * 2, `H ${max}`);
    assert.equal(contextFee(T, 'MVola', 'transfert-mvola', max, true).fee, I, `I ${max}`);
    assert.equal(mtbFees('MVola', max, 'proximite'), C + F, `J ${max}`);
    assert.equal(mtbFees('MVola', max, 'distance'), I + F, `K ${max}`);
  }
});

test('Orange Money, chaque tranche : I = D + D(suivante), J = I + C ; option Appli −50 %', () => {
  for (const { r, next, last, max } of lines('Orange Money', 'Orange')) {
    const D = r[col('D')], C = num(r[col('C')]);
    const I = last ? D * 2 : D + next[col('D')];
    assert.equal(contextFee(T, 'Orange', 'transfert-om', max, true).fee, I, `I ${max}`);
    assert.equal(mtbFees('Orange', max, 'distance'), I + C, `J ${max}`);
  }
  assert.equal(simulate(T, { op: 'Orange', operation: 'transfert', amount: 15000, appli: true }).frais, 125); // Appli −50 % : 125 au lieu de 250
  assert.equal(simulate(T, { op: 'Orange', operation: 'transfert', amount: 15000, appli: true, context: 'distance' }).frais, 250);
  assert.equal(simulate(T, { op: 'Orange', operation: 'mtb', amount: 15000, appli: true }).frais, 125 + 550);
});

test('Airtel Money, chaque tranche : K = E + E(suivante), L = K + G si le retrait existe, sinon K', () => {
  for (const { r, next, last, max } of lines('Airtel Money', 'Airtel')) {
    const E = r[col('E')], G = r[col('G')];
    const K = last ? E * 2 : E + next[col('E')];
    assert.equal(contextFee(T, 'Airtel', 'transfert-abonnes', max, true).fee, K, `K ${max}`);
    assert.equal(mtbFees('Airtel', max, 'distance'), typeof G === 'number' ? K + G : K, `L ${max}`);
  }
});

test('Feuille « Bornes Hautes (Simulateur) » : chaque ligne est retrouvée', () => {
  const OP = { MVola: 'MVola', 'Orange Money': 'Orange', 'Airtel Money': 'Airtel' };
  const rows = sheet('Bornes Hautes (Simulateur)').rows.slice(3).filter((r) => typeof r[0] === 'number');
  assert.equal(rows.length, 34);
  for (const [amount, name, C, D, , F] of rows) {
    const op = OP[name];
    const t = contextFee(T, op, T.operators[op].roles.transfer, amount, true);
    assert.equal(t.base, C, `${name} ${amount} frais normal`);
    assert.equal(t.fee, C + D, `${name} ${amount} total transfert à distance`);
    assert.equal(mtbFees(op, amount, 'distance'), C + D + F, `${name} ${amount} total Maka Tsy Banga`);
  }
});

test('Contextes : dépôt gratuit à proximité ; distance milieu × 2 ; borne = actuelle + suivante', () => {
  const dp = simulate(T, { op: 'MVola', operation: 'depot', amount: 30000, context: 'proximite' });
  assert.equal(dp.frais, 0); assert.equal(dp.registry.type, 'DÉPÔT');
  const dd = simulate(T, { op: 'MVola', operation: 'depot', amount: 30000, context: 'distance' });
  assert.equal(dd.frais, 1000); assert.equal(dd.total, 31000); assert.deepEqual([dd.registry.type, dd.registry.ctx, dd.registry.f], ['DÉPÔT', 'distance', 1000]);
  const db = simulate(T, { op: 'MVola', operation: 'depot', amount: 50000, context: 'distance' });
  assert.equal(db.frais, 500 + 1000); assert.equal(db.rule, 'distance-borne');
  const last = contextFee(T, 'MVola', 'transfert-mvola', 20000000, true);
  assert.equal(last.fee, 31300 * 2); assert.equal(last.rule, 'distance-borne-derniere');
});

test('Maka Tsy Banga : capital envoyé = net + frais de retrait ; injection au registre', () => {
  const s = simulate(T, { op: 'MVola', operation: 'mtb', amount: 100000, context: 'proximite' });
  assert.equal(s.envoye, 101900); // 100 000 + retrait 1 900
  assert.equal(s.frais, 1000 + 1900);
  assert.equal(s.total, 102900);
  assert.deepEqual([s.registry.type, s.registry.m, s.registry.f], ['Transfert', 101900, 1000]); // espèces perçues = m + f
  const d = simulate(T, { op: 'MVola', operation: 'mtb', amount: 100000, context: 'distance' });
  assert.equal(d.frais, 1000 + 1900 + 1900); // C + C(suivante) + F
  assert.equal(d.total, 100000 + 4800);
});

test('Retrait, transfert spécial, indisponible et hors grille', () => {
  const r = simulate(T, { op: 'MVola', operation: 'retrait', amount: 75000, service: 'retrait-dab-bred' });
  assert.deepEqual([r.frais, r.registry.type], [1900, 'Retrait']);
  assert.match(simulate(T, { op: 'MVola', operation: 'retrait', amount: 900, service: 'retrait-dab-bred' }).error, /non disponible/);
  assert.match(simulate(T, { op: 'MVola', operation: 'transfert', amount: 25000000 }).error, /hors de la grille/);
  assert.equal(simulate(T, { op: 'Airtel', operation: 'transfert', amount: 300000, service: 'am-banque' }).frais, 3375);
});

test('Enveloppe fixe : le montant trouvé est le plus grand possible (comparaison exhaustive)', async () => {
  const { solveEnvelope } = await import('../src/services/simulateur.js');
  // Recherche exhaustive : on descend depuis l'enveloppe jusqu'au premier montant dont le coût tient dedans.
  const brute = (input, E) => { for (let m = E; m >= 1; m--) { const s = simulate(T, { ...input, amount: m }); if (s.ok && s.total <= E) return m; } return null; };
  const cases = [
    [{ op: 'MVola', operation: 'transfert', context: 'proximite' }, [1000, 5070, 10149, 50500, 101000, 253000]],
    [{ op: 'MVola', operation: 'transfert', context: 'distance' }, [5140, 10300, 51000, 51500, 100500, 101900]],
    [{ op: 'MVola', operation: 'depot', context: 'distance' }, [20500, 25500, 50999, 51500]],
    [{ op: 'Orange', operation: 'mtb', context: 'proximite' }, [10000, 52000, 103000]],
    [{ op: 'Airtel', operation: 'mtb', context: 'distance' }, [21000, 31800, 61000]],
    [{ op: 'MVola', operation: 'retrait', service: 'retrait-cash-point' }, [1100, 5150, 76900, 101900]],
  ];
  for (const [input, envs] of cases) for (const E of envs) {
    const r = solveEnvelope(T, input, E);
    const b = brute(input, E);
    assert.equal(r.ok ? r.m : null, b, `${JSON.stringify(input)} E=${E}`);
    if (r.ok) { assert.ok(r.sim.total <= E); assert.equal(r.reste, E - r.sim.total); }
  }
});

test('Retrait sur solde disponible ; dépôt à proximité = toute l’enveloppe', async () => {
  const { solveEnvelope } = await import('../src/services/simulateur.js');
  const r = solveEnvelope(T, { op: 'MVola', operation: 'retrait', service: 'retrait-cash-point' }, 101900);
  assert.deepEqual([r.m, r.sim.frais, r.reste], [100000, 1900, 0]); // solde 101 900 → 100 000 en espèces
  const d = solveEnvelope(T, { op: 'MVola', operation: 'depot', context: 'proximite' }, 37500);
  assert.deepEqual([d.m, d.reste], [37500, 0]);
  assert.equal(solveEnvelope(T, { op: 'MVola', operation: 'transfert' }, 50).ok, false);
});
