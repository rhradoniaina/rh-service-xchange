// Grille tarifaire réelle (data/Tarifs_Mobile_Money_Madagascar_RH_Service.xlsx) et barème de commissions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readXlsx } from '../src/services/xlsx.js';
import { buildTarifs, feeFor, serviceCeiling, servicesFor } from '../src/services/tarifs.js';
import { autofillTx, commissionFor, ruleFor } from '../src/services/commissions.js';

const sheets = await readXlsx(await readFile(new URL('../data/Tarifs_Mobile_Money_Madagascar_RH_Service.xlsx', import.meta.url)));
const T = buildTarifs(sheets);

test('Le fichier Excel est lu : 3 opérateurs, tranches et services', () => {
  assert.deepEqual(Object.keys(T.operators).sort(), ['Airtel', 'MVola', 'Orange']);
  assert.deepEqual([T.operators.MVola.rows.length, T.operators.Orange.rows.length, T.operators.Airtel.rows.length], [29, 19, 33]);
  assert.equal(T.operators.Orange.services.length, 6);
  assert.deepEqual(servicesFor(T, 'MVola', 'Transfert').map((s) => s.label), ['Transfert MVola', 'Transfert Autres Opérateurs', 'Transfert Non-Abonné']);
  assert.deepEqual(servicesFor(T, 'Airtel', 'DÉPÔT').map((s) => s.label), ['Dépôt Proximité', 'Dépôt Distance', 'Banque -> AM']);
});

test('Une faute de frappe de tranche (5 001 au lieu de 50 001) est détectée et corrigée', () => {
  const bad = buildTarifs([{ name: 'MVola', rows: [['Min (Ar)', 'Max (Ar)', 'Retrait Cash Point'], [25001, 50000, 1300], [5001, 100000, 1900]] }]);
  assert.equal(bad.warnings.length, 1);
  assert.match(bad.warnings[0], /MVola.*ligne 3.*50 001/);
  assert.equal(bad.operators.MVola.rows[1].min, 50001);
  assert.equal(feeFor(T, 'MVola', 'retrait-cash-point', 30000).fee, 1300); // n'est plus capté par la ligne erronée
  assert.equal(feeFor(T, 'MVola', 'retrait-cash-point', 75000).fee, 1900);
  assert.equal(feeFor(T, 'Airtel', 'retrait-abonne', 45000).fee, 1300);
});

test('Frais par tranche, bornes incluses', () => {
  assert.equal(feeFor(T, 'MVola', 'retrait-cash-point', 1000).fee, 100);
  assert.equal(feeFor(T, 'MVola', 'retrait-cash-point', 1001).fee, 150);
  assert.equal(feeFor(T, 'MVola', 'transfert-mvola', 20000000).fee, 31300);
  assert.equal(feeFor(T, 'MVola', 'transfert-mvola-144', 20000000).fee, 31300); // ancienne clé USSD (registre d'avant la v1.7)
  assert.equal(feeFor(T, 'Orange', 'transfert-om-appli-50', 150000).fee, 950);
});

test('Case vide = non disponible ; montant hors grille ; opérateur sans grille', () => {
  assert.equal(feeFor(T, 'MVola', 'transfert-autres-operateurs', 6000000).status, 'indisponible');
  assert.equal(serviceCeiling(T, 'MVola', 'transfert-non-abonne'), 5000000);
  assert.equal(feeFor(T, 'MVola', 'retrait-dab-bred', 1000).status, 'indisponible');
  assert.equal(feeFor(T, 'MVola', 'retrait-cash-point', 25000000).status, 'hors-grille');
  assert.equal(feeFor(T, 'Speed', 'x', 1000).status, 'sans-grille');
});


test('Barème : la règle la plus précise l’emporte, avec plancher et plafond', () => {
  const rules = [
    { id: 'a', op: '*', type: '*', mode: 'fixe', value: 50 },
    { id: 'b', op: 'MVola', type: 'Retrait', mode: 'pct_frais', value: 40, min: 100, max: 5000 },
    { id: 'c', op: 'MVola', type: 'Retrait', service: 'retrait-cash-point', mode: 'pct_montant', value: 0.5 },
  ];
  assert.equal(ruleFor(rules, { op: 'MVola', type: 'Retrait', service: 'retrait-cash-point' }).id, 'c');
  assert.equal(ruleFor(rules, { op: 'MVola', type: 'Retrait', service: 'autre' }).id, 'b');
  assert.equal(ruleFor(rules, { op: 'Speed', type: 'Crédit' }).id, 'a');
  assert.equal(commissionFor(rules, { op: 'MVola', type: 'Retrait', service: 'autre', m: 75000, f: 1900 }, T).value, 760);
  assert.equal(commissionFor(rules, { op: 'MVola', type: 'Retrait', service: 'autre', m: 1000, f: 100 }, T).value, 100); // plancher
  assert.equal(commissionFor(rules, { op: 'MVola', type: 'Retrait', service: 'retrait-cash-point', m: 200000 }, T).value, 1000);
  assert.equal(commissionFor([], { op: 'MVola', type: 'Retrait', m: 5000 }, T).value, 0);
});

test('Registre : frais automatiques, commission manuelle conservée, recalcul', () => {
  const ctx = { tarifs: T, rules: [{ op: 'MVola', type: '*', mode: 'pct_frais', value: 50 }] };
  let t = { op: 'MVola', type: 'Retrait', service: '', m: 0, f: 0, c: 0 };
  t = autofillTx({ ...t, m: 75000 }, 'm', ctx);
  assert.equal(t.service, 'retrait-cash-point');
  assert.equal(t.f, 0); // v1.8 : aucun frais PDV sur un retrait (frais pris par l'opérateur)
  assert.equal(t.c, 950);
  t = autofillTx({ ...t, c: 1200 }, 'c', ctx);
  assert.equal(t.cManual, true);
  t = autofillTx({ ...t, m: 150000 }, 'm', ctx);
  assert.equal(t.f, 0); // toujours 0 pour un retrait, quel que soit le montant
  assert.equal(t.c, 1200); // la commission saisie à la main n'est pas écrasée
  t = autofillTx({ ...t, ctx: 'distance' }, 'ctx', ctx);
  assert.equal(t.ctx, 'proximite'); // un retrait se fait toujours à proximité
  const d = autofillTx({ op: 'MVola', type: 'DÉPÔT', m: 50000, f: 999 }, 'type', ctx);
  assert.equal(d.f, 0); // dépôt à proximité : sans frais
  const dd = autofillTx({ ...d, ctx: 'distance' }, 'ctx', ctx);
  assert.ok(dd.f > 0); // dépôt à distance : frais de transfert à distance
  const fd = autofillTx({ op: 'Orange', type: 'Fonds à déduire', m: 20000 }, 'type', ctx);
  assert.equal(fd.f, 0);
  const sp = autofillTx({ op: 'Speed', type: 'Transfert', m: 20000, f: 300 }, 'f', ctx);
  assert.deepEqual([sp.gridStatus, sp.f, sp.fManual], ['sans-grille', 300, true]); // opérateur sans grille : saisie libre
});
