// Authentification : installation du compte Admin, inscription, connexion,
// session (fermée à la fermeture de l'onglet) et droits d'accès.
import { flushActivity, logActivity, setActivityActor } from '../services/activity.js';
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from './AppStore.jsx';
import { hashPassword, verifyPassword } from '../utils/crypto.js';
import { normalizePhone, phoneTaken } from '../utils/validation.js';
import { ADMIN_EDITABLE_FIELDS, SELF_EDITABLE_FIELDS } from '../constants.js';
import { assignMissingMatricules, nextMatricule } from '../services/matricule.js';
import { today, uid } from '../utils/format.js';
import { REMEMBER_KEY, autoLoggedToday, makeRemember, readRemember, rememberUntil, rememberValid, storageOk, writeRemember } from '../services/session.js';

const AuthCtx = createContext(null);
const SESSION_KEY = 'rhx_session';
const readTab = () => { try { return sessionStorage.getItem(SESSION_KEY); } catch { return null; } };
const writeTab = (v) => { try { v ? sessionStorage.setItem(SESSION_KEY, v) : sessionStorage.removeItem(SESSION_KEY); } catch { /* ignore */ } };
// Session de l'onglet, sinon connexion mémorisée 15 jours dans ce navigateur (services/session.js).
const readSession = () => readTab() || readRemember()?.uid || null;
/** Ouvre (user) ou ferme (null) la session : onglet + mémorisation 15 jours. */
const writeSession = (user) => {
  writeTab(user ? user.id : null);
  writeRemember(user ? makeRemember(user) : null);
};

