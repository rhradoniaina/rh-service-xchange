// ============================================================================
//  Moteur de sauvegarde locale « anti-coupure JIRAMA »
// ----------------------------------------------------------------------------
//  1. Journal d'écriture anticipée (WAL) : chaque modification est d'abord
//     écrite de façon SYNCHRONE dans localStorage, avant toute autre chose.
//  2. Puis elle est validée dans IndexedDB (transaction « strict »).
//  3. Une fois confirmée, elle est retirée du WAL.
//  Si le courant coupe entre 1 et 3, le WAL est rejoué au prochain démarrage :
//  aucune saisie n'est perdue. Les autres onglets sont prévenus en direct
//  (BroadcastChannel). Si IndexedDB est indisponible, tout passe par un miroir
//  localStorage, lui aussi synchrone.
//
//  v1.6 — BASE PARTAGÉE (serveur local Python, http://localhost:8001/api/...)
//  Quand l'application est ouverte depuis le serveur, la base de référence est le
//  fichier data/db_rh_service.json du serveur, commune à TOUS les navigateurs.
//  Double écriture de chaque action :
//    a) file d'envoi synchrone dans localStorage (+ WAL + cache IndexedDB) : rien n'est
//       perdu si le courant ou le serveur tombe ;
//    b) envoi immédiat au serveur, qui l'écrit sur disque (fsync) avant de répondre.
//  Toutes les 2,5 s, les modifications faites dans les autres navigateurs sont récupérées.
//  Serveur injoignable : l'application continue en local et renvoie la file dès son retour.
// ============================================================================
import * as idb from './db.js';
import { STORES, BOOT_STORES, legacyOp, legacyDay } from './db.js';
import { uid } from '../utils/format.js';
import { APP_VERSION } from '../constants.js';

const WAL_KEY = 'rhx_wal_v1';
const OUTBOX_KEY = 'rhx_outbox_v1'; // écritures pas encore confirmées par le serveur
const SYNCED_KEY = 'rhx_synced_db'; // base partagée déjà synchronisée avec ce navigateur
const POLL_MS = 2500;
const MIRROR_KEY = 'rhx_mirror_v1';
const TAB_ID = uid();

let mode = 'idb';
let pending = 0;
let retryTimer = null;
let channel = null;
let status = { state: 'idle', lastSaved: null, error: null, server: null, pendingSync: 0 };
/** Base partagée : { dbId, instance, rev } ; null = application ouverte sans le serveur. */
let remote = null;
let flushing = false;
let flushAgain = false;
let pollTimer = null;
let ledgerRebaser = null;
const statusSubs = new Set();
const remoteSubs = new Set();

// Si localStorage est bloqué (cadre isolé…), on garde une copie en mémoire : l'application
// reste utilisable mais rien n'est conservé après fermeture (signalé à l'écran).
const memory = {};
let lsOK = true;
const readJSON = (k, d) => {
  if (!lsOK) return k in memory ? JSON.parse(memory[k]) : d;
  try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; }
};
const writeJSON = (k, v) => {
  if (!lsOK) { memory[k] = JSON.stringify(v); return true; }
  try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; }
};
function localStorageWorks() {
  try { localStorage.setItem('rhx_probe', '1'); localStorage.removeItem('rhx_probe'); return true; } catch { return false; }
}
const withTimeout = (p, ms, fallback) => Promise.race([p, new Promise((r) => setTimeout(() => r(fallback), ms))]);

function setStatus(patch) {
  status = { ...status, ...patch };
  statusSubs.forEach((f) => f(status));
}
export const getStatus = () => status;
export function onStatus(fn) { statusSubs.add(fn); fn(status); return () => statusSubs.delete(fn); }
/** Appelé quand un AUTRE onglet a modifié des données : fn(listeDesMagasins). */
export function onRemoteChange(fn) { remoteSubs.add(fn); return () => remoteSubs.delete(fn); }
export const storageMode = () => mode;
/** Base partagée du serveur active ? */
export const isShared = () => !!remote;
/** Recalcule une entrée du journal à la suite d'une autre (fourni par ledger.js). */
export const setLedgerRebaser = (fn) => { ledgerRebaser = fn; };

