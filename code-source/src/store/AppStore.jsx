// Gestion d'état globale. CHAQUE action met à jour l'écran ET déclenche
// immédiatement une sauvegarde sur le disque (services/persistence.js).
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_SETTINGS } from '../constants.js';
import { initPersistence, onRemoteChange, reload, save, exportBackup, saveFile } from '../services/persistence.js';
import { appendLedger } from '../services/ledger.js';
import { computeAll, normDay, normTx, dayId, DEFAULT_PDV } from '../services/calc.js';
import DEFAULT_TARIFS from '../data/tarifs.json';
import { reduceProofs, entraideByDate } from '../services/proofs.js';
import { normTarifs } from '../services/tarifs.js';
import { rowFee } from '../services/registre.js';
import { clone, fmt, toDisplay } from '../utils/format.js';
import { configureActivity, dropPending, logActivity } from '../services/activity.js';
import { TX_OPERATOR_LABELS, TX_TYPE_LABELS, TX_CONTEXTS } from '../constants.js';
import { MORNING_KINDS, morningChanged, morningIndex, morningOf } from '../services/morning.js';
import { TX_STATUS, TXREQ_KIND, defaultStatus, statusChoices, statusOf, txReqIndex, txSnap, snapDiff } from '../services/txstatus.js';
import { ADMINCLOSE_KIND, adminCloseIndex } from '../services/closing.js';
import { applyTheme, readTheme, rememberTheme } from '../services/theme.js';

const TX_FIELDS = { st: 'statut', t: 'date', op: 'opérateur', num: 'numéro', type: 'type', service: 'cible', ctx: 'modalité', m: 'montant', f: 'frais', c: 'commission', ref: 'référence', rem: 'remarque' };
const txSummary = (t) => `${TX_TYPE_LABELS[t.type] || t.type} ${TX_OPERATOR_LABELS[t.op] || t.op} [${TX_STATUS[statusOf(t)] || '—'}] ${fmt(t.m)} · frais ${fmt(t.f)} · comm. ${fmt(t.c)} · ${TX_CONTEXTS[t.ctx] || ''}${t.num ? ` · n° ${t.num}` : ''}${t.ref ? ` · réf. ${t.ref}` : ''} · ${toDisplay(t.t)}`;
const billSig = (s) => JSON.stringify(s?.b || {});

const AppCtx = createContext(null);

const toMap = (arr, key) => Object.fromEntries((arr || []).map((x) => [x[key], x]));

// Point de vente affiché dans cet onglet (chaque onglet peut suivre une caisse différente).
const PDV_KEY = 'rhx_pdv';
const readPdv = () => { try { return sessionStorage.getItem(PDV_KEY) || localStorage.getItem(PDV_KEY) || DEFAULT_PDV; } catch { return DEFAULT_PDV; } };
const writePdv = (id) => { try { sessionStorage.setItem(PDV_KEY, id); localStorage.setItem(PDV_KEY, id); } catch { /* stockage bloqué */ } };

/** Liste des points de vente (réglage Admin). Avant la v1.2 : un seul, PDV-01. */
export function pdvList(meta, settings) {
  const list = meta.pdvs?.value;
  if (Array.isArray(list) && list.length) return list;
  return [{ id: DEFAULT_PDV, nom: 'Point de vente principal', depart: +settings.depart || 0, actif: true }];
}
/** Pdv de la donnée d'un journal (les entrées d'avant la v1.2 appartiennent à PDV-01). */
const pdvOf = (p) => p.pdv || p.pointDeVenteId || DEFAULT_PDV;

function ingest(data) {
  const p = {};
  if (data.users) p.users = toMap(data.users, 'id');
  if (data.days) p.days = Object.fromEntries(data.days.map((d) => { const n = normDay(d); return [n.id, n]; }));
  if (data.tx) p.tx = Object.fromEntries(data.tx.map((t) => [t.id, normTx(t)]));
  if (data.ledger) p.ledger = [...data.ledger].sort((a, b) => a.seq - b.seq);
  if (data.meta) {
    p.meta = toMap(data.meta, 'key');
    p.settings = { ...DEFAULT_SETTINGS, ...(p.meta.settings?.value || {}) };
    if (p.meta.theme?.value) { applyTheme(p.meta.theme.value); rememberTheme(p.meta.theme.value); }
  }
  return p;
}

const INITIAL = {
  ready: false, error: null, mode: 'idb', persisted: false, recovered: 0,
  users: {}, days: {}, tx: {}, ledger: [], meta: {}, settings: DEFAULT_SETTINGS, pdv: readPdv(),
};

