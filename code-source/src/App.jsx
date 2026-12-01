import { useEffect, useRef } from 'react';
import Sidebar from './components/layout/Sidebar.jsx';
import Topbar from './components/layout/Topbar.jsx';
import { Toast } from './components/ui/Primitives.jsx';
import ErrorBoundary from './components/ui/ErrorBoundary.jsx';
import { SetupAdmin, LoginRegister, ChangePassword } from './pages/AuthPage.jsx';

/** Ouvre une autre page HTML (remplace l'entrée d'historique : pas de retour vers une page interdite). */
function Redirect({ to, message }) {
  useEffect(() => { if (message) flash(message, true); window.location.replace(pageHref(to)); }, [to, message]);
  return <div className="gate center"><div className="loader" /></div>;
}
import DashboardPage from './pages/DashboardPage.jsx';
import { BilletagePage, VirtuelsPage, VolaPage, DeduirePage } from './pages/CaissePages.jsx';
import TransactionsPage from './pages/TransactionsPage.jsx';
import MessageriePage from './pages/MessageriePage.jsx';
import CommissionsPage from './pages/CommissionsPage.jsx';
import HistoriquePage from './pages/HistoriquePage.jsx';
import BilanPage from './pages/BilanPage.jsx';
import ErreursPage from './pages/ErreursPage.jsx';
import AdminPage from './pages/AdminPage.jsx';
import ProfilPage from './pages/ProfilPage.jsx';
import TarifsPage from './pages/TarifsPage.jsx';
import PreuvesPage from './pages/PreuvesPage.jsx';
import EntraidePage from './pages/EntraidePage.jsx';
import SupervisionPage from './pages/SupervisionPage.jsx';
import SimulateurPage from './pages/SimulateurPage.jsx';
import { useApp } from './store/AppStore.jsx';
import { useAuth } from './store/AuthStore.jsx';
import { useUI, flash } from './store/UIStore.jsx';
import { unreadMessages } from './store/selectors.js';
import { DAY_PAGES, NAV, PDV_PAGES } from './constants.js';
import { cap1, longDate, today } from './utils/format.js';
import { PAGE_FILES, homeOf, pageHref } from './pages.config.js';
import { SetupLogin } from './pages/AuthPage.jsx';
import SystemConsole from './pages/SystemConsole.jsx';

const PAGES = {
  simulateur: [SimulateurPage, 'Simulateur au guichet', 'Frais exacts à proximité, à distance (× 2 / borne haute), Maka Tsy Banga — et injection directe dans votre registre'],
  supervision: [SupervisionPage, 'Supervision multi-points de vente', 'Tous les PDV en temps réel — lecture seule, sans intervention sur les saisies'],
  dashboard: [DashboardPage, 'Tableau de Bord / Synthèse Journalière'],
  billetage: [BilletagePage, 'Billetage Espèces'],
  virtuels: [VirtuelsPage, 'Comptes Virtuels (UME / UV)'],
  vola: [VolaPage, 'Vola Any @ Olona — fonds chez tiers'],
  deduire: [DeduirePage, 'Fonds à Déduire — Volan’olona aty amiko'],
  transactions: [TransactionsPage, 'Registre des Transactions'],
  tarifs: [TarifsPage, 'Tarifs & Commissions', 'Grilles MVola, Orange Money, Airtel Money, barème de commissions et simulateur'],
  messagerie: [MessageriePage, 'Messagerie & Notifications', 'Échanges définitifs avec le gérant et entre collaborateurs, pièces jointes et captures'],
  entraide: [EntraidePage, 'Entraide inter-points de vente', 'Avances d’espèces ou de solde entre PDV : registre d’entrées / sorties, confirmé et supervisé'],
  preuves: [PreuvesPage, 'Preuves & Signaux', 'Remises de fonds, règlements et paiements entre agents, sous supervision du gérant'],
  commissions: [CommissionsPage, 'Commissions & Dépenses'],
  historique: [HistoriquePage, 'Historique des Clôtures', 'Suivi global des journées, états et écarts'],
  erreurs: [ErreursPage, 'Historique des erreurs', 'Anomalies, signalements, corrections après clôture : valeurs initiales et rectifiées, décisions de l’Admin, empreintes SHA-256'],
  bilan: [BilanPage, 'Bilan Mensuel', 'Bénéfices, commissions, dépenses et écarts du mois'],
  admin: [AdminPage, 'Panneau de Contrôle Admin', 'Pointage en temps réel, comptes collaborateurs, données'],
  profil: [ProfilPage, 'Mon profil', 'Ma fiche, mon mot de passe et mes pointages'],
};

