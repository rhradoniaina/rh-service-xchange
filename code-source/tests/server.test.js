// Serveur local Python (serveur/rhx_server.py) : base partagée, anti-coupure, règles d'intégrité.
// Ignoré automatiquement si Python 3 n'est pas installé sur la machine de test.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

// RHX_SERVER_BIN=chemin/vers/RH-SERVICE-XCHANGE : mêmes tests sur le serveur Go de l'application Windows.
const BIN = process.env.RHX_SERVER_BIN;
const PY = BIN ? null : ['python3', 'python', 'py'].find((c) => spawnSync(c, ['--version']).status === 0);
const skip = !BIN && !PY && 'Python 3 absent';
const SERVER = new URL('../serveur/rhx_server.py', import.meta.url).pathname;
const port = 18000 + Math.floor(Math.random() * 2000);
const base = `http://127.0.0.1:${port}`;
const dataDir = mkdtempSync(join(tmpdir(), 'rhxdata-'));
const www = mkdtempSync(join(tmpdir(), 'rhxwww-'));
writeFileSync(join(www, 'index.html'), '<!DOCTYPE html><title>ok</title>');
let proc;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function start() {
  proc = BIN
    ? spawn(BIN, ['--port', String(port), '--data', dataDir, '--www', www, '--no-open', '--console=false'], { stdio: 'ignore' })
    : spawn(PY, [SERVER, '--port', String(port), '--data', dataDir, '--www', www], { stdio: 'ignore' });
  for (let i = 0; i < 50; i++) { try { if ((await fetch(`${base}/api/health`)).ok) return; } catch { /* démarrage */ } await sleep(100); }
  throw new Error('serveur non démarré');
}
const stop = () => new Promise((r) => { proc.once('exit', r); proc.kill('SIGKILL'); }); // coupure brutale
const get = (p) => fetch(base + p).then(async (r) => ({ status: r.status, body: await r.json() }));
const post = (p, b) => fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }).then(async (r) => ({ status: r.status, body: await r.json() }));
const sha = (s) => createHash('sha256').update(s).digest('hex');
const entry = (seq, prev, kind, payload) => { const at = new Date().toISOString(); return { seq, kind, at, payload, prev, hash: sha(`${prev}|${seq}|${kind}|${at}|${JSON.stringify(payload)}`) }; };

before(async () => { if (!skip) await start(); });
after(async () => { if (!skip && proc.exitCode == null) await stop(); });

test('Base partagée : écriture par un navigateur, lecture et synchronisation par un autre', { skip }, async () => {
  assert.equal((await get('/api/health')).body.empty, true);
  const w = await post('/api/ops', { client: 'edge', ops: [
    { store: 'users', value: { id: 'adm', role: 'admin', nom: 'Gérant', tel1: '0340000000' } },
    { store: 'tx', value: { id: 't1', date: '2026-11-30', pointDeVenteId: 'PDV-01', op: 'MVola', m: 50000 } },
  ] });
  assert.equal(w.status, 200);
  const db = (await get('/api/db')).body;
  assert.equal(db.data.users[0].nom, 'Gérant');
  assert.equal(db.data.tx[0].m, 50000);
  const ch = (await get(`/api/changes?since=0&client=chrome`)).body;
  assert.equal(ch.batches.length, 1); // Chrome reçoit l'écriture d'Edge
  assert.equal((await get(`/api/changes?since=0&client=edge`)).body.batches.length, 0); // pas son propre écho
});

test('Journal inaltérable : chaîne vérifiée, ni trou, ni réécriture, ni suppression', { skip }, async () => {
  const e1 = entry(1, 'RHX-GENESIS', 'punch', { uid: 'adm', action: 'start' });
  assert.equal((await post('/api/ops', { ops: [{ store: 'ledger', value: e1 }] })).status, 200);
  assert.equal((await post('/api/ops', { ops: [{ store: 'ledger', value: e1 }] })).status, 200); // renvoi identique : sans effet
  const bad = await post('/api/ops', { ops: [{ store: 'ledger', value: entry(3, e1.hash, 'msg', {}) }] });
  assert.equal(bad.status, 409); assert.equal(bad.body.error, 'ledger'); assert.equal(bad.body.last.seq, 1);
  assert.equal((await post('/api/ops', { ops: [{ store: 'ledger', value: { ...e1, payload: { faux: 1 } } }] })).status, 409);
  assert.equal((await post('/api/ops', { ops: [{ store: 'ledger', key: 1, del: true }] })).status, 409);
  assert.equal((await post('/api/ops', { ops: [{ store: 'ledger', value: entry(2, e1.hash, 'msg', { body: 'ok' }) }] })).status, 200);
  assert.equal((await get('/api/ledger/last')).body.last.seq, 2);
});

