import { APP_LOGO } from '../../media.js';
import { useEffect, useState } from 'react';
import Icon from '../ui/Icon.jsx';
import { Badge } from '../ui/Primitives.jsx';
import { onStatus } from '../../services/persistence.js';
import { hms } from '../../utils/format.js';
import { useApp } from '../../store/AppStore.jsx';
import { useAuth } from '../../store/AuthStore.jsx';
import LangSwitch from '../ui/LangSwitch.jsx';
import ThemeSwitch from '../ui/ThemeSwitch.jsx';

/** Sélecteur du point de vente suivi : chaque PDV a sa caisse, son billetage et son registre. */
export function PdvSelect() {
  const app = useApp();
  const auth = useAuth();
  const list = auth.myPdvs.filter((p) => p.actif !== false || p.id === app.pdv);
  if (!list.length) return null;
  const here = auth.punchToday.start && !auth.punchToday.finish ? (auth.punchToday.pdv || 'PDV-01') : null;
  return (
    <label className="pdv-select" title="Point de vente affiché">
      <Icon name="vault" className="sm" />
      <select aria-label="Point de vente" value={app.pdv} onChange={(e) => app.actions.setPdv(e.target.value)}>
        {list.map((p) => <option key={p.id} value={p.id}>{p.id} · {p.nom}{here === p.id ? ' (en service)' : ''}</option>)}
      </select>
    </label>
  );
}

/** Indicateur permanent de sauvegarde (rassure en cas de coupure). */
function SaveIndicator() {
  const [s, setS] = useState({ state: 'idle' });
  useEffect(() => onStatus(setS), []);
  const label = s.server === 'offline' ? `Serveur injoignable — ${s.pendingSync || 0} en attente (copie locale)`
    : s.state === 'saving' ? 'Sauvegarde…' : s.state === 'error' ? 'Erreur de sauvegarde'
      : `${s.lastSaved ? `Sauvegardé à ${hms(new Date(s.lastSaved))}` : 'Données à jour'}${s.server === 'ok' ? ' · base partagée' : ''}`;
  return (
    <span className={`saved ${s.server === 'offline' ? 'error' : s.state}`} title={s.error || (s.server ? 'Chaque modification est enregistrée immédiatement sur le serveur local (base partagée entre navigateurs) et en copie sur cet appareil' : 'Chaque modification est enregistrée immédiatement sur cet appareil')}>
      <span className="pulse" />{label}
    </span>
  );
}

export default function Topbar({ title, sub, day, pdv }) {
  return (
    <header className="bar">
      <img className="bar-logo" src={APP_LOGO} alt="RH SERVICE X-CHANGE" />
      <div className="bar-title">
        <h2>{title}</h2>
        {sub && <p>{sub}</p>}
      </div>
      <div className="acts">
        <ThemeSwitch />
        <LangSwitch />
        {pdv && <PdvSelect />}
        {day && (day.closed ? <Badge tone="ok"><Icon name="lock" className="sm" /> Journée clôturée</Badge> : day.validation ? <Badge tone="blue">Bénéfice validé</Badge> : <Badge tone="wait">Journée ouverte</Badge>)}
        <SaveIndicator />
      </div>
    </header>
  );
}
