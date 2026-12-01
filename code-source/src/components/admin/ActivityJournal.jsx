// Journal d'activité (audit trail) : lecture seule, issu du journal chaîné partagé.
// Personne ne peut modifier ni supprimer une entrée (empreinte SHA-256 chaînée, vérifiée par
// « Intégrité » et refusée par le serveur local).
import { useState } from 'react';
import Icon from '../ui/Icon.jsx';
import { Badge, EmptyRow } from '../ui/Primitives.jsx';
import { ACTIVITY_ACTIONS, ACTIVITY_HEADER, activityRows, stamp } from '../../services/activity.js';
import { downloadFile, toCSV } from '../../services/files.js';
import { useApp } from '../../store/AppStore.jsx';
import { useUI } from '../../store/UIStore.jsx';

const TONES = { connexion: 'ok', deconnexion: '', start: 'ok', finish: '', 'caisse-ouverture': 'ok', 'caisse-cloture': 'wait', 'tx-creation': 'ok', 'tx-modification': 'wait', 'tx-suppression': 'bad', billetage: '', 'matin-dispatch': 'blue', 'matin-validation': 'ok', 'matin-signalement': 'off', 'matin-demande': 'wait', 'matin-deverrouillage': 'wait', controle: 'blue', message: '', 'tx-injection': 'ok' };
export default function ActivityJournal() {
  const app = useApp();
  const ui = useUI();
  const [scope, setScope] = useState('jour');
  const [who, setWho] = useState('');
  const [kind, setKind] = useState('');
  const day = ui.date;
  const list = app.activity
    .filter((e) => scope === 'tout' || (scope === 'mois' ? e.at.slice(0, 7) === day.slice(0, 7) : stamp(e.at).slice(0, 10) === day.split('-').reverse().join('/')))
    .filter((e) => !who || e.payload?.uid === who)
    .filter((e) => !kind || e.payload?.action === kind)
    .slice().reverse();
  const people = [...new Map(app.activity.map((e) => [e.payload?.uid, e.payload])).values()].filter((p) => p?.uid);
  const exportCsv = () => downloadFile(`journal-activite-${scope === 'tout' ? 'complet' : scope === 'mois' ? day.slice(0, 7) : day}.csv`, '﻿' + toCSV(ACTIVITY_HEADER, activityRows([...list].reverse())), 'text/csv');
  return (
    <div className="card stack" id="journal-activite">
      <div className="between">
        <div><div className="h3">Journal d’activité (audit)</div><p className="sub">Connexions, START/FINISH, ouvertures et clôtures de caisse, transactions créées, modifiées ou supprimées, billetage, compte du matin (dispatch, validation, signalement, déverrouillage), contrôles VÉRIFIER, messages. Horodaté, avec matricule et point de vente. Inaltérable.</p></div>
        <button type="button" className="btn b" onClick={exportCsv} disabled={!list.length}><Icon name="down" />Exporter (.csv)</button>
      </div>
      <div className="acts">
        <select className="inp txt" aria-label="Période" value={scope} onChange={(e) => setScope(e.target.value)}><option value="jour">Jour de session</option><option value="mois">Mois</option><option value="tout">Tout</option></select>
        <select className="inp txt" aria-label="Agent" value={who} onChange={(e) => setWho(e.target.value)}><option value="">Tous les agents</option>{people.map((p) => <option key={p.uid} value={p.uid}>{p.mat ? `${p.mat} · ` : ''}{p.nom}</option>)}</select>
        <select className="inp txt" aria-label="Action" value={kind} onChange={(e) => setKind(e.target.value)}><option value="">Toutes les actions</option>{Object.entries(ACTIVITY_ACTIONS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <Badge>{list.length} entrée(s)</Badge>
      </div>
      <div className="scroll" style={{ maxHeight: 460 }}>
        <table>
          <thead><tr><th>Horodatage</th><th>Matricule</th><th>Agent</th><th>PDV</th><th>Action</th><th>Détail</th></tr></thead>
          <tbody>
            {list.length ? list.slice(0, 500).map((e) => { const p = e.payload || {}; return (
              <tr key={e.seq}>
                <td className="num nowrap">{stamp(e.at)}</td><td className="num nowrap">{p.mat || '—'}</td><td className="nowrap">{p.nom}</td><td className="nowrap">{p.pdv || '—'}</td>
                <td className="nowrap"><Badge tone={TONES[p.action]}>{ACTIVITY_ACTIONS[p.action] || p.action}</Badge></td><td>{p.text}</td>
              </tr>
            ); }) : <EmptyRow cols={6}>Aucune activité pour ce filtre.</EmptyRow>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