export function AppProvider({ children }) {
  const [state, setState] = useState(INITIAL);
  // Copie synchrone de l'état : deux frappes rapides ne s'écrasent jamais.
  const ref = useRef(INITIAL);
  const commit = (fn) => { ref.current = { ...ref.current, ...fn(ref.current) }; setState(ref.current); };

  useEffect(() => {
    let off = null;
    applyTheme(readTheme());
    initPersistence()
      .then((r) => {
        commit(() => ({ ...ingest(r.data), ready: true, mode: r.mode, persisted: r.persisted, recovered: r.recovered }));
        configureActivity((kind, payload) => actions.append(kind, payload), (aid) => ref.current.ledger.some((e) => e.kind === 'activity' && e.payload?.aid === aid));
        off = onRemoteChange(async (stores) => { const d = await reload(stores); commit(() => ingest(d)); });
      })
      .catch((e) => commit(() => ({ ready: true, error: String(e?.message || e) })));
    return () => off && off();
  }, []);

  const actions = useMemo(() => ({
    saveSettings(patch) {
      const settings = { ...ref.current.settings, ...patch };
      commit((s) => ({ settings, meta: { ...s.meta, settings: { key: 'settings', value: settings } } }));
      return save([{ store: 'meta', value: { key: 'settings', value: settings } }]);
    },
    /** Grille tarifaire importée par l'Admin (remplace la grille embarquée). null = grille d'origine. */
    saveTarifs(tarifs) {
      if (!tarifs) {
        commit((s) => { const meta = { ...s.meta }; delete meta.tarifs; return { meta }; });
        return save([{ store: 'meta', key: 'tarifs', del: true }]);
      }
      commit((s) => ({ meta: { ...s.meta, tarifs: { key: 'tarifs', value: tarifs } } }));
      return save([{ store: 'meta', value: { key: 'tarifs', value: tarifs } }]);
    },
    /** Point de vente suivi dans cet onglet. */
    setPdv(id) {
      writePdv(id);
      commit(() => ({ pdv: id }));
    },
    /** Liste des points de vente : [{ id, nom, depart, actif }]. Réglage Admin. */
    savePdvs(list) {
      commit((s) => ({ meta: { ...s.meta, pdvs: { key: 'pdvs', value: list } } }));
      return save([{ store: 'meta', value: { key: 'pdvs', value: list } }]);
    },
    /** Affectation d'un collaborateur à des points de vente (liste vide = tous). */
    saveAffectation(uid, pdvs) {
      const value = { ...(ref.current.meta.affectations?.value || {}), [uid]: pdvs };
      commit((s) => ({ meta: { ...s.meta, affectations: { key: 'affectations', value } } }));
      return save([{ store: 'meta', value: { key: 'affectations', value } }]);
    },
    saveBareme(rules) {
      commit((s) => ({ meta: { ...s.meta, bareme: { key: 'bareme', value: rules } } }));
      return save([{ store: 'meta', value: { key: 'bareme', value: rules } }]);
    },
    setMeta(key, value) {
      commit((s) => ({ meta: { ...s.meta, [key]: { key, value } } }));
      return save([{ store: 'meta', value: { key, value } }]);
    },
    putUser(user) {
      commit((s) => ({ users: { ...s.users, [user.id]: user } }));
      return save([{ store: 'users', value: user }]);
    },
    putDay(raw) {
      const day = normDay({ ...raw, pointDeVenteId: raw.pointDeVenteId || ref.current.pdv });
      if (ref.current.days[day.id]?.closed) return Promise.resolve(); // journée scellée
      if (!ref.current.days[day.id]) logActivity('caisse-ouverture', `Ouverture de la caisse du ${day.date.split('-').reverse().join('/')} (${day.pointDeVenteId})`, { pdv: day.pointDeVenteId, target: day.id });
      commit((s) => ({ days: { ...s.days, [day.id]: day } }));
      return save([{ store: 'days', value: day }]);
    },
    /** Modifie une journée du PDV suivi ; toute modification annule une validation non clôturée. */
    updateDay(date, mutate, by, { keepValidation = false, pdv } = {}) {
      const id = dayId(pdv || ref.current.pdv, date);
      const current = ref.current.days[id];
      if (!current || current.closed) return Promise.resolve(); // journée clôturée = irréversible
      const next = clone(current);
      mutate(next);
      // Compte du matin validé par l'agent : verrouillé tant que le gérant ne l'a pas déverrouillé.
      if (morningOf(morningIndex(ref.current.ledger), current.pointDeVenteId, date).locked && morningChanged(current.o, next.o)) {
        return Promise.reject(new Error('Compte du matin validé et verrouillé : demandez le déverrouillage au gérant.'));
      }
      if (!keepValidation && next.validation && !next.closed) next.validation = null;
      next.updatedAt = new Date().toISOString();
      next.updatedBy = by;
      for (const [side, label] of [['o', 'matin'], ['c', 'soir']]) {
        if (billSig(current[side]) === billSig(next[side])) continue;
        const b = next[side]?.b || {};
        const total = Object.entries(b).reduce((a, [k, n]) => a + +k * (+n || 0), 0);
        logActivity('billetage', `Billetage ${label} du ${date.split('-').reverse().join('/')} : ${fmt(total)} en espèces (${Object.values(b).reduce((a, n) => a + (+n || 0), 0)} billet(s))`, { pdv: next.pointDeVenteId, target: id, key: `bill|${id}|${side}` });
      }
      commit((s) => ({ days: { ...s.days, [id]: next } }));
      return save([{ store: 'days', value: next }]);
    },
    deleteDay(date) {
      const pdv = ref.current.pdv, id = dayId(pdv, date);
      if (ref.current.days[id]?.closed) return Promise.reject(new Error('Une journée clôturée ne peut pas être supprimée.'));
      const txIds = Object.values(ref.current.tx).filter((t) => t.date === date && t.pointDeVenteId === pdv).map((t) => t.id);
      commit((s) => {
        const days = { ...s.days }; delete days[id];
        const tx = { ...s.tx }; txIds.forEach((id) => delete tx[id]);
        return { days, tx };
      });
      return save([{ store: 'days', key: id, del: true }, ...txIds.map((id) => ({ store: 'tx', key: id, del: true }))]);
    },
    putTx(t) {
      const tx = normTx({ ...t, pointDeVenteId: t.pointDeVenteId || ref.current.pdv });
      if (ref.current.days[dayId(tx.pointDeVenteId, tx.date)]?.closed) return Promise.resolve(); // registre scellé
      const old = ref.current.tx[tx.id];
      // Transaction validée : figée. Seule une autorisation de l'Admin (usage unique) permet à l'AGENT de la modifier.
      if (old?.valid) {
        const grant = txReqIndex(ref.current.ledger)[old.id]?.granted;
        if (!grant) return Promise.reject(new Error('Transaction validée : modification impossible. Adressez une demande expliquée à l’Administrateur.'));
        tx.valid = null; // à re-valider après rectification
        actions.append(TXREQ_KIND, { txId: old.id, date: old.date, pdv: old.pointDeVenteId, by: tx.by, action: 'used', before: txSnap(old), after: txSnap(tx), grantSeq: grant.seq, text: `Transaction ${old.id.slice(-6)} rectifiée après autorisation de l’Administrateur : ${snapDiff(txSnap(old), txSnap(tx)).join(', ') || 'aucun champ'}` });
      } else if (old) tx.valid = null;
      const changed = old ? Object.keys(TX_FIELDS).filter((k) => String(old[k] ?? '') !== String(tx[k] ?? '')) : [];
      if (!old && tx.sim) {
        logActivity('tx-injection', `Injection depuis le simulateur : ${txSummary(tx)} — ${tx.sim}`, { pdv: tx.pointDeVenteId, target: tx.id });
      } else if (!old || changed.length) {
        logActivity(old ? 'tx-modification' : 'tx-creation', txSummary(tx), {
          pdv: tx.pointDeVenteId, target: tx.id, key: `tx|${tx.id}`,
          // Les frappes successives sur une même ligne donnent UNE entrée (création ou modification).
          merge: (prev, nextP) => {
            const action = prev?.action === 'tx-creation' || (!prev && !old) ? 'tx-creation' : 'tx-modification';
            const fields = [...new Set([...(prev?.fields || []), ...changed])];
            return { ...nextP, action, fields, text: action === 'tx-modification' ? `${txSummary(tx)} — modifié : ${fields.map((k) => TX_FIELDS[k]).join(', ')}` : txSummary(tx) };
          },
        });
      }
      commit((s) => ({ tx: { ...s.tx, [tx.id]: tx } }));
      return save([{ store: 'tx', value: tx }]);
    },
    deleteTx(id) {
      const old = ref.current.tx[id];
      if (old && ref.current.days[dayId(old.pointDeVenteId, old.date)]?.closed) return Promise.resolve();
      if (old?.valid) return Promise.reject(new Error('Transaction validée : suppression impossible. Adressez une demande expliquée à l’Administrateur.'));
      if (old) { dropPending(`tx|${id}`); logActivity('tx-suppression', txSummary(old), { pdv: old.pointDeVenteId, target: id }); }
      commit((s) => { const tx = { ...s.tx }; delete tx[id]; return { tx }; });
      return save([{ store: 'tx', key: id, del: true }]);
    },
    /** Barèmes de commission par opérateur (import .xlsx / .csv) — base partagée + miroir local. */
    saveBaremeOps(value) {
      commit((s) => ({ meta: { ...s.meta, baremeOps: { key: 'baremeOps', value } } }));
      return save([{ store: 'meta', value: { key: 'baremeOps', value } }]);
    },
    /** Mode sombre / clair : appliqué aussitôt, mémorisé localement et dans la base partagée. */
    setTheme(mode) {
      applyTheme(mode); rememberTheme(mode);
      commit((s) => ({ meta: { ...s.meta, theme: { key: 'theme', value: mode } } }));
      return save([{ store: 'meta', value: { key: 'theme', value: mode } }]);
    },
    /** VALIDER une transaction : irréversible (la seule suite possible est une demande à l'Admin). */
    async validateTx(id, by) {
      const old = ref.current.tx[id];
      if (!old || old.valid) return;
      if (ref.current.days[dayId(old.pointDeVenteId, old.date)]?.closed) return;
      const tx = { ...old, valid: { by, at: new Date().toISOString() } };
      const re = txReqIndex(ref.current.ledger)[id];
      commit((s) => ({ tx: { ...s.tx, [id]: tx } }));
      await save([{ store: 'tx', value: tx }]);
      logActivity('tx-validation', `Transaction validée : ${txSummary(tx)}`, { pdv: tx.pointDeVenteId, target: id });
      if (re?.last?.payload?.action === 'used') await actions.append(TXREQ_KIND, { txId: id, date: tx.date, pdv: tx.pointDeVenteId, by, action: 'revalidate', after: txSnap(tx), text: `Transaction ${id.slice(-6)} re-validée par l’agent après rectification autorisée.` });
    },
    /** Validation du compte du soir par l'Administrateur (double trace Agent + Admin). */
    adminClose(payload) { return actions.append(ADMINCLOSE_KIND, payload); },
    /** Ajout au journal inaltérable (pointage, message, lecture, audit). */
    async append(kind, payload) {
      const e = await appendLedger(kind, payload);
      if (kind === 'punch') logActivity(payload.action, `${payload.action === 'start' ? 'START' : 'FINISH'} au ${payload.pdv || DEFAULT_PDV}`, { pdv: payload.pdv || DEFAULT_PDV, target: payload.uid });
      const dd = (x) => String(x || '').split('-').reverse().join('/');
      const pdvP = payload.pdv || DEFAULT_PDV;
      if (kind === 'dispatch') logActivity('matin-dispatch', payload.text || `Compte du matin du ${dd(payload.date)} dispatché vers ${pdvP}`, { pdv: pdvP, target: payload.date });
      if (kind === 'morning') {
        const act = { validate: 'matin-validation', signal: 'matin-signalement', 'unlock-request': 'matin-demande', unlock: 'matin-deverrouillage' }[payload.action];
        if (act) logActivity(act, payload.text || act, { pdv: pdvP, target: payload.date });
      }
      if (kind === TXREQ_KIND) {
        const act = { request: 'tx-demande', grant: 'tx-autorisation', refuse: 'tx-refus' }[payload.action];
        if (act) logActivity(act, payload.text || act, { pdv: pdvP, target: payload.txId });
      }
      if (kind === ADMINCLOSE_KIND) logActivity('cloture-admin', payload.text || 'Clôture du soir validée par l’Administrateur', { pdv: pdvP, target: payload.date });
      if (kind === 'check') logActivity('controle', payload.text || `Contrôle intermédiaire du ${dd(payload.date)}`, { pdv: pdvP, target: payload.date });
      if (kind === 'msg') {
        const dest = payload.to === 'all' ? 'tous les collaborateurs' : payload.to === 'admin' ? 'le gérant' : (ref.current.users[payload.to]?.nom || payload.to);
        logActivity('message', `Message envoyé à ${dest}${payload.att?.length ? ` avec ${payload.att.length} pièce(s) jointe(s)` : ''}`, { pdv: payload.pdv || '', target: payload.id });
      }
      if (kind === 'seal') logActivity('caisse-cloture', `Clôture et scellement de la caisse du ${String(payload.date).split('-').reverse().join('/')}`, { pdv: payload.pdv || DEFAULT_PDV, target: payload.date });
      commit((s) => (s.ledger.some((x) => x.seq === e.seq) ? {} : { ledger: [...s.ledger, e].sort((a, b) => a.seq - b.seq) }));
      return e;
    },
    exportBackup,
    /**
     * Restauration : AJOUTE ce qui manque (comptes, journées, transactions). Une journée ou une
     * transaction déjà présente sur l'appareil n'est jamais écrasée : la restauration ne peut pas
     * servir à modifier les saisies des collaborateurs (non-ingérence).
     */
    async importBackup(text) {
      const j = JSON.parse(text);
      const data = j.data || {};
      const ops = [];
      const days = data.days || (j.days ? Object.values(j.days) : []); // accepte aussi l'ancienne application
      let skipped = 0;
      days.forEach((d) => { if (!d || !d.date) return; const n = normDay(d); if (ref.current.days[n.id]) { skipped++; return; } ops.push({ store: 'days', value: n }); });
      let txSkipped = 0;
      (data.tx || []).forEach((t) => { const n = normTx(t); if (ref.current.tx[n.id] || ref.current.days[dayId(n.pointDeVenteId, n.date)]) { txSkipped++; return; } ops.push({ store: 'tx', value: n }); });
      (data.users || []).forEach((u) => u.id && !ref.current.users[u.id] && ops.push({ store: 'users', value: u }));
      let ledgerNote = '';
      if (data.ledger?.length) {
        if (ref.current.ledger.length) ledgerNote = ' Le journal (pointages, messages) existant a été conservé tel quel.';
        else data.ledger.forEach((e) => ops.push({ store: 'ledger', value: e }));
      }
      const settings = data.meta?.find?.((m) => m.key === 'settings')?.value || j.settings;
      if (settings) ops.push({ store: 'meta', value: { key: 'settings', value: { ...ref.current.settings, nom: settings.nom ?? ref.current.settings.nom, depart: +settings.depart || 0, tol: +settings.tol || 0 } } });
      await save(ops);
      // Pièces jointes : ajoutées si absentes (identifiées par leur empreinte, jamais écrasées).
      for (const f of data.files || []) if (f?.id && f.data) await saveFile(f).catch(() => {});
      commit(() => ingest({
        days: [...Object.values(ref.current.days), ...ops.filter((o) => o.store === 'days').map((o) => o.value)],
        tx: [...Object.values(ref.current.tx), ...ops.filter((o) => o.store === 'tx').map((o) => o.value)],
        users: [...Object.values(ref.current.users), ...ops.filter((o) => o.store === 'users').map((o) => o.value)],
        ledger: [...ref.current.ledger, ...ops.filter((o) => o.store === 'ledger').map((o) => o.value)],
        meta: [...Object.values(ref.current.meta).filter((m) => m.key !== 'settings'), ...ops.filter((o) => o.store === 'meta').map((o) => o.value)],
      }));
      const skipNote = skipped ? ` ${skipped} journée(s) déjà présente(s) sur cet appareil ont été conservées sans modification.` : '';
      return { days: days.length - skipped, tx: (data.tx || []).length - txSkipped, note: ledgerNote + skipNote };
    },
  }), []);

  // Données dérivées. Tout est rangé par point de vente ; les pages reçoivent la vue du PDV
  // suivi (days, txByDate, calc, seals, corrections indexés par date), comme en v1.1.
  const derived = useMemo(() => {
    const pdvs = pdvList(state.meta, state.settings);
    const affect = state.meta.affectations?.value || {};
    /** Collaborateur affecté à ce PDV ? (aucune affectation = tous les PDV) */
    const agentOf = (uid, pdv) => { const l = affect[uid]; return !l || !l.length || l.includes(pdv); };
    const pdvsOf = (uid) => pdvs.filter((p) => agentOf(uid, p.id));

    const tarifs = normTarifs(state.meta.tarifs?.value || DEFAULT_TARIFS);
    const daysBy = {}, txBy = {};
    for (const d of Object.values(state.days)) (daysBy[d.pointDeVenteId] ||= {})[d.date] = d;
    for (const t0 of Object.values(state.tx)) {
      // Ligne à distance d'avant la v1.7 (journée ouverte) : part opérateur des frais complétée.
      let t = t0;
      // Retrait d'une journée ouverte (avant la v1.8) : aucun frais PDV. Les journées scellées gardent leurs montants.
      if (t.type === 'Retrait' && (t.f || t.fOp) && !daysBy[t.pointDeVenteId]?.[t.date]?.closed) t = { ...t, f: 0, fOp: 0 };
      if (t.fOp == null && t.ctx === 'distance' && !daysBy[t.pointDeVenteId]?.[t.date]?.closed) {
        const g = rowFee(tarifs, t);
        t = { ...t, fOp: g.status === 'ok' && /^distance/.test(g.rule || '') && g.fee === t.f ? g.base : 0 };
      }
      // v1.8 : plus aucun frais PDV sur un retrait (journée ouverte) ; les journées scellées restent telles quelles.
      if (t.type === 'Retrait' && (t.f || t.fOp) && !daysBy[t.pointDeVenteId]?.[t.date]?.closed) t = { ...t, f: 0, fOp: 0 };
      ((txBy[t.pointDeVenteId] ||= {})[t.date] ||= []).push(t);
    }
    for (const p in txBy) for (const k in txBy[p]) txBy[p][k].sort((a, b) => b.t.localeCompare(a.t) || b.id.localeCompare(a.id));

    const punches = {}, messages = [], reads = {}, audit = [], activity = [], sealsBy = {}, corrBy = {}, proofEntries = [];
    for (const e of state.ledger) {
      const p = e.payload || {};
      if (e.kind === 'punch') {
        const d = ((punches[p.uid] ||= {})[p.date] ||= {});
        if (!d[p.action]) d[p.action] = e.at;
        if (p.action === 'start' && !d.pdv) d.pdv = pdvOf(p); // PDV où l'agent a pointé START
      } else if (e.kind === 'msg') messages.push({ ...p, at: e.at, seq: e.seq });
      else if (e.kind === 'read') (p.ids || []).forEach((id) => { ((reads[p.uid] ||= {})[id] ||= e.at); });
      else if (e.kind === 'seal') (sealsBy[pdvOf(p)] ||= {})[p.date] = e;
      else if (e.kind === 'correction') ((corrBy[pdvOf(p)] ||= {})[p.date] ||= []).push(e);
      else if (e.kind === 'proof') proofEntries.push(e);
      else if (e.kind === 'activity') activity.push(e);
      if (['audit', 'punch', 'seal', 'correction', 'proof', TXREQ_KIND, ADMINCLOSE_KIND, ...MORNING_KINDS].includes(e.kind)) audit.push(e);
    }
    const bareme = state.meta.bareme?.value || [];
    const proofs = reduceProofs(proofEntries, state.users, agentOf);
    const calcBy = {};
    const ids = new Set([...pdvs.map((p) => p.id), ...Object.keys(daysBy)]);
    for (const id of ids) {
      const conf = pdvs.find((p) => p.id === id);
      calcBy[id] = computeAll(daysBy[id] || {}, txBy[id] || {}, { ...state.settings, depart: conf ? +conf.depart || 0 : 0 }, entraideByDate(proofs, id));
    }
    const cur = state.pdv;
    const txReq = txReqIndex(state.ledger);
    const adminClose = adminCloseIndex(state.ledger);
    const morningBy = morningIndex(state.ledger);
    return {
      morningBy, morning: morningBy[cur] || {}, morningOf: (pdv, date) => morningOf(morningBy, pdv, date),
      pdvs, pdvsOf, agentOf, pdvName: (id) => pdvs.find((p) => p.id === id)?.nom || id,
      daysBy, txBy, calcBy, sealsBy, corrBy,
      days: daysBy[cur] || {}, txByDate: txBy[cur] || {}, calc: calcBy[cur] || {}, seals: sealsBy[cur] || {}, corrections: corrBy[cur] || {},
      txReq, adminClose, baremeOps: state.meta.baremeOps?.value || { operators: {} },
      punches, messages, reads, audit, activity, tarifs, bareme, defaultTarifs: DEFAULT_TARIFS, proofs,
    };
  }, [state.tx, state.days, state.settings, state.ledger, state.meta, state.users, state.pdv]);

  // La vue par PDV remplace « days » brut (toutes les journées restent dans allDays).
  const value = useMemo(() => ({ ...state, allDays: state.days, ...derived, actions }), [state, derived, actions]);
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export const useApp = () => useContext(AppCtx);
