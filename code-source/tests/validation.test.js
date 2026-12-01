// Fiche collaborateur : formats stricts et cohérence.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mask, isValidDate, normalizePhone, phoneTaken, validatePassword, validateProfile } from '../src/utils/validation.js';

const ok = {
  nom: 'Rakoto Jean', naissance: '12-03-1995', situation: 'Marié(e)', tel1: '034 12 345 67', tel2: '032 12 345 67',
  cin: '101 234 567 890', cinDate: '05-06-2014', pere: 'Rakoto Paul', mere: 'Rasoa Marie', urgence: '033 12 345 67', adresse: 'Lot II A 45',
};

test('Une fiche complète et cohérente est acceptée', () => assert.deepEqual(validateProfile(ok), {}));

test('Masques : CIN XXX XXX XXX XXX, date JJ-MM-AAAA, téléphone, +261', () => {
  assert.equal(mask('cin', '1012345678901234'), '101 234 567 890');
  assert.equal(mask('date', '12031995'), '12-03-1995');
  assert.equal(mask('tel', '0341234567'), '034 12 345 67');
  assert.equal(mask('tel', '+261 34 12 345 67'), '034 12 345 67');
  assert.equal(normalizePhone('+261341234567'), '0341234567');
});

test('Dates impossibles ou futures refusées', () => {
  assert.equal(isValidDate('31-02-1995'), false);
  assert.equal(isValidDate('01-01-2999'), false);
  assert.equal(isValidDate('1995-03-12'), false);
  assert.ok(validateProfile({ ...ok, naissance: '31-02-1995' }).naissance);
});

test('CIN mal formé, téléphone incomplet, situation manquante', () => {
  const e = validateProfile({ ...ok, cin: '101 234 567 89', tel1: '034 12 345 6', situation: '' });
  assert.ok(e.cin && e.tel1 && e.situation);
});

test('Cohérence : âge minimum, CIN délivré après la naissance, numéro de secours différent', () => {
  const y = new Date().getFullYear() - 5;
  assert.ok(validateProfile({ ...ok, naissance: `01-01-${y}` }).naissance);
  assert.ok(validateProfile({ ...ok, cinDate: '01-01-1990' }).cinDate);
  assert.ok(validateProfile({ ...ok, tel2: ok.tel1 }).tel2);
});

test('Le numéro principal (identifiant) est unique', () => {
  const users = { a: { id: 'a', tel1: '034 12 345 67' } };
  assert.equal(phoneTaken(users, '+261 34 12 345 67'), true);
  assert.equal(phoneTaken(users, '034 12 345 67', 'a'), false);
});

test('Mot de passe : 6 caractères et confirmation identique', () => {
  assert.ok(validatePassword('12345', '12345').pw1);
  assert.ok(validatePassword('123456', '123457').pw2);
  assert.deepEqual(validatePassword('123456', '123456'), {});
});