/** Prévient d'un nouveau message reçu (y compris depuis un autre onglet). */
function useMessageAlerts() {
  const app = useApp();
  const auth = useAuth();
  const ui = useUI();
  const count = unreadMessages(app.messages, app.reads, auth.user).length;
  const prev = useRef(count);
  useEffect(() => {
    if (count > prev.current && ui.page !== 'messagerie') ui.notify(`Nouveau message (${count} non lu${count > 1 ? 's' : ''})`);
    prev.current = count;
  }, [count, ui]);
}

function Shell() {
  const auth = useAuth();
  const app = useApp();
  const ui = useUI();
  useMessageAlerts();
  const role = auth.isAdmin ? 'a' : 'c';
  const allowed = NAV.filter((n) => n.roles.includes(role)).map((n) => n.key);
  const page = ui.page;
  // Le PDV suivi doit être accessible à cet utilisateur (affectations de l'Admin).
  // Gérant : PDV choisi dans l'en-tête. Agent : PDV déclaré à son START (verrouillé), pour
  // la date affichée — aucun PDV tant qu'il n'a pas pointé START.
  const shiftPdv = auth.isAdmin ? null : (() => {
    const pu = app.punches[auth.user.id] || {};
    const at = (d) => (pu[d]?.start ? pu[d].pdv || 'PDV-01' : '');
    return at(ui.date) || at(today()) || '';
  })();
  useEffect(() => {
    if (!auth.isAdmin) { if (app.pdv !== shiftPdv) app.actions.setPdv(shiftPdv); return; }
    const mine = auth.myPdvs;
    if (mine.length && !mine.some((p) => p.id === app.pdv)) app.actions.setPdv(mine[0].id);
  }, [auth.myPdvs, app.pdv, shiftPdv, auth.isAdmin]);
  useEffect(() => { document.title = `${PAGE_FILES[page]?.[1] || ''} — RH SERVICE X-CHANGE`; }, [page]);
  if (!allowed.includes(page) || !PAGES[page]) {
    // Page réservée (ex. tarifs.html ouverte par un agent) : retour au tableau de bord.
    const known = !!PAGES[page];
    return auth.isAdmin ? <Redirect to={homeOf(auth.user)} message={page === 'simulateur' ? 'Le simulateur au guichet est réservé aux agents.' : ''} /> : <Redirect to="dashboard" message={known ? 'Accès refusé : « Tarifs & Commissions » et les pages d’administration sont réservées à l’Administrateur.' : ''} />;
  }
  const [Page, title, sub] = PAGES[page];
  const isDay = DAY_PAGES.includes(page);
  return (
    <div className="app">
      <Sidebar page={page} />
      <main>
        <Topbar title={title} sub={isDay ? (auth.isAdmin ? `${app.pdvName(app.pdv)} · ${cap1(longDate(ui.date))}` : cap1(longDate(ui.date))) : sub} day={isDay ? app.days[ui.date] : null} pdv={auth.isAdmin && PDV_PAGES.includes(page)} />
        {app.mode === 'memory' && (
          <div className="storage-warn" role="alert">Le navigateur bloque le stockage dans cette fenêtre : vos saisies seront perdues à la fermeture. Ouvrez l’application dans Chrome ou Edge (fichier ou adresse directe), pas dans un aperçu.</div>
        )}
        <div className="content"><ErrorBoundary resetKey={`${page}|${ui.date}|${app.pdv}`}><Page /></ErrorBoundary></div>
      </main>
    </div>
  );
}

export default function App() {
  const app = useApp();
  const auth = useAuth();
  const ui = useUI();
  let body;
  if (!app.ready) body = <div className="gate center"><div className="loader" /><p className="loading-text">Chargement des données enregistrées sur cet appareil…</p></div>;
  else if (app.error) body = (
    <div className="gate"><div className="gcard card"><div className="h3">Le stockage de l’appareil ne répond pas</div>
      <p className="sub" style={{ margin: '8px 0 16px' }}>{app.error}</p>
      <button className="save" onClick={() => window.location.reload()}>Recharger</button></div></div>
  );
  // Page d'installation (fichier au nom masqué) : seulement tant qu'aucun Administrateur n'existe.
  // Page secrète (nom masqué) : installation tant qu'aucun Administrateur n'existe, puis
  // console système accessible uniquement après authentification Administrateur.
  else if (ui.page === 'setup') body = !auth.hasAdmin ? <SetupAdmin /> : !auth.user ? <SetupLogin /> : auth.isAdmin ? <SystemConsole /> : <Redirect to="dashboard" message="Accès refusé : page réservée à l’Administrateur." />;
  else if (!auth.user) body = ui.page === 'login' ? <LoginRegister /> : <Redirect to="login" />;
  else if (auth.user.mustChange) body = <ChangePassword />;
  else if (ui.page === 'login') body = <Redirect to={homeOf(auth.user)} />;
  else body = <Shell />;
  return <><ErrorBoundary resetKey={ui.page}>{body}</ErrorBoundary><Toast toast={ui.toast} /></>;
}
