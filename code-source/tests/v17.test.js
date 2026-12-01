// v1.7 : compte du matin (dispatch / VALIDER / SIGNALER / déverrouillage), VÉRIFIER,
// registre 9 colonnes, nettoyage USSD, capital tout inclus.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { morningIndex, morningOf, compareMorning, morningChanged, checkSnapshot } from '../src/services/morning.js';
import { cleanLabel, normTarifs } from '../src/services/tarifs.js';
import { solveEnvelope, simulate } from '../src/services/simulateur.js';
import { computeAll, emptyDay, normSide, normTx } from '../src/services/calc.js';
import { ACTIVITY_ACTIONS } from '../src/services/activity.js';
import { APP_VERSION } from '../src/constants.js';

const T = JSON.parse(readFileSync(new URL('../src/data/tarifs.json', import.meta.url)));
let seq = 0;
const e = (kind, payload) => ({ seq: ++seq, kind, at: new Date(2026, 10, 30, 7, seq).toISOString(), payload });

test('Version 1.8.0', () => assert.equal(APP_VERSION, '1.8.0'));

test('Compte du matin : dispatch → validation (verrouillé) → demande → déverrouillage → revalidation', () => {
  seq = 0;
  const o = normSide({ b: { 20000: 10 }, v: { mvola: 500000 } });
  const L = [
    e('dispatch', { date: '2026-11-30', pdv: 'PDV-01', by: 'admin', o, total: 700000 }),
    e('morning', { date: '2026-11-30', pdv: 'PDV-01', by: 'a1', action: 'signal', posteLabel: 'Espèces', attendu: 200000, montant: 180000, motif: 'manque 1 billet' }),
    e('morning', { date: '2026-11-30', pdv: 'PDV-01', by: 'a1', action: 'validate', total: 680000 }),
  ];
  let st = morningOf(morningIndex(L), 'PDV-01', '2026-11-30');
  assert.equal(st.locked, true);
  assert.equal(st.dispatch.payload.total, 700000);
  assert.equal(st.signals.length, 1);
  assert.equal(st.validated.payload.total, 680000);

  // Une demande sans verrou n'est pas « en attente » ; avec verrou, elle l'est.
  L.push(e('morning', { date: '2026-11-30', pdv: 'PDV-01', by: 'a1', action: 'unlock-request', motif: 'solde MVola mal recopié' }));
  st = morningOf(morningIndex(L), 'PDV-01', '2026-11-30');
  assert.equal(st.pendingRequest.payload.motif, 'solde MVola mal recopié');

  L.push(e('morning', { date: '2026-11-30', pdv: 'PDV-01', by: 'admin', action: 'unlock' }));
  st = morningOf(morningIndex(L), 'PDV-01', '2026-11-30');
  assert.equal(st.locked, false);
  assert.equal(st.validated, null);
  assert.equal(st.pendingRequest, null);
  assert.equal(st.lastValidated.payload.total, 680000);

  L.push(e('morning', { date: '2026-11-30', pdv: 'PDV-01', by: 'a1', action: 'validate', total: 700000 }));
  st = morningOf(morningIndex(L), 'PDV-01', '2026-11-30');
  assert.equal(st.locked, true);
  // Autre PDV / autre date : état vierge.
  assert.equal(morningOf(morningIndex(L), 'PDV-02', '2026-11-30').locked, false);
  assert.equal(morningOf(morningIndex(L), 'PDV-01', '2026-11-29').dispatch, null);
});

test('Comparaison dispatch / compté et détection de modification du matin', () => {
  const d = { b: { 20000: 10 }, v: { mvola: 500000 }, ded: [{ id: 'x', n: 'Rabe', m: 50000 }] };
  const s = { b: { 20000: 9 }, v: { mvola: 500000 }, ded: [{ id: 'x', n: 'Rabe', m: 50000 }] };
  const c = compareMorning(d, s);
  assert.equal(c.same, false);
  assert.equal(c.rows.find((r) => r.key === 'esp').diff, -20000);
  assert.equal(c.rows.find((r) => r.key === 'mvola').diff, 0);
  assert.equal(c.total.d, 650000);
  assert.equal(c.total.diff, -20000);
  assert.equal(compareMorning(d, d).same, true);
  assert.equal(morningChanged(d, d), false);
  assert.equal(morningChanged(d, s), true);
  assert.equal(morningChanged(d, { ...d, v: { mvola: 500001 } }), true);
  assert.equal(morningChanged(d, { ...d, ded: [{ id: 'y', n: 'Rabe', m: 50000 }] }), false); // l'identifiant de ligne ne compte pas
});

