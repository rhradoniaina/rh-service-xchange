// Console système de la page secrète (sys-admin-setup-rh789.html), après authentification
// Administrateur : état de l'installation, intégrité, export ZIP global, accès rapides.
// Aucun lien de l'application ne mène ici.
import Icon from '../components/ui/Icon.jsx';
import ExportZipCard from '../components/export/ExportZipCard.jsx';
import LangSwitch from '../components/ui/LangSwitch.jsx';
import { DataCard } from './AdminPage.jsx';
import { useApp } from '../store/AppStore.jsx';
import { useAuth } from '../store/AuthStore.jsx';
import { APP_VERSION } from '../constants.js';
import { pageHref } from '../pages.config.js';
import { dateTime } from '../utils/format.js';

export default function SystemConsole() {
  const app = useApp();
  const auth = useAuth();
  const users = Object.values(app.users);
  const agents = users.filter((u) => u.role === 'collab');
  const admin = users.find((u) => u.role === 'admin');
  const stats = [
    ['Version', `RH SERVICE X-CHANGE ${APP_VERSION}`],
    ['Installée le', admin?.createdAt ? dateTime(admin.createdAt) : '—'],
    ['Administrateur', `${admin?.nom || '—'} (${admin?.tel1 || '—'})`],
    ['Agents', `${agents.filter((u) => u.statut === 'valide').length} actif(s) · ${agents.filter((u) => u.statut === 'attente').length} en attente · ${agents.filter((u) => u.statut === 'desactive').length} désactivé(s)`],
    ['Points de vente', app.pdvs.map((p) => `${p.id} ${p.nom}${p.actif === false ? ' (inactif)' : ''}`).join(' · ')],
    ['Journées enregistrées', `${Object.keys(app.allDays).length} (${Object.values(app.allDays).filter((d) => d.closed).length} scellées)`],
    ['Transactions', String(Object.keys(app.tx).length)],
    ['Entrées du journal inaltérable', String(app.ledger.length)],
    ['Grille tarifaire', `${app.tarifs.source}${app.meta.tarifs ? ' (importée)' : ' (d’origine)'}`],
  ];
  return (
    <div className="console">
      <header className="console-head">
        <div><div className="h3"><Icon name="shield" /> Console système</div><p className="sub">Page réservée à l’Administrateur — session de {auth.user.nom}</p></div>
        <div className="acts">
          <LangSwitch />
          <a className="btn b" href={pageHref('supervision')}><Icon name="vault" />Supervision</a>
          <a className="btn b" href={pageHref('admin')}><Icon name="users" />Panneau Admin</a>
          <a className="btn b" href={pageHref('tarifs')}><Icon name="coins" />Tarifs & Commissions</a>
          <button type="button" className="btn r" onClick={() => auth.logout()}><Icon name="lock" />Déconnexion</button>
        </div>
      </header>
      <div className="card">
        <div className="h3 sm">Installation</div>
        <dl className="console-dl">{stats.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      </div>
      <ExportZipCard />
      <DataCard />
    </div>
  );
}
