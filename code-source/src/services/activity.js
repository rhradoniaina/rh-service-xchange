// Journal d'activité (audit trail) — entrées « activity » du journal chaîné, donc inaltérables
// et partagées par le serveur local. Chaque entrée : horodatage (celui du journal), matricule,
// nom, point de vente, action, détail.
// Actions : connexion, deconnexion, start, finish, caisse-ouverture, caisse-cloture,
//           tx-creation, tx-modification, tx-suppression, billetage,
//           matin-dispatch, matin-validation, matin-signalement, matin-demande, matin-deverrouillage,
//           controle (VÉRIFIER), message.
// Les saisies au clavier sont regroupées (une entrée par transaction / billetage après
// DEBOUNCE_MS sans frappe) ; ce qui attend encore est mis de côté à la fermeture de la page
// et écrit au démarrage suivant : rien n'est perdu en cas de coupure.
export const ACTIVITY_ACTIONS = {
  connexion: 'Connexion', deconnexion: 'Déconnexion', start: 'START (prise de service)', finish: 'FINISH (fin de service)',
  'caisse-ouverture': 'Ouverture de caisse', 'caisse-cloture': 'Clôture de caisse',
  'tx-creation': 'Transaction créée', 'tx-modification': 'Transaction modifiée', 'tx-suppression': 'Transaction supprimée',
  billetage: 'Saisie du billetage',
  'matin-dispatch': 'Dispatch du compte du matin', 'matin-validation': 'Validation du compte du matin',
  'matin-signalement': 'Signalement d’incohérence', 'matin-demande': 'Demande de déverrouillage',
  'matin-deverrouillage': 'Déverrouillage du compte du matin', controle: 'Contrôle intermédiaire (VÉRIFIER)',
  message: 'Message envoyé', 'tx-injection': 'Injection depuis le simulateur',
  'tx-validation': 'Transaction validée (irréversible)', 'tx-demande': 'Demande de modification d’une transaction validée',
  'tx-autorisation': 'Modification autorisée par l’Admin', 'tx-refus': 'Modification refusée par l’Admin',
  'cloture-admin': 'Clôture du soir validée par l’Admin',
};
const KEY = 'rhx_activity_pending_v1';
const pad = (n) => String(n).padStart(2, '0');
export const stamp = (iso) => { const d = new Date(iso); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };
export const activityRows = (list) => list.map((e) => { const p = e.payload || {}; return [e.seq, stamp(e.at), p.mat || '', p.nom || '', p.pdv || '', ACTIVITY_ACTIONS[p.action] || p.action, p.text || '', e.hash]; });
export const ACTIVITY_HEADER = ['N', 'Horodatage', 'Matricule', 'Agent', 'PDV', 'Action', 'Detail', 'Empreinte'];


export const DEBOUNCE_MS = 2500;
let appendFn = null;
let actor = null;
const pending = new Map(); // clé → { payload, timer }

const store = {
  read() { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } },
  write(list) { try { if (list.length) localStorage.setItem(KEY, JSON.stringify(list)); else localStorage.removeItem(KEY); } catch { /* stockage indisponible */ } },
};

// Écriture sûre : l'entrée est d'abord mise de côté (synchrone, localStorage), puis écrite
// au journal ; elle n'est retirée qu'après succès. Une page qui se ferme ou change pendant
// l'écriture (redirection après connexion, coupure) la retrouve au démarrage suivant.
// Chaque entrée porte un identifiant `aid` : jamais écrite deux fois.
let exists = () => false;
const unstash = (aid) => store.write(store.read().filter((x) => x.aid !== aid));
function write(payload) {
  store.write([...store.read().filter((x) => x.aid !== payload.aid), payload]);
  if (!appendFn) return Promise.resolve();
  return appendFn('activity', payload).then(() => unstash(payload.aid), () => {});
}

/** Branche le journal sur le magasin de données (appelé une fois au démarrage). */
export function configureActivity(append, alreadyWritten = () => false) {
  appendFn = append;
  exists = alreadyWritten;
  const left = store.read();
  left.filter((e) => exists(e.aid)).forEach((e) => unstash(e.aid));
  left.filter((e) => !exists(e.aid)).reduce((p, e) => p.then(() => write(e)), Promise.resolve());
}
export function setActivityActor(u) { actor = u ? { uid: u.id, mat: u.matricule || (u.role === 'admin' ? 'ADMIN' : ''), nom: u.nom } : null; }
export const activityActor = () => actor;

/**
 * Enregistre une action. `key` : regroupe les saisies successives (ex. id de transaction) ;
 * `merge(prev, next)` fusionne avec l'entrée en attente.
 */
export function logActivity(action, text, { pdv = '', target = null, key = null, merge = null, who = actor } = {}) {
  if (!who) return Promise.resolve();
  const payload = { ...who, pdv: pdv || '', action, text, target, clientAt: new Date().toISOString(), aid: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}` };
  if (!key) return write(payload);
  const prev = pending.get(key);
  if (prev) clearTimeout(prev.timer);
  const next = merge ? { ...merge(prev?.payload || null, payload), aid: prev?.payload.aid || payload.aid } : payload;
  const timer = setTimeout(() => { pending.delete(key); write(next); }, DEBOUNCE_MS);
  pending.set(key, { payload: next, timer });
  return Promise.resolve();
}
export const pendingActivity = (key) => pending.get(key)?.payload || null;
export function dropPending(key) { const p = pending.get(key); if (p) { clearTimeout(p.timer); pending.delete(key); } return p?.payload || null; }

/** Écrit tout ce qui attend (déconnexion) ; à la fermeture, met de côté pour le prochain démarrage. */
export function flushActivity() {
  const list = [...pending.values()].map((p) => { clearTimeout(p.timer); return p.payload; });
  pending.clear();
  return list.reduce((p, e) => p.then(() => write(e)), Promise.resolve());
}
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => {
    const list = [...pending.values()].map((p) => p.payload);
    if (list.length) store.write([...store.read(), ...list]);
    pending.forEach((p) => clearTimeout(p.timer)); pending.clear();
  });
}