test('VÉRIFIER : théorique = matin + commission − dépenses − retrait ; écart = écart de contrôle', () => {
  const day = emptyDay('2026-11-30');
  day.o = normSide({ b: { 20000: 50 }, v: { mvola: 1000000 } }); // 2 000 000
  day.c = normSide({ b: { 20000: 40 }, v: { mvola: 1210000 } }); // 2 010 000
  day.dep = [{ l: 'fako', m: 2000 }];
  day.retrait = 0;
  const tx = [{ m: 100000, f: 1000, c: 500 }, { m: 50000, f: 600, c: 0 }];
  const r = computeAll({ '2026-11-30': day }, { '2026-11-30': tx }, { depart: 0 })['2026-11-30'];
  const s = checkSnapshot(r);
  assert.equal(s.matin, 2000000);
  assert.equal(s.theo, 2000000 + 2100 - 2000);
  assert.equal(s.reel, 2010000);
  assert.equal(s.ecart, r.ecart);
  assert.equal(s.esp, 800000);
  assert.equal(s.nb, 40);
});

test('USSD : aucune syntaxe #144# dans les libellés, clés inchangées', () => {
  assert.equal(cleanLabel('Transfert MVola (#144#)'), 'Transfert MVola');
  assert.equal(cleanLabel('Transfert OM ( #144# )'), 'Transfert OM');
  assert.equal(cleanLabel('Retrait *111# rapide'), 'Retrait rapide');
  assert.equal(cleanLabel('Transfert OM (Appli -50%)'), 'Transfert OM (Appli -50%)');
  const json = JSON.stringify(T);
  for (const g of Object.values(T.operators)) for (const s of g.services) assert.doesNotMatch(s.label, /#\d+#|\*\d+#/);
  assert.doesNotMatch(json, /#144#|-144"/);
  // Grille enregistrée par une version précédente (clé et libellé USSD) : nettoyée à la lecture.
  const ren = (k) => (k === 'transfert-mvola' ? 'transfert-mvola-144' : k);
  const g = T.operators.MVola;
  const old = { operators: { MVola: { ...g, roles: { ...g.roles, transfer: 'transfert-mvola-144' }, services: g.services.map((s) => (s.key === 'transfert-mvola' ? { ...s, key: ren(s.key), label: 'Transfert MVola (#144#)' } : s)), rows: g.rows.map((r) => ({ ...r, values: Object.fromEntries(Object.entries(r.values).map(([k, v]) => [ren(k), v])) })) } } };
  const fixed = normTarifs(old).operators.MVola;
  assert.equal(fixed.services[0].label, 'Transfert MVola');
  assert.equal(fixed.services[0].key, 'transfert-mvola');
  assert.equal(fixed.roles.transfer, 'transfert-mvola');
  assert.deepEqual(fixed.rows, g.rows);
  // Le simulateur n'affiche plus de code USSD.
  const sim = simulate(T, { op: 'MVola', operation: 'transfert', amount: 50000 });
  assert.ok(sim.ok);
  for (const l of sim.lines) assert.doesNotMatch(l.label, /#\d+#/);
});

test('Capital tout inclus : M + F = capital (exact), sinon reste minimal', () => {
  for (const op of ['MVola', 'Orange', 'Airtel']) {
    for (const E of [10000, 50000, 100000, 250000, 1000000]) {
      for (const operation of ['transfert', 'retrait', 'mtb']) {
        const input = { op, operation, context: 'proximite' };
        const r = solveEnvelope(T, input, E);
        if (!r.ok) continue;
        assert.equal(r.m + r.sim.frais + r.reste, E, `${op} ${operation} ${E}`);
        assert.equal(r.exact, r.reste === 0);
        assert.ok(r.reste >= 0);
        if (operation !== 'mtb') assert.equal(r.sim.registry.m, r.m); // montant net injecté dans MONTANT
      }
    }
  }
  // Exemple : 100 000 Ar de capital, transfert MVola à proximité → net + frais = 100 000 exactement.
  const x = solveEnvelope(T, { op: 'MVola', operation: 'transfert', context: 'proximite' }, 100000);
  assert.equal(x.exact, true);
  assert.equal(x.m + x.sim.frais, 100000);
});

test('Journal d’activité : nouveaux événements suivis', () => {
  for (const k of ['matin-dispatch', 'matin-validation', 'matin-signalement', 'matin-demande', 'matin-deverrouillage', 'controle', 'message', 'tx-injection']) assert.ok(ACTIVITY_ACTIONS[k], k);
});

test('Registre : 11 colonnes dans l’ordre exact du cahier des charges', () => {
  const src = readFileSync(new URL('../src/components/registres/TransactionTable.jsx', import.meta.url), 'utf8');
  const cols = JSON.parse(src.match(/export const COLUMNS = (\[[^\]]+\])/)[1].replace(/'/g, '"'));
  assert.deepEqual(cols, ['Date & heure', 'Opérateur', 'Numéro', 'Type de transaction', 'Cible / destinataire', 'Modalité d’exécution', 'Montant (MGA)', 'Frais (auto)', 'Commission (manuel / barème)', 'Références (Trans ID)', 'Saisi par / remarque']);
});

test('Écart résiduel : LE COMPTE EST BON / TSY AMPY / Miohatra, sans signe', async () => {
  const { ecartLabel } = await import('../src/services/calc.js');
  assert.equal(ecartLabel(0).text, 'LE COMPTE EST BON');
  assert.equal(ecartLabel(0).tone, 'bon');
  assert.equal(ecartLabel(-20000).text.replace(/\s/g, ' '), 'TSY AMPY 20 000 Ar');
  assert.equal(ecartLabel(-20000).tone, 'tsyampy');
  assert.equal(ecartLabel(20000).text.replace(/\s/g, ' '), 'Miohatra 20 000 Ar');
  assert.equal(ecartLabel(20000).tone, 'miohatra');
  assert.doesNotMatch(ecartLabel(-5).text + ecartLabel(5).text, /[−+-]\s?\d/);
});

test('Frais à distance : la part opérateur est isolée, la caisse tombe juste', async () => {
  const { autofillTx } = await import('../src/services/commissions.js');
  // Transfert MVola à distance de 50 000 Ar (milieu de tranche) : le client paie 2 × X,
  // l'opérateur prélève X sur le compte de l'agent, le PDV garde X.
  const t = autofillTx({ id: 'a', date: '2026-11-30', op: 'MVola', type: 'Transfert', ctx: 'distance', service: '', m: 49000, f: 0, c: 0 }, 'm', { tarifs: T, rules: [] });
  const X = simulate(T, { op: 'MVola', operation: 'transfert', context: 'proximite', amount: 49000 }).frais;
  assert.equal(t.f, 2 * X);
  assert.equal(t.fOp, X);
  const day = emptyDay('2026-11-30');
  day.o = normSide({ b: { 20000: 10 }, v: { mvola: 1000000 } });
  // Soir : espèces + 49 000 + 2X ; MVola − (49 000 + X).
  day.c = normSide({ b: { 20000: 10, 100: (49000 + 2 * X) / 100 }, v: { mvola: 1000000 - 49000 - X } });
  const r = computeAll({ '2026-11-30': day }, { '2026-11-30': [normTx(t)] }, { depart: 0 })['2026-11-30'];
  assert.equal(r.ecartCaisse, X);
  assert.equal(r.tx.fOp, X);
  assert.equal(r.tx.fPdv, X);
  assert.equal(r.residuel, 0); // LE COMPTE EST BON
  // À proximité : aucune part isolée.
  const p = autofillTx({ ...t, ctx: 'proximite' }, 'ctx', { tarifs: T, rules: [] });
  assert.equal(p.fOp, 0);
  // Simulateur : l'injection à distance porte la part opérateur.
  assert.equal(simulate(T, { op: 'MVola', operation: 'transfert', context: 'distance', amount: 49000 }).registry.fOp, X);
});

test('Logo : brand.js identique au fichier SVG, favicon et icônes PWA présents', async () => {
  const { LOGO_SVG } = await import('../src/brand.js');
  assert.equal(LOGO_SVG, readFileSync(new URL('../public/media/logos/rhservice-xchange-logo.svg', import.meta.url), 'utf8').trim());
  assert.match(readFileSync(new URL('../public/favicon.svg', import.meta.url), 'utf8'), /RH<\/text>/);
  const man = JSON.parse(readFileSync(new URL('../public/manifest.webmanifest', import.meta.url), 'utf8'));
  assert.ok(man.icons.some((i) => i.type === 'image/svg+xml'));
  assert.ok(man.icons.some((i) => i.purpose === 'maskable'));
});
