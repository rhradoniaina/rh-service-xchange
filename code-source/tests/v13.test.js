// v1.3 : pages HTML séparées, matricule, verrouillage de la fiche, messagerie collaborative.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assignMissingMatricules, nextMatricule } from '../src/services/matricule.js';
import { peerOf, threadWith, unreadByPeer } from '../src/store/selectors.js';
import { PAGE_FILES, homeOf, pageHref } from '../src/pages.config.js';
import { SETUP_FILE } from '../scripts/setup.config.mjs';
import { ADMIN_EDITABLE_FIELDS, NAV, PROFILE_FIELDS, SELF_EDITABLE_FIELDS } from '../src/constants.js';

test('Matricule : MAT-AAAA-NNNN, unique et continu par année', () => {
  assert.equal(nextMatricule({}, 2026), 'MAT-2026-0001');
  const users = { a: { matricule: 'MAT-2026-0001' }, b: { matricule: 'MAT-2026-0007' }, c: { matricule: 'MAT-2025-0042' } };
  assert.equal(nextMatricule(users, 2026), 'MAT-2026-0008');
  assert.equal(nextMatricule(users, 2025), 'MAT-2025-0043');
});

test('Comptes d’avant la v1.3 : matricules attribués dans l’ordre d’inscription, sans toucher aux existants', () => {
  const users = {
    adm: { id: 'adm', role: 'admin' },
    x: { id: 'x', role: 'collab', createdAt: '2026-03-02T10:00:00Z' },
    y: { id: 'y', role: 'collab', createdAt: '2026-01-05T10:00:00Z' },
    z: { id: 'z', role: 'collab', createdAt: '2026-02-01T10:00:00Z', matricule: 'MAT-2026-0001' },
  };
  const out = assignMissingMatricules(users);
  assert.deepEqual(out.map((u) => [u.id, u.matricule]), [['y', 'MAT-2026-0002'], ['x', 'MAT-2026-0003']]);
  assert.equal(assignMissingMatricules({ ...users, x: out[1], y: out[0] }).length, 0);
});

test('Fiche : le collaborateur ne modifie que ses téléphones, le reste est réservé à l’Admin', () => {
  assert.deepEqual(SELF_EDITABLE_FIELDS, ['tel1', 'tel2', 'urgence']);
  for (const k of ['nom', 'cin', 'cinDate', 'pere', 'mere', 'adresse', 'naissance', 'situation']) assert.ok(ADMIN_EDITABLE_FIELDS.includes(k), k);
  assert.equal(ADMIN_EDITABLE_FIELDS.length + SELF_EDITABLE_FIELDS.length, PROFILE_FIELDS.length);
});

test('Messagerie : conversations privées entre collaborateurs, fils avec le gérant, annonces', () => {
  const users = { adm: { id: 'adm', role: 'admin' }, a: { id: 'a', role: 'collab' }, b: { id: 'b', role: 'collab' }, c: { id: 'c', role: 'collab' } };
  const m = [
    { id: '1', from: 'a', to: 'b', body: 'salut' },
    { id: '2', from: 'b', to: 'a', body: 'ok' },
    { id: '3', from: 'a', to: 'admin', body: 'question' },
    { id: '4', from: 'adm', to: 'a', body: 'réponse' },
    { id: '5', from: 'adm', to: 'all', body: 'annonce' },
    { id: '6', from: 'c', to: 'b', body: 'autre' },
  ];
  assert.deepEqual(threadWith(m, users.a, 'b', users).map((x) => x.id), ['1', '2']);
  assert.deepEqual(threadWith(m, users.a, 'admin', users).map((x) => x.id), ['3', '4']);
  assert.deepEqual(threadWith(m, users.adm, 'a', users).map((x) => x.id), ['3', '4']); // le gérant ne voit pas a ⇄ b
  assert.deepEqual(threadWith(m, users.c, 'all', users).map((x) => x.id), ['5']);
  assert.equal(threadWith(m, users.c, 'a', users).length, 0); // c ne voit pas a ⇄ b
  assert.equal(peerOf(m[3], users.a, users), 'admin');
  assert.deepEqual(unreadByPeer(m, { b: { 1: 'x' } }, users.b, users), { all: 1, c: 1 }); // a → b déjà lu
});

test('Plan des pages : un fichier par vue, installation sur une page au nom masqué', () => {
  const files = Object.values(PAGE_FILES).map(([f]) => f);
  assert.equal(new Set(files).size, files.length);
  assert.equal(pageHref('login'), 'index.html');
  assert.ok(!Object.keys(PAGE_FILES).includes('setup')); // jamais dans le code de l'application
  assert.ok(!/^(setup|admin|install)/i.test(SETUP_FILE) && /\d/.test(SETUP_FILE));
  for (const n of NAV) assert.ok(PAGE_FILES[n.key], `page manquante : ${n.key}`);
  assert.ok(!NAV.some((n) => n.key === 'setup'));
  // Simulateur : menu des agents uniquement ; Tarifs & Commissions : Administrateur uniquement.
  assert.equal(NAV.find((n) => n.key === 'simulateur').roles, 'c');
  assert.equal(NAV.find((n) => n.key === 'tarifs').roles, 'a');
  assert.equal(pageHref('simulateur'), 'simulateur.html');
  assert.equal(homeOf({ role: 'collab' }), 'virtuels');
  assert.equal(homeOf({ role: 'admin' }), 'supervision');
});

test('Construction : chaque page HTML charge le code partagé et déclare sa vue', () => {
  const out = mkdtempSync(join(tmpdir(), 'rhx-'));
  execFileSync(process.execPath, ['scripts/build.mjs', '--out', out], { stdio: 'pipe' });
  const html = readdirSync(out).filter((f) => f.endsWith('.html')).sort();
  const all = { ...PAGE_FILES, setup: [SETUP_FILE] };
  assert.deepEqual(html, Object.values(all).map(([f]) => f).sort());
  for (const [key, [file]] of Object.entries(all)) {
    const s = readFileSync(join(out, file), 'utf8');
    assert.match(s, new RegExp(`<body data-page="${key}">`));
    assert.match(s, /<script src="assets\/rhx\.js\?v=/);
    assert.match(s, /Content-Security-Policy/);
  }
  assert.ok(!readFileSync(join(out, 'index.html'), 'utf8').includes(SETUP_FILE)); // aucun lien vers l'installation
  assert.ok(readdirSync(join(out, 'assets')).includes('rhx.js'));
  assert.ok(!readFileSync(join(out, 'assets/rhx.js'), 'utf8').includes(SETUP_FILE)); // nom absent du code
});