/* ---------- API du serveur local ---------- */
const apiUrl = (p) => new URL(`/api/${p}`, location.origin).href;
async function api(path, body) {
  const r = await fetch(apiUrl(path), body === undefined ? { cache: 'no-store' } : { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  let json = null;
  try { json = await r.json(); } catch { /* réponse vide */ }
  return { status: r.status, ok: r.ok, body: json };
}
async function detectServer() {
  if (typeof location === 'undefined' || !/^https?:$/.test(location.protocol)) return null;
  try {
    const r = await withTimeout(api('health'), 2000, null);
    return r?.ok && r.body?.app === 'rh-service-xchange' ? r.body : null;
  } catch { return null; }
}
const outbox = () => readJSON(OUTBOX_KEY, []);
const setPending = () => setStatus({ pendingSync: outbox().length });

/** Envoie au serveur, dans l'ordre, toutes les écritures en attente. */
async function flushOutbox() {
  if (!remote) return;
  if (flushing) { flushAgain = true; return; }
  flushing = true;
  let resync = false;
  try {
    for (;;) {
      const box = outbox();
      if (!box.length) break;
      const item = box[0];
      let ops = item.ops.map(({ add, ...o }) => o);
      let r = await api('ops', { client: TAB_ID, ops });
      for (let i = 0; r.status === 409 && r.body?.error === 'ledger' && ledgerRebaser && i < 5; i++) {
        // Un autre navigateur a écrit dans le journal entre-temps : on recalcule la suite de la chaîne.
        let last = r.body.last || null;
        const next = [];
        for (const o of ops) {
          if (o.store === 'ledger') { const e = await ledgerRebaser(o.value, last); last = e; next.push({ store: 'ledger', value: e }); } else next.push(o);
        }
        ops = next;
        r = await api('ops', { client: TAB_ID, ops });
        resync = true;
      }
      if (r.status === 409) resync = true; // ex. journée scellée entre-temps : la base partagée fait foi
      else if (!r.ok) throw new Error(r.body?.error || `HTTP ${r.status}`);
      writeJSON(OUTBOX_KEY, outbox().filter((e) => e.id !== item.id));
    }
    setStatus({ server: 'ok', pendingSync: 0, error: null });
  } catch {
    setStatus({ server: 'offline' });
    setPending();
    clearTimeout(retryTimer);
    retryTimer = setTimeout(flushOutbox, 3000);
  } finally {
    flushing = false;
  }
  if (resync) await fullResync();
  if (flushAgain) { flushAgain = false; flushOutbox(); }
}

/** Remplace le cache local par la base partagée et rafraîchit l'écran. */
async function fullResync() {
  const r = await api('db');
  if (!r.ok) throw new Error('Base partagée indisponible');
  remote = { ...remote, rev: r.body.rev, instance: r.body.instance };
  await cacheReplace(r.body.data);
  remoteSubs.forEach((f) => f(BOOT_STORES));
}
async function cacheReplace(data) {
  if (mode === 'idb') await idb.replaceAll(data);
  else if (lsOK) writeJSON(MIRROR_KEY, Object.fromEntries(Object.entries(data).map(([n, rows]) => [n, Object.fromEntries(rows.map((v) => [v[STORES[n]], v]))])));
}

/** Récupère les modifications faites dans les autres navigateurs. */
async function poll() {
  clearTimeout(pollTimer);
  try {
    if (!outbox().length) {
      const r = await api(`changes?since=${remote.rev}&client=${TAB_ID}`);
      if (!r.ok) throw new Error();
      if (r.body.reset || r.body.instance !== remote.instance) await fullResync();
      else if (r.body.batches.length) {
        const ops = r.body.batches.flatMap((b) => b.ops);
        if (mode === 'idb') await idb.apply(ops.map((o) => ({ ...o, add: false })));
        else applyMirror(ops);
        remote.rev = r.body.rev;
        remoteSubs.forEach((f) => f([...new Set(ops.map((o) => o.store))]));
      } else remote.rev = r.body.rev;
      if (status.server !== 'ok') setStatus({ server: 'ok' });
    } else await flushOutbox();
  } catch {
    if (status.server !== 'offline') setStatus({ server: 'offline' });
  }
  pollTimer = setTimeout(poll, document.hidden ? POLL_MS * 2 : POLL_MS);
}

/**
 * Connexion à la base partagée au démarrage. Premier passage de ce navigateur :
 * si la base partagée est vide, elle reprend les données de ce navigateur ; sinon, ce
 * qui n'existe que dans ce navigateur y est AJOUTÉ (rien n'est écrasé, le gérant reste unique).
 */
async function connectShared(info) {
  remote = { dbId: info.dbId, instance: info.instance, rev: 0 };
  await flushOutbox();
  if (readJSON(SYNCED_KEY, null) !== info.dbId) {
    const local = mode === 'idb' ? await idb.loadAll(Object.keys(STORES)) : loadMirror();
    if ((local.users || []).length) {
      for (const f of local.files || []) await api('files', f).catch(() => null);
      const { files, ...data } = local;
      const r = await api('import', { client: TAB_ID, merge: !info.empty, data });
      if (r.ok) setStatus({ migrated: { added: r.body.added, merge: !info.empty } });
    }
    writeJSON(SYNCED_KEY, info.dbId);
  }
  const r = await api('db');
  if (!r.ok) throw new Error('Base partagée indisponible');
  remote.rev = r.body.rev;
  remote.instance = r.body.instance;
  await cacheReplace(r.body.data);
  setStatus({ server: 'ok', pendingSync: outbox().length });
  pollTimer = setTimeout(poll, POLL_MS);
  try { document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); }); } catch { /* hors navigateur */ }
  return r.body.data;
}