test('Journée clôturée : ni elle ni ses transactions ne peuvent être modifiées', { skip }, async () => {
  const day = { id: 'PDV-01|2026-11-30', pointDeVenteId: 'PDV-01', date: '2026-11-30', closed: { by: 'adm', hash: 'x' } };
  assert.equal((await post('/api/ops', { ops: [{ store: 'days', value: day }] })).status, 200);
  assert.equal((await post('/api/ops', { ops: [{ store: 'days', value: { ...day, note: 'retouche' } }] })).status, 409);
  assert.equal((await post('/api/ops', { ops: [{ store: 'days', key: day.id, del: true }] })).status, 409);
  assert.equal((await post('/api/ops', { ops: [{ store: 'tx', value: { id: 't1', date: '2026-11-30', pointDeVenteId: 'PDV-01', op: 'MVola', m: 1 } }] })).status, 409);
  assert.equal((await post('/api/ops', { ops: [{ store: 'tx', key: 't1', del: true }] })).status, 409);
});

test('Fichiers privés jamais servis ; pages servies', { skip }, async () => {
  assert.equal((await fetch(`${base}/data/db_rh_service.json`)).status, 404);
  assert.equal((await fetch(`${base}/serveur/rhx_server.py`)).status, 404);
  assert.equal((await fetch(`${base}/index.html`)).status, 200);
});

test('Coupure de courant : arrêt brutal, ligne de journal tronquée, redémarrage sans perte', { skip }, async () => {
  for (let i = 0; i < 25; i++) await post('/api/ops', { ops: [{ store: 'tx', value: { id: `c${i}`, date: '2026-12-01', pointDeVenteId: 'PDV-01', m: i } }] });
  await stop();
  appendFileSync(join(dataDir, 'db_rh_service.journal'), '{"rev":999,"ops":[{"store":"tx","val'); // écriture coupée net
  await start();
  const h = (await get('/api/health')).body;
  assert.ok(h.recovered >= 25);
  const ids = (await get('/api/db')).body.data.tx.map((t) => t.id);
  for (let i = 0; i < 25; i++) assert.ok(ids.includes(`c${i}`));
  assert.equal((await get('/api/ledger/last')).body.last.seq, 2);
  const snap = JSON.parse(readFileSync(join(dataDir, 'db_rh_service.json'), 'utf8'));
  assert.equal(snap.app, 'rh-service-xchange');
  assert.ok((await get(`/api/changes?since=0`)).body.reset); // les navigateurs se rechargent après redémarrage
});

test('Import initial des données d’un navigateur : seulement si la base est vide (ou fusion)', { skip }, async () => {
  assert.equal((await post('/api/import', { data: { users: [{ id: 'x', nom: 'X' }] } })).status, 409);
  const m = await post('/api/import', { merge: true, data: { users: [{ id: 'adm', nom: 'autre' }, { id: 'u2', nom: 'Nouveau' }] } });
  assert.equal(m.body.added, 1); // le gérant existant n'est pas écrasé
  const f = { id: 'a'.repeat(64), name: 'x.txt', data: 'data:text/plain;base64,eA==' };
  assert.equal((await post('/api/files', f)).status, 200);
  assert.equal((await get(`/api/files/${f.id}`)).body.name, 'x.txt');
  assert.equal((await post('/api/files', { id: '../../etc' })).status, 409);
});

test('JSON conservé octet pour octet (ordre des clés) : la chaîne SHA-256 reste vérifiable', { skip }, async () => {
  const last = (await get('/api/ledger/last')).body.last;
  const payload = { z: 1, a: 'été <b>&</b>', m: [3, 1, 2], nested: { y: 2, b: 1 }, n: 1.5 };
  const e = entry((last?.seq || 0) + 1, last?.hash || 'RHX-GENESIS', 'audit', payload);
  assert.equal((await post('/api/ops', { client: 'x', ops: [{ store: 'ledger', value: e }] })).status, 200);
  const back = (await get('/api/db')).body.data.ledger.find((x) => x.seq === e.seq);
  assert.equal(JSON.stringify(back.payload), JSON.stringify(payload));
  assert.equal(back.hash, sha(`${back.prev}|${back.seq}|${back.kind}|${back.at}|${JSON.stringify(back.payload)}`));
});

test('Arrêt du serveur : refusé sans l’en-tête de contrôle (protection contre les pages web)', { skip: skip || (!BIN && 'serveur Go uniquement') }, async () => {
  const r = await fetch(`${base}/api/shutdown`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{}' });
  assert.equal(r.status, 403);
  assert.equal((await get('/api/health')).status, 200);
});
