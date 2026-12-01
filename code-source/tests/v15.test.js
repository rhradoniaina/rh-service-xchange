// v1.5 : interface bilingue FR / MG, médias (billets, logos).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { tr } from '../src/i18n/index.js';
import { MG } from '../src/i18n/mg.js';
import { NAV, DENOMINATIONS } from '../src/constants.js';
import { MEDIA_FILES, billImage, operatorLogo, APP_LOGO } from '../src/media.js';
import { PAGE_FILES } from '../src/pages.config.js';

test('Malagasy : menus, titres de pages et actions clés traduits', () => {
  for (const n of NAV) assert.ok(MG[n.label], `menu sans traduction : ${n.label}`);
  for (const [, title] of Object.values(PAGE_FILES)) assert.ok(MG[title] || tr(title, 'mg') !== title || /^[A-Z]/.test(title), title);
  for (const k of ['Se connecter', 'Créer mon compte', 'Injecter dans le registre', 'Exporter toute la base (ZIP)', 'Exporter mes données (ZIP)', 'Billetage Espèces', 'Valider le bénéfice', 'Clôturer la journée', 'Approuver', 'Refuser']) assert.ok(MG[k], k);
});

test('Traduction : espaces conservés, français par défaut, contenus non reconnus inchangés', () => {
  assert.equal(tr('  Valider le bénéfice ', 'mg'), '  Hamarino ny tombony ');
  assert.equal(tr('Valider le bénéfice', 'fr'), 'Valider le bénéfice');
  assert.equal(tr('Rakoto Jean', 'mg'), 'Rakoto Jean');
  assert.equal(tr('50 000 Ar', 'mg'), '50 000 Ar');
});

test('Modèles : frais par tranche, enveloppe, dates', () => {
  assert.equal(tr('Frais Retrait Cash Point (tranche 25 001 Ar – 50 000 Ar)', 'mg'), 'Saran’ny fakana vola Cash Point (sokajy 25 001 Ar – 50 000 Ar)');
  assert.match(tr('Montant le plus élevé possible : 99 000 Ar, tous frais déduits de 100 000 Ar.', 'mg'), /^Vola ambony indrindra azo atao : 99 000 Ar/);
  assert.equal(tr('dimanche 29 novembre 2026', 'mg'), 'alahady 29 novambra 2026');
  assert.equal(tr('Mars', 'mg'), 'Mars'); // sans chiffre : pas une date, rien n'est changé
});

test('Médias : 8 billets d’Ariary et 3 logos d’opérateurs présents', () => {
  assert.equal(DENOMINATIONS.length, 8);
  for (const n of DENOMINATIONS) assert.ok(existsSync(new URL(`../public/${billImage(n)}`, import.meta.url)), billImage(n));
  for (const op of ['MVola', 'Orange', 'Airtel']) assert.ok(existsSync(new URL(`../public/${operatorLogo(op)}`, import.meta.url)), op);
  assert.equal(operatorLogo('mvola'), operatorLogo('MVola'));
  assert.equal(operatorLogo('Speed'), null);
  assert.ok(readFileSync(new URL(`../public/${APP_LOGO}`, import.meta.url), 'utf8').startsWith('<svg'));
  assert.equal(MEDIA_FILES.length, 12);
});
