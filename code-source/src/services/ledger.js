// Journal inaltérable (pointages, messages, accusés de lecture, audit).
// Chaque entrée contient l'empreinte SHA-256 de la précédente : modifier ou
// supprimer une entrée après coup casse la chaîne, ce que l'Admin voit
// immédiatement dans « Intégrité du journal ». L'application n'offre AUCUNE
// fonction de modification ou de suppression de ces entrées.
import { sha256Hex } from '../utils/crypto.js';
import { lastLedgerEntry, saveLedger, setLedgerRebaser } from './persistence.js';

const GENESIS = 'RHX-GENESIS';
const digest = (prev, seq, kind, at, payload) => sha256Hex(`${prev}|${seq}|${kind}|${at}|${JSON.stringify(payload)}`);

/**
 * Ajoute une entrée à la fin du journal. Verrou inter-onglets (Web Locks)
 * pour que deux onglets n'écrivent jamais le même numéro.
 */
export async function appendLedger(kind, payload) {
  const run = async () => {
    for (let attempt = 0; attempt < 6; attempt++) {
      const last = await lastLedgerEntry();
      const seq = (last?.seq || 0) + 1;
      const prev = last?.hash || GENESIS;
      const at = new Date().toISOString();
      const entry = { seq, kind, at, payload, prev, hash: await digest(prev, seq, kind, at, payload) };
      try {
        await saveLedger(entry);
        return entry;
      } catch (e) {
        if (e?.name !== 'ConstraintError') throw e;
      }
    }
    throw new Error('Journal occupé, réessayez.');
  };
  // Le verrou inter-onglets peut être refusé (cadre isolé, vieux navigateur) : on écrit alors sans lui.
  if (!navigator.locks?.request) return run();
  try {
    return await navigator.locks.request('rhx-ledger', run);
  } catch (e) {
    if (e?.name === 'SecurityError' || e?.name === 'InvalidStateError' || e instanceof TypeError) return run();
    throw e;
  }
}

/** Vérifie toute la chaîne. Retourne { ok, count, brokenAt }. */
export async function verifyLedger(entries) {
  const list = [...entries].sort((a, b) => a.seq - b.seq);
  let prev = GENESIS;
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    const expected = await digest(prev, e.seq, e.kind, e.at, e.payload);
    if (e.seq !== i + 1 || e.prev !== prev || e.hash !== expected) return { ok: false, count: list.length, brokenAt: e.seq };
    prev = e.hash;
  }
  return { ok: true, count: list.length, brokenAt: null };
}

// Écriture faite hors ligne puis devancée par un autre navigateur : même contenu, mais
// placée à la suite de la dernière entrée de la base partagée (numéro et empreinte recalculés).
setLedgerRebaser(async (e, last) => {
  const seq = (last?.seq || 0) + 1;
  const prev = last?.hash || GENESIS;
  return { ...e, seq, prev, hash: await digest(prev, seq, e.kind, e.at, e.payload) };
});