export function AuthProvider({ children }) {
  const app = useApp();
  const [sessionId, setSessionId] = useState(readSession);
  const [failures, setFailures] = useState({ n: 0, until: 0 });

  // Comptes d'avant la v1.3 : attribution unique des matricules manquants.
  const migrated = useRef(false);
  useEffect(() => {
    if (!app.ready || app.error || migrated.current) return;
    migrated.current = true;
    const list = assignMissingMatricules(app.users);
    (async () => {
      for (const u of list) {
        await app.actions.putUser(u);
        await app.actions.append('audit', { by: 'system', action: 'matricule', text: `Matricule ${u.matricule} attribué à ${u.nom}`, target: u.id }).catch(() => {});
      }
    })();
  }, [app.ready]);

  // Connexion mémorisée : vérifiée dès que les comptes sont chargés, puis chaque minute
  // (expiration des 15 jours, mot de passe changé, compte désactivé) et à chaque changement
  // venu d'un autre onglet (Déconnexion ailleurs = déconnexion ici).
  const restored = useRef(false);
  useEffect(() => {
    if (!app.ready || app.error) return undefined;
    const check = () => {
      const id = readSession();
      const rec = readRemember();
      if (!id) { setSessionId(null); return; }
      // Mémorisation absente (Déconnexion dans un autre onglet), expirée ou invalide : fin de session.
      const lost = storageOk() ? !(rec && rec.uid === id) : false;
      if (lost || (rec && rec.uid === id && !rememberValid(rec, app.users))) { writeSession(null); setSessionId(null); setActivityActor(null); return; }
      if (id !== sessionId) setSessionId(id);
      // Première page ouverte depuis la mémorisation (onglet neuf) : connexion automatique tracée.
      if (!restored.current && !readTab() && rec && rec.uid === id && app.users[id]) {
        restored.current = true;
        writeTab(id);
        const u = app.users[id];
        setActivityActor(u);
        if (!autoLoggedToday(rec, today())) logActivity('connexion', `Connexion automatique de ${u.nom} (mémorisée sur ce navigateur jusqu’au ${rememberUntil(rec)})`, { pdv: app.punches[id]?.[today()]?.pdv || '', target: id });
      }
    };
    check();
    const t = setInterval(check, 60000);
    const onStorage = (e) => { if (e.key === REMEMBER_KEY || e.key === null) check(); };
    window.addEventListener('storage', onStorage);
    return () => { clearInterval(t); window.removeEventListener('storage', onStorage); };
  }, [app.ready, app.users, sessionId]);

  const user = sessionId ? app.users[sessionId] : null;
  const active = user && (user.role === 'admin' || user.statut === 'valide') ? user : null;
  setActivityActor(active); // synchrone : les actions de ce rendu sont attribuées au bon agent
  const hasAdmin = Object.values(app.users).some((u) => u.role === 'admin');

  const value = useMemo(() => {
    const isAdmin = active?.role === 'admin';
    const punchToday = active ? app.punches[active.id]?.[today()] || {} : {};
    const inService = !!punchToday.start && !punchToday.finish;

    const audit = (action, text, target) => app.actions.append('audit', { by: active?.id || 'system', action, text, target: target || null });

    return {
      user: active,
      /** Fin de la connexion mémorisée sur ce navigateur (JJ/MM/AAAA HH:mm), '' sinon. */
      rememberedUntil: active && readRemember()?.uid === active.id ? rememberUntil(readRemember()) : '',
      isAdmin,
      hasAdmin,
      punchToday,
      inService,
      audit,
      displayName: (id) => (app.users[id]?.nom) || (id === 'all' ? 'Tous les collaborateurs' : 'Inconnu'),

      /** PDV accessibles à cet utilisateur (Admin : tous, en lecture). */
      myPdvs: active ? (isAdmin ? app.pdvs : app.pdvsOf(active.id)) : [],
      /** Le collaborateur est en service sur le PDV suivi (START pointé à ce PDV). */
      inServiceHere: inService && (punchToday.pdv || 'PDV-01') === app.pdv,

      /**
       * Peut modifier la journée : UNIQUEMENT un collaborateur en service, le jour même, sur le
       * point de vente où il a pointé START. L'Administrateur supervise en lecture seule
       * (règle de non-ingérence) : il ne saisit ni ne modifie jamais les comptes des collaborateurs.
       */
      canEditDay(date) {
        const d = app.days[date];
        if (!active || !d || d.closed || isAdmin) return false;
        return inService && date === today() && (punchToday.pdv || 'PDV-01') === app.pdv && app.agentOf(active.id, app.pdv);
      },
      lockReason(date) {
        const d = app.days[date];
        if (!d) return '';
        if (d.closed) return 'closed';
        if (isAdmin) return 'admin';
        if (!app.agentOf(active.id, app.pdv)) return 'notassigned';
        if (date !== today()) return 'otherday';
        if (!punchToday.start) return 'nostart';
        if (punchToday.finish) return 'finished';
        if ((punchToday.pdv || 'PDV-01') !== app.pdv) return 'otherpdv';
        return '';
      },

      async setupAdmin({ nom, tel1, password }) {
        const id = uid();
        const pwd = await hashPassword(password);
        await app.actions.putUser({ id, role: 'admin', statut: 'valide', nom, tel1, pwd, createdAt: new Date().toISOString() });
        writeSession({ id, pwd }); setSessionId(id);
        await app.actions.append('audit', { by: id, action: 'setup', text: `Compte administrateur créé : ${nom}` }).catch(() => {});
      },

      /** Inscription d'un collaborateur : fiche complète + photo ; matricule attribué automatiquement. */
      async register(profile, password, photo) {
        if (phoneTaken(app.users, profile.tel1)) throw new Error('Ce numéro de téléphone est déjà utilisé par un compte.');
        if (!photo) throw new Error('La photo de profil est obligatoire.');
        const id = uid();
        const pwd = await hashPassword(password);
        const matricule = nextMatricule(app.users);
        await app.actions.putUser({ id, role: 'collab', statut: 'attente', matricule, ...profile, photo, pwd, createdAt: new Date().toISOString() });
        await app.actions.append('audit', { by: id, action: 'register', text: `Nouvelle inscription en attente : ${profile.nom} (${matricule})`, target: id }).catch(() => {});
        return { matricule };
      },

      /**
       * L'Administrateur modifie les données ADMINISTRATIVES d'un collaborateur (identité,
       * CIN, filiation, adresse, naissance, situation, photo). Jamais ses téléphones, son
       * mot de passe, son matricule, ni ses caisses.
       */
      async adminUpdateProfile(target, patch) {
        if (!isAdmin || !target || target.role !== 'collab') return { error: { _: 'Action réservée à l’Administrateur.' } };
        const keys = [...ADMIN_EDITABLE_FIELDS, 'photo'];
        const clean = Object.fromEntries(keys.filter((k) => k in patch).map((k) => [k, k === 'photo' ? patch[k] : String(patch[k] ?? '').trim()]));
        const changed = Object.keys(clean).filter((k) => clean[k] !== (target[k] || ''));
        if (!changed.length) return { ok: true, changed };
        await app.actions.putUser({ ...target, ...clean, profileUpdatedAt: new Date().toISOString(), profileUpdatedBy: active.id });
        await app.actions.append('audit', { by: active.id, action: 'edit', text: `Fiche de ${clean.nom || target.nom} (${target.matricule || '—'}) modifiée par ${active.nom} : ${changed.join(', ')}`, target: target.id });
        return { ok: true, changed };
      },

      /** Connexion par numéro de téléphone principal + mot de passe. */
      async login(tel, password, { adminOnly = false } = {}) {
        if (Date.now() < failures.until) return { error: 'Trop d’essais. Patientez 30 secondes.' };
        const phone = normalizePhone(tel);
        const u = Object.values(app.users).find((x) => normalizePhone(x.tel1) === phone);
        const ok = u && (await verifyPassword(password, u.pwd));
        if (!ok) {
          const n = failures.n + 1;
          setFailures(n >= 5 ? { n: 0, until: Date.now() + 30000 } : { n, until: 0 });
          return { error: 'Numéro ou mot de passe incorrect.' };
        }
        setFailures({ n: 0, until: 0 });
        if (adminOnly && u.role !== 'admin') return { error: 'Accès réservé à l’Administrateur.' };
        if (u.role !== 'admin' && u.statut === 'attente') return { error: 'Votre compte attend la validation du gérant.' };
        if (u.role !== 'admin' && u.statut === 'desactive') return { error: 'Votre compte a été désactivé. Contactez le gérant.' };
        writeSession(u); setSessionId(u.id);
        setActivityActor(u);
        await logActivity('connexion', `Connexion de ${u.nom} (${u.role === 'admin' ? 'Administrateur' : 'Agent'})`, { pdv: app.punches[u.id]?.[today()]?.pdv || '', target: u.id });
        return { ok: true };
      },

      async changePassword(password) {
        const pwd = await hashPassword(password);
        writeSession({ ...active, pwd }); // avant l'enregistrement : ce navigateur reste connecté, les autres doivent se reconnecter
        await app.actions.putUser({ ...active, pwd, mustChange: false, pwdChangedAt: new Date().toISOString() });
      },

      /** Changement volontaire depuis « Mon profil » : l'ancien mot de passe est exigé. */
      async changePasswordChecked(current, next) {
        if (!(await verifyPassword(current, active.pwd))) return { error: 'Mot de passe actuel incorrect.' };
        const pwd = await hashPassword(next);
        writeSession({ ...active, pwd });
        await app.actions.putUser({ ...active, pwd, mustChange: false, pwdChangedAt: new Date().toISOString() });
        await app.actions.append('audit', { by: active.id, action: 'pwd-self', text: `${active.nom} a changé son mot de passe` });
        return { ok: true };
      },

      /** Mise à jour de sa propre fiche. Collaborateur : numéros de téléphone seulement. */
      async updateOwnProfile(patch) {
        const allowed = isAdmin ? ['nom', 'tel1'] : SELF_EDITABLE_FIELDS;
        const clean = Object.fromEntries(allowed.filter((k) => k in patch).map((k) => [k, String(patch[k] ?? '').trim()]));
        if (clean.tel1 && phoneTaken(app.users, clean.tel1, active.id)) return { error: { tel1: 'Ce numéro est déjà utilisé par un autre compte.' } };
        const changed = Object.keys(clean).filter((k) => clean[k] !== (active[k] || ''));
        if (!changed.length) return { ok: true, changed };
        await app.actions.putUser({ ...active, ...clean, profileUpdatedAt: new Date().toISOString() });
        await app.actions.append('audit', { by: active.id, action: 'profile', text: `${clean.nom || active.nom} a mis à jour sa fiche (${changed.length} champ(s))`, target: active.id });
        return { ok: true, changed };
      },

      async logout() {
        if (active) {
          // Au plus 2 s d'attente : la déconnexion ne doit jamais rester bloquée.
          const done = flushActivity().then(() => logActivity('deconnexion', `Déconnexion de ${active.nom}`, { pdv: punchToday.pdv || '', target: active.id })).catch(() => {});
          await Promise.race([done, new Promise((r) => setTimeout(r, 2000))]);
        }
        writeSession(null); setSessionId(null); setActivityActor(null);
      },
    };
  }, [active, hasAdmin, app, failures]);

  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);