function broadcast(ops) {
  try { channel?.postMessage({ from: TAB_ID, stores: [...new Set(ops.map((o) => o.store))] }); } catch { /* ignore */ }
}

/* ---------- miroir localStorage (secours sans IndexedDB) ---------- */
function loadMirror() {
  const m = readJSON(MIRROR_KEY, {});
  const out = {};
  for (const n of Object.keys(STORES)) out[n] = Object.values(m[n] || {});
  // Miroir d'une version précédente : journées re-clées « PDV|date ».
  out.days = Object.values(Object.fromEntries(out.days.map(legacyDay).map((d) => [d.id, d])));
  return out;
}
function applyMirror(ops) {
  const m = readJSON(MIRROR_KEY, {});
  if (m.days) m.days = Object.fromEntries(Object.values(m.days).map(legacyDay).map((d) => [d.id, d]));
  for (const raw of ops) {
    const o = legacyOp(raw);
    const s = (m[o.store] ||= {});
    if (o.del) delete s[o.key];
    else {
      const key = o.value[STORES[o.store]];
      if (o.add && key in s) throw Object.assign(new Error('Entrée existante'), { name: 'ConstraintError' });
      s[key] = o.value;
    }
  }
  if (!writeJSON(MIRROR_KEY, m)) throw new Error('Stockage local plein');
}

/* ---------- WAL ---------- */
async function replayWAL() {
  const wal = readJSON(WAL_KEY, []);
  if (!wal.length) return 0;
  let done = 0;
  for (const entry of wal) {
    try { await idb.apply(entry.ops.map((o) => ({ ...o, add: false }))); done++; } catch { break; }
  }
  writeJSON(WAL_KEY, wal.slice(done));
  return done;
}

