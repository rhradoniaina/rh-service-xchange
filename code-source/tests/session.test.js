// Connexion mémorisée 15 jours dans le navigateur.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REMEMBER_DAYS, makeRemember, readRemember, rememberValid, writeRemember } from '../src/services/session.js';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m }; };
const DAY = 864e5;
const agent = { id: 'a1', role: 'collab', statut: 'valide', pwd: { salt: 'S1', hash: 'H1' } };

test('15 jours exactement, puis expiration', () => {
  assert.equal(REMEMBER_DAYS, 15);
  const t0 = Date.UTC(2026, 10, 30, 10);
  const r = makeRemember(agent, t0);
  assert.equal(r.exp - t0, 15 * DAY);
  const users = { a1: agent };
  assert.equal(rememberValid(r, users, t0 + 14 * DAY), true);
  assert.equal(rememberValid(r, users, t0 + 15 * DAY - 1), true);
  assert.equal(rememberValid(r, users, t0 + 15 * DAY), false);
});

test('Mot de passe changé, compte désactivé ou supprimé : la mémorisation tombe', () => {
  const r = makeRemember(agent);
  assert.equal(rememberValid(r, { a1: { ...agent, pwd: { salt: 'S2', hash: 'H2' } } }), false);
  assert.equal(rememberValid(r, { a1: { ...agent, statut: 'desactive' } }), false);
  assert.equal(rememberValid(r, { a1: { ...agent, statut: 'attente' } }), false);
  assert.equal(rememberValid(r, {}), false);
  assert.equal(rememberValid(makeRemember({ id: 'ad', role: 'admin', pwd: { salt: 'X' } }), { ad: { id: 'ad', role: 'admin', pwd: { salt: 'X' } } }), true);
});

test('Stockage : aucun mot de passe ni empreinte, effacement à la déconnexion', () => {
  const s = mem();
  writeRemember(makeRemember(agent), s);
  const raw = [...s.m.values()].join('');
  assert.doesNotMatch(raw, /H1/);
  assert.equal(readRemember(s).uid, 'a1');
  writeRemember(null, s);
  assert.equal(readRemember(s), null);
  s.setItem('rhx_remember_v1', '{cassé');
  assert.equal(readRemember(s), null);
});
