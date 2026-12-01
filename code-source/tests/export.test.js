// Archive .zip : format standard (relue par notre lecteur et par Python/zipfile), contenu de
// l'export global (admin) et de l'export personnel (agent, isolé).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createZip, crc32 } from '../src/services/zip.js';
import { unzip } from '../src/services/xlsx.js';
import { buildExportFiles } from '../src/services/exportZip.js';
import { computeAll, normDay, normTx } from '../src/services/calc.js';

test('CRC-32 de référence', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
});

test('Archive : relue à l’identique, noms accentués, compression', async () => {
  const big = 'Opération;Montant\n'.repeat(500);
  const bytes = await createZip([{ name: 'registres/états.csv', data: big }, { name: 'LISEZ-MOI.txt', data: 'ok' }]);
  assert.ok(bytes.length < big.length / 3); // compressé
  const files = await unzip(bytes);
  assert.equal(new TextDecoder().decode(await files['registres/états.csv']()), big);
  const dir = mkdtempSync(join(tmpdir(), 'rhxzip-'));
  writeFileSync(join(dir, 'a.zip'), bytes);
  const out = execFileSync('python3', ['-c', 'import zipfile,sys;z=zipfile.ZipFile(sys.argv[1]);print(z.testzip());print(sorted(z.namelist()))', join(dir, 'a.zip')]).toString();
  assert.match(out, /^None/); // aucune erreur CRC
  assert.match(out, /registres\/états\.csv/);
});

const users = { adm: { id: 'adm', role: 'admin', nom: 'Gérant' }, a: { id: 'a', role: 'collab', nom: 'Rakoto', matricule: 'MAT-2026-0001' }, b: { id: 'b', role: 'collab', nom: 'Rasoa', matricule: 'MAT-2026-0002' } };
const d1 = normDay({ date: '2026-11-29', pointDeVenteId: 'PDV-01', c: { b: { 20000: 3 } } });
const d2 = normDay({ date: '2026-11-29', pointDeVenteId: 'PDV-02' });
const tx = Object.fromEntries([normTx({ id: 't1', date: '2026-11-29', t: '2026-11-29T09:00', op: 'MVola', type: 'Retrait', m: 50000, f: 1300, by: 'a', pointDeVenteId: 'PDV-01', sim: 'Retrait — Retrait Cash Point' }), normTx({ id: 't2', date: '2026-11-29', t: '2026-11-29T10:00', op: 'Orange', type: 'Transfert', m: 20000, f: 250, by: 'b', pointDeVenteId: 'PDV-02' })].map((t) => [t.id, t]));
const data = {
  users, pdvs: [{ id: 'PDV-01', nom: 'Tana' }, { id: 'PDV-02', nom: 'Analakely' }], allDays: { [d1.id]: d1, [d2.id]: d2 }, tx,
  calcBy: { 'PDV-01': computeAll({ [d1.date]: d1 }, { [d1.date]: [tx.t1] }, { depart: 0 }), 'PDV-02': computeAll({ [d2.date]: d2 }, {}, { depart: 0 }) },
  punches: { a: { '2026-11-29': { start: '2026-11-29T05:00:00Z', pdv: 'PDV-01' } }, b: { '2026-11-29': { start: '2026-11-29T05:10:00Z', pdv: 'PDV-02' } } },
  proofs: {}, tarifs: { operators: { MVola: { services: [{ key: 'r', label: 'Retrait Cash Point' }], rows: [{ min: 100, max: 1000, values: { r: 100 } }] } } }, bareme: [], audit: [], affect: {},
};

test('Export global (Administrateur) : registres, shifts, caisse, grilles, barème, sauvegarde', () => {
  const files = buildExportFiles(data, 'admin', users.adm, '{"app":"rh-service-xchange"}');
  const names = files.map((f) => f.name);
  for (const n of ['LISEZ-MOI.txt', 'registres/transactions.csv', 'shifts/pointages.csv', 'caisse/etats-de-caisse.csv', 'caisse/billetage-et-soldes.csv', 'grilles/tarifs-MVola.csv', 'grilles/bareme-commissions.csv', 'sauvegarde/sauvegarde-complete.json', 'structure/agents.csv']) assert.ok(names.includes(n), n);
  const reg = files.find((f) => f.name === 'registres/transactions.csv').data;
  assert.match(reg, /Rakoto/); assert.match(reg, /Rasoa/); assert.match(reg, /Simulateur : Retrait/);
  assert.ok(!files.find((f) => f.name === 'structure/agents.csv').data.includes('pwd'));
});

test('Export agent : uniquement ses données, ni grilles ni barème ni sauvegarde', () => {
  const files = buildExportFiles(data, 'agent', users.a, '{"secret":1}');
  const names = files.map((f) => f.name);
  assert.deepEqual(names.sort(), ['LISEZ-MOI.txt', 'RAPPORT-EXPORT.html', 'caisse/billetage-et-soldes.csv', 'caisse/etats-de-caisse.csv', 'logo-rh-service-xchange.svg', 'registres/mes-transactions.csv', 'shifts/mes-pointages.csv']);
  const all = files.map((f) => f.data).join('\n');
  assert.ok(!all.includes('Rasoa') && !all.includes('PDV-02'));
  assert.match(files.find((f) => f.name === 'caisse/etats-de-caisse.csv').data, /PDV-01;Tana;2026-11-29;0;60000;60000/);
});