/** Démarrage : rejoue les écritures interrompues, puis charge toutes les données. */
export async function initPersistence() {
  let persisted = false;
  // Ne jamais bloquer le démarrage : certains navigateurs n'y répondent pas dans un cadre.
  try { persisted = navigator.storage?.persist ? await withTimeout(navigator.storage.persist(), 1500, false) : false; } catch { /* ignore */ }
  let recovered = 0;
  try {
    await idb.openDB();
    mode = 'idb';
    recovered = await replayWAL();
  } catch {
    lsOK = localStorageWorks();
    mode = lsOK ? 'local' : 'memory';
  }
  let data = mode === 'idb'
    ? await withTimeout(idb.loadAll(), 8000, null).then((d) => { if (!d) throw new Error('La base locale ne répond pas. Fermez les autres onglets puis rechargez la page.'); return d; })
    : loadMirror();
  // Base partagée du serveur local (tous navigateurs) : elle fait foi si elle répond.
  const info = await detectServer();
  if (info) {
    try { data = await connectShared(info); } catch { remote = null; setStatus({ server: 'offline' }); }
  } else if (outbox().length) setStatus({ server: 'offline', pendingSync: outbox().length });
  try {
    channel = new BroadcastChannel('rhx-sync');
    channel.onmessage = (ev) => { if (ev.data?.from !== TAB_ID) remoteSubs.forEach((f) => f(ev.data.stores || [])); };
  } catch { /* navigateur ancien : pas de synchro entre onglets */ }
  setStatus({ state: 'saved', lastSaved: recovered ? new Date().toISOString() : null, error: null });
  return { data, mode: remote ? 'server' : mode, persisted, recovered };
}

/** Recharge certains magasins (après une modification venue d'un autre onglet). */
export async function reload(names) {
  return mode === 'idb' ? idb.loadAll(names) : Object.fromEntries(Object.entries(loadMirror()).filter(([k]) => names.includes(k)));
}

/**
 * Sauvegarde IMMÉDIATE d'une modification. À appeler à chaque action, même minime.
 * Retourne une promesse résolue quand les données sont sur le disque.
 */
export function save(ops) {
  if (!ops.length) return Promise.resolve();
  if (remote) {
    // a) copie synchrone de secours (localStorage), b) envoi immédiat au serveur.
    const box = outbox();
    box.push({ id: uid(), at: Date.now(), ops });
    writeJSON(OUTBOX_KEY, box);
    setStatus({ pendingSync: box.length });
    Promise.resolve().then(flushOutbox);
  }
  if (mode !== 'idb') {
    try {
      applyMirror(ops);
      setStatus({ state: 'saved', lastSaved: new Date().toISOString(), error: null });
      broadcast(ops);
      return Promise.resolve();
    } catch (e) {
      setStatus({ state: 'error', error: e.message });
      return Promise.reject(e);
    }
  }
  // 1. journal synchrone
  const id = uid();
  const wal = readJSON(WAL_KEY, []);
  wal.push({ id, at: Date.now(), ops });
  writeJSON(WAL_KEY, wal);
  pending++;
  setStatus({ state: 'saving' });
  // 2. validation IndexedDB
  return idb.apply(ops).then(
    () => {
      writeJSON(WAL_KEY, readJSON(WAL_KEY, []).filter((e) => e.id !== id));
      pending--;
      if (!pending) setStatus({ state: 'saved', lastSaved: new Date().toISOString(), error: null });
      broadcast(ops);
    },
    (err) => {
      pending--;
      if (err?.name === 'ConstraintError') {
        // Écriture refusée volontairement (journal inaltérable) : on ne la rejoue pas.
        writeJSON(WAL_KEY, readJSON(WAL_KEY, []).filter((e) => e.id !== id));
        setStatus({ state: 'saved' });
      } else {
        setStatus({ state: 'error', error: err?.message || String(err) });
        clearTimeout(retryTimer);
        retryTimer = setTimeout(() => replayWAL().then((n) => n && setStatus({ state: 'saved', lastSaved: new Date().toISOString(), error: null })), 3000);
      }
      throw err;
    },
  );
}

