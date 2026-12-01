// Mots de passe hachés et journal inaltérable.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, sha256Hex, verifyPassword } from '../src/utils/crypto.js';
import { verifyLedger } from '../src/services/ledger.js';
import { fmt, fmtSigned, parseAmount } from '../src/utils/format.js';

test('Mot de passe : jamais en clair, vérification correcte', async () => {
  const h = await hashPassword('secret1', undefined, 1000);
  assert.ok(!JSON.stringify(h).includes('secret1'));
  assert.equal(await verifyPassword('secret1', h), true);
  assert.equal(await verifyPassword('secret2', h), false);
});

async function chain(n) {
  const out = [];
  let prev = 'RHX-GENESIS';
  for (let seq = 1; seq <= n; seq++) {
    const kind = 'msg', at = `2026-01-01T08:0${seq}:00.000Z`, payload = { body: `message ${seq}` };
    const hash = await sha256Hex(`${prev}|${seq}|${kind}|${at}|${JSON.stringify(payload)}`);
    out.push({ seq, kind, at, payload, prev, hash });
    prev = hash;
  }
  return out;
}

test('Journal : une chaîne intacte est validée', async () => {
  assert.deepEqual(await verifyLedger(await chain(5)), { ok: true, count: 5, brokenAt: null });
});

test('Journal : un message modifié après coup est détecté', async () => {
  const c = await chain(5);
  c[2] = { ...c[2], payload: { body: 'texte falsifié' } };
  assert.equal((await verifyLedger(c)).brokenAt, 3);
});

test('Journal : un message supprimé est détecté', async () => {
  const c = await chain(5);
  c.splice(1, 1);
  assert.equal((await verifyLedger(c)).ok, false);
});

test('Montants en Ariary : lecture et affichage', () => {
  assert.equal(parseAmount('22637+3775'), 26412);
  assert.equal(parseAmount('1 250 000'), 1250000);
  assert.equal(fmt(1250000).replace(/\s/g, ' '), '1 250 000 Ar');
  assert.equal(fmtSigned(-500).replace(/\s/g, ' '), '−500 Ar');
});
