import { useEffect, useRef } from 'react';
import Icon from '../ui/Icon.jsx';
import { NAV, APP_NAME, APP_VERSION } from '../../constants.js';
import { useApp } from '../../store/AppStore.jsx';
import { useAuth } from '../../store/AuthStore.jsx';
import { useUI } from '../../store/UIStore.jsx';
import { unreadMessages, notificationsFor } from '../../store/selectors.js';
import { pendingFor } from '../../services/proofs.js';
import { addDays } from '../../utils/format.js';
import { pageHref } from '../../pages.config.js';
import { APP_LOGO } from '../../media.js';
import LegalLink from '../ui/LegalModal.jsx';

export default function Sidebar({ page }) {
  const app = useApp();
  const auth = useAuth();
  const ui = useUI();
  const navRef = useRef(null);
  const role = auth.isAdmin ? 'a' : 'c';
  const unread = unreadMessages(app.messages, app.reads, auth.user).length + notificationsFor(auth.user, app.audit, app.meta).unseen;
  const pending = Object.values(app.users).filter((u) => u.statut === 'attente').length;
  const todo = pendingFor(app.proofs, auth.user, app.agentOf);
  const proofsToDo = todo.filter((p) => p.kind !== 'entraide').length;
  const entraideToDo = todo.length - proofsToDo;

  // Sur téléphone, garder l'onglet actif visible dans la bande horizontale.
  useEffect(() => {
    const n = navRef.current, a = n?.querySelector('.on');
    if (n && a && window.innerWidth <= 860) n.scrollLeft = a.offsetLeft - n.clientWidth / 2 + a.offsetWidth / 2;
  }, [page]);

  return (
    <aside className="side">
      <div className="brand">
        <img className="logo-img" src={APP_LOGO} alt="RH SERVICE X-CHANGE" />
        <div>
          <h1>RH SERVICE <span>X‑CHANGE</span></h1>
          <p>{app.settings.nom !== APP_NAME ? app.settings.nom : 'Caisse & Mobile Money'}</p>
        </div>
      </div>
      <nav className="nav" ref={navRef} aria-label="Menu principal">
        {NAV.filter((n) => n.roles.includes(role)).map((n) => (
          <a key={n.key} href={pageHref(n.key)} className={`nb${n.sub ? ' sub' : ''}${page === n.key ? ' on' : ''}`}>
            <Icon name={n.icon} />
            <span>{n.label}</span>
            {n.key === 'messagerie' && unread > 0 && <b className="count">{unread}</b>}
            {(n.key === 'admin' || n.key === 'supervision') && pending > 0 && <b className="count" title="Inscriptions à approuver">{pending}</b>}
            {n.key === 'preuves' && proofsToDo > 0 && <b className="count">{proofsToDo}</b>}
            {n.key === 'entraide' && entraideToDo > 0 && <b className="count">{entraideToDo}</b>}
          </a>
        ))}
      </nav>
      <div className="sfoot">
        <div>Date de session :</div>
        <div className="drow">
          <button type="button" aria-label="Jour précédent" onClick={() => ui.setDate(addDays(ui.date, -1))}><Icon name="left" /></button>
          <input type="date" aria-label="Date de session" value={ui.date} onChange={(e) => e.target.value && ui.setDate(e.target.value)} />
          <button type="button" aria-label="Jour suivant" onClick={() => ui.setDate(addDays(ui.date, 1))}><Icon name="right" /></button>
        </div>
        <div className="who">
          <a href={pageHref('profil')} className="me-link">{auth.user.nom}<small>{auth.isAdmin ? 'Administrateur' : `Agent${auth.user.matricule ? ` · ${auth.user.matricule}` : ''}`} · Mon profil</small></a>
          <button type="button" onClick={auth.logout}><Icon name="out" />Déconnexion</button>
        </div>
        <div className="version">{APP_NAME} · v{APP_VERSION}</div>
        {auth.rememberedUntil && <div className="version" title="Connexion mémorisée sur ce navigateur. « Déconnexion » l’oublie immédiatement.">Connexion mémorisée jusqu’au {auth.rememberedUntil}</div>}
        <LegalLink className="link sm legal-link" />
      </div>
    </aside>
  );
}
