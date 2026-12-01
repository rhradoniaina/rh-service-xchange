// Accès bas niveau à IndexedDB (base locale du navigateur).
// Chaque écriture est une transaction « strict » : elle n'est confirmée
// qu'une fois les données écrites sur le disque.

const DB_NAME = 'rh-service-xchange';
const DB_VERSION = 3; // v2 (1.2.0) : journées clés « PDV|date » ; v3 (1.3.0) : pièces jointes

/** Magasins de données et leur clé primaire. */
export const STORES = {
  users: 'id', // comptes (admin + collaborateurs)
  days: 'id', // journées de caisse (matin / soir), une par point de vente : « PDV-01|2026-11-29 »
  tx: 'id', // registre des transactions
  ledger: 'seq', // journal inaltérable : pointages, messages, lectures, audit
  meta: 'key', // réglages
  files: 'id', // pièces jointes de la messagerie, identifiées par leur empreinte SHA-256
};

/** Magasins chargés au démarrage (les pièces jointes sont lues à la demande). */
export const BOOT_STORES = Object.keys(STORES).filter((n) => n !== 'files');

let dbPromise = null;

const DEFAULT_PDV = 'PDV-01';
/** Journée d'avant la v1.2 (sans point de vente) → rattachée à PDV-01. */
export function legacyDay(d) {
  if (!d || d.id) return d;
  const pdv = d.pointDeVenteId || DEFAULT_PDV;
  return { ...d, pointDeVenteId: pdv, id: `${pdv}|${d.date}` };
}
/** Opérations rejouées depuis un journal anti-coupure écrit par une version précédente. */
export function legacyOp(o) {
  if (o.store !== 'days') return o;
  if (o.del) return String(o.key).includes('|') ? o : { ...o, key: `${DEFAULT_PDV}|${o.key}` };
  return { ...o, value: legacyDay(o.value) };
}

export function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in globalThis)) return reject(new Error('IndexedDB indisponible'));
    // Certains navigateurs (cadre isolé, navigation privée) ne répondent jamais : on abandonne après 4 s.
    const timer = setTimeout(() => reject(new Error('IndexedDB ne répond pas')), 4000);
    let req;
    try { req = indexedDB.open(DB_NAME, DB_VERSION); } catch (e) { clearTimeout(timer); return reject(e); }
    const done = (fn) => (v) => { clearTimeout(timer); fn(v); };
    req.onupgradeneeded = (ev) => {
      const db = req.result;
      const tx = req.transaction;
      // Migration 1.0/1.1 → 1.2 : le magasin des journées change de clé ; les journées existantes
      // sont rattachées au point de vente PDV-01, sans aucune autre modification.
      if (ev.oldVersion >= 1 && ev.oldVersion < 2 && db.objectStoreNames.contains('days')) {
        const g = tx.objectStore('days').getAll();
        g.onsuccess = () => {
          const old = g.result || [];
          db.deleteObjectStore('days');
          const s = db.createObjectStore('days', { keyPath: 'id' });
          old.forEach((d) => s.put(legacyDay(d)));
        };
      }
      for (const [name, keyPath] of Object.entries(STORES)) {
        if (!db.objectStoreNames.contains(name) && !(name === 'days' && ev.oldVersion === 1)) db.createObjectStore(name, { keyPath });
      }
    };
    req.onsuccess = done(() => {
      const db = req.result;
      // Un autre onglet installe une version plus récente : on libère la base puis on recharge.
      db.onversionchange = () => { db.close(); dbPromise = null; try { setTimeout(() => window.location.reload(), 300); } catch { /* hors navigateur */ } };
      resolve(db);
    });
    req.onerror = done(() => reject(req.error));
    req.onblocked = done(() => reject(new Error('Base bloquée par un autre onglet : fermez les autres onglets de l’application.')));
  });
  dbPromise.catch(() => { dbPromise = null; });
  return dbPromise;
}

/**
 * Applique une liste d'opérations dans UNE transaction atomique.
 * op = { store, value, add? } pour écrire, { store, key, del: true } pour effacer.
 * add: true refuse d'écraser une entrée existante (journal inaltérable).
 */
export async function apply(ops) {
  const db = await openDB();
  const names = [...new Set(ops.map((o) => o.store))];
  return new Promise((resolve, reject) => {
    let t;
    try {
      t = db.transaction(names, 'readwrite', { durability: 'strict' });
    } catch {
      t = db.transaction(names, 'readwrite');
    }
    for (const raw of ops) {
      const o = legacyOp(raw);
      const s = t.objectStore(o.store);
      if (o.del) s.delete(o.key);
      else if (o.add) s.add(o.value);
      else s.put(o.value);
    }
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('Transaction annulée'));
  });
}

export async function getAll(store) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const r = db.transaction(store, 'readonly').objectStore(store).getAll();
    r.onsuccess = () => resolve(r.result || []);
    r.onerror = () => reject(r.error);
  });
}

export async function get(store, key) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const r = db.transaction(store, 'readonly').objectStore(store).get(key);
    r.onsuccess = () => resolve(r.result || null);
    r.onerror = () => reject(r.error);
  });
}

export async function loadAll(names = BOOT_STORES) {
  const out = {};
  for (const n of names) out[n] = await getAll(n);
  return out;
}

/** Dernière entrée d'un magasin (ordre des clés). */
export async function last(store) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const r = db.transaction(store, 'readonly').objectStore(store).openCursor(null, 'prev');
    r.onsuccess = () => resolve(r.result ? r.result.value : null);
    r.onerror = () => reject(r.error);
  });
}

export async function clearAll() {
  const db = await openDB();
  const names = Object.keys(STORES);
  return new Promise((resolve, reject) => {
    const t = db.transaction(names, 'readwrite');
    names.forEach((n) => t.objectStore(n).clear());
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
  });
}

/** Remplace tout le contenu de magasins (cache local aligné sur la base partagée du serveur). */
export async function replaceAll(data) {
  const db = await openDB();
  const names = Object.keys(data).filter((n) => STORES[n]);
  return new Promise((resolve, reject) => {
    const t = db.transaction(names, 'readwrite', { durability: 'strict' });
    for (const n of names) {
      const s = t.objectStore(n);
      s.clear();
      for (const v of data[n] || []) s.put(n === 'days' ? legacyDay(v) : v);
    }
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}
