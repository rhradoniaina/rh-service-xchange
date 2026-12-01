import { test } from 'node:test';
import assert from 'node:assert/strict';
import { configureActivity, flushActivity, logActivity, setActivityActor, activityRows } from '../src/services/activity.js';
import { toDisplay, fromDisplay } from '../src/utils/format.js';

test('Journal d’activité : matricule, PDV, frappes regroupées en une seule entrée', async () => {
  const out = [];
  configureActivity(async (kind, payload) => { out.push({ kind, payload }); return { seq: out.length }; });
  setActivityActor({ id: 'u1', matricule: 'MAT-2026-0001', nom: 'RABE Koto', role: 'collab' });
  await logActivity('connexion', 'Connexion', { pdv: 'PDV-02' });
  const merge = (prev, next) => ({ ...next, action: prev?.action || 'tx-creation' });
  for (const m of [1, 10, 100, 1000]) logActivity('tx-modification', `montant ${m}`, { pdv: 'PDV-02', key: 'tx|a', merge });
  await flushActivity();
  assert.equal(out.length, 2);
  assert.deepEqual([out[0].kind, out[0].payload.mat, out[0].payload.pdv, out[0].payload.action], ['activity', 'MAT-2026-0001', 'PDV-02', 'connexion']);
  assert.deepEqual([out[1].payload.action, out[1].payload.text], ['tx-creation', 'montant 1000']);
  const rows = activityRows([{ seq: 1, at: '2026-11-30T08:05:09.000Z', hash: 'h', payload: out[0].payload }]);
  assert.equal(rows[0][2], 'MAT-2026-0001');
  setActivityActor(null);
});

test('Registre : date affichée JJ/MM/AAAA HH:mm, saisie contrôlée', () => {
  assert.equal(toDisplay('2026-11-30T14:05'), '30/11/2026 14:05');
  assert.equal(fromDisplay('30/11/2026 14:05'), '2026-11-30T14:05');
  assert.equal(fromDisplay('3/1/2026 9h05'), '2026-01-03T09:05');
  assert.equal(fromDisplay('31/13/2026 10:00'), null);
});