/* ---------- pièces jointes ---------- */
/**
 * Enregistre une pièce jointe { id: sha256, data: dataURL, name, type, size }.
 * Écrite directement dans IndexedDB (transaction « strict ») sans passer par le WAL :
 * le message qui la cite n'est écrit qu'APRÈS, donc une coupure ne laisse jamais un
 * message pointer vers un fichier absent. Même empreinte ⇒ même contenu.
 */
export async function saveFile(rec) {
  if (remote) {
    const r = await api('files', rec).catch(() => null);
    if (!r?.ok) throw new Error('Serveur injoignable : pièce jointe non envoyée, réessayez.');
  }
  if (mode === 'idb') {
    const old = await idb.get('files', rec.id).catch(() => null);
    if (!old) await idb.apply([{ store: 'files', value: rec }]);
    return;
  }
  applyMirror([{ store: 'files', value: rec }]);
}
export async function getFile(id) {
  const local = mode === 'idb' ? await idb.get('files', id).catch(() => null) : loadMirror().files.find((f) => f.id === id) || null;
  if (local || !remote) return local;
  const r = await api(`files/${id}`).catch(() => null);
  if (!r?.ok) return null;
  if (mode === 'idb') idb.apply([{ store: 'files', value: r.body }]).catch(() => {});
  return r.body;
}
export async function allFiles() {
  if (remote) { const r = await api('files').catch(() => null); if (r?.ok) return r.body.files; }
  return mode === 'idb' ? idb.getAll('files') : loadMirror().files;
}

/** Dernière entrée du journal, lue directement sur le disque (sûr entre onglets). */
export async function lastLedgerEntry() {
  if (remote) {
    const r = await api('ledger/last').catch(() => null);
    if (r?.ok) return r.body.last;
  }
  if (mode === 'idb') return idb.last('ledger');
  const l = loadMirror().ledger.sort((a, b) => a.seq - b.seq);
  return l[l.length - 1] || null;
}

/* ---------- sauvegarde / restauration manuelles ---------- */
/**
 * Écrit une entrée du journal. Base partagée : envoi direct et confirmé par le serveur
 * (il vérifie la chaîne) ; en cas de conflit, ConstraintError pour recalculer la suite.
 * Serveur injoignable : file d'envoi (la chaîne sera recalculée à la reconnexion).
 */
export async function saveLedger(entry) {
  if (!remote) return save([{ store: 'ledger', value: entry, add: true }]);
  let r = null;
  try { r = await api('ops', { client: TAB_ID, ops: [{ store: 'ledger', value: entry }] }); } catch { r = null; }
  if (r?.status === 409) throw Object.assign(new Error('Journal occupé'), { name: 'ConstraintError' });
  if (!r?.ok) return save([{ store: 'ledger', value: entry, add: true }]);
  if (mode === 'idb') await idb.apply([{ store: 'ledger', value: entry }]).catch(() => {});
  else applyMirror([{ store: 'ledger', value: entry }]);
  setStatus({ state: 'saved', lastSaved: new Date().toISOString(), server: 'ok' });
  broadcast([{ store: 'ledger' }]);
}

export async function exportBackup() {
  let data = null;
  if (remote) { const r = await api('db?files=1').catch(() => null); if (r?.ok) data = r.body.data; }
  data ||= mode === 'idb' ? await idb.loadAll(Object.keys(STORES)) : loadMirror();
  return JSON.stringify({ app: 'rh-service-xchange', version: 1, appVersion: APP_VERSION, exportedAt: new Date().toISOString(), data }, null, 1);
}

export async function storageEstimate() {
  try {
    const e = await navigator.storage?.estimate?.();
    const p = await navigator.storage?.persisted?.();
    return { usage: e?.usage || 0, quota: e?.quota || 0, persisted: !!p };
  } catch {
    return { usage: 0, quota: 0, persisted: false };
  }
}
