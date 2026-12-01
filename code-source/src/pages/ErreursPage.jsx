// Historique des erreurs (v1.8) : anomalies, signalements, corrections après clôture, valeurs
// initiales vs rectifiées, explications, décisions de l'Admin, empreintes SHA-256 du journal.
import { useMemo, useState } from 'react';
import Icon from '../components/ui/Icon.jsx';
import { Badge, EmptyRow } from '../components/ui/Primitives.jsx';
import { useApp } from '../store/AppStore.jsx';
import { useAuth } from '../store/AuthStore.jsx';
import { useUI } from '../store/UIStore.jsx';
import { ERROR_TYPES, errorRows } from '../services/erreurs.js';
import { downloadFile, toCSV } from '../services/files.js';
import { dateTime } from '../utils/format.js';

export default function ErreursPage() {
  const app = useApp();
  const auth = useAuth();
  const ui = useUI();
  const [type, setType] = useState('');
  const [pdv, setPdv] = useState('');
  const mine = useMemo(() => new Set(auth.myPdvs.map((p) => p.id)), [auth.myPdvs]);
  const all = useMemo(() => errorRows(app.ledger, auth.displayName), [app.ledger, auth.displayName]);
  const rows = all.filter((r) => (auth.isAdmin || mine.has(r.pdv)) && (!type || r.type === type) && (!pdv || r.pdv === pdv));
  const exportCSV = () => ui.notify(downloadFile(`Historique_erreurs_RHX_${new Date().toISOString().slice(0, 10)}.csv`,
    toCSV(['N', 'Horodatage', 'PDV', 'Date', 'Type', 'Auteur', 'Valeur_initiale', 'Valeur_rectifiee', 'Explication', 'Decision_Admin', 'Empreinte_SHA256'],
      rows.map((r) => [r.seq, dateTime(r.at), r.pdv, r.date, ERROR_TYPES[r.type], r.who, r.avant, r.apres, r.explication, r.decision, r.hash])), 'text/csv') ? 'Fichier CSV téléchargé' : 'Téléchargement impossible ici');
  return (
    <div className="card stack">
      <div className="between">
        <div><div className="h3"><Icon name="alert" /> Historique des erreurs</div>
          <p className="sub">Anomalies, signalements, notes de correction après clôture, valeurs initiales et rectifiées, explications et décisions de l’Admin. Chaque ligne porte l’empreinte SHA-256 de son entrée dans le journal inaltérable : elle ne peut être ni retouchée ni supprimée. {rows.length} ligne(s).</p></div>
        <div className="acts">
          <select className="inp txt auto" aria-label="Type" value={type} onChange={(e) => setType(e.target.value)}><option value="">Tous les types</option>{Object.entries(ERROR_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <select className="inp txt auto" aria-label="Point de vente" value={pdv} onChange={(e) => setPdv(e.target.value)}><option value="">Tous les PDV</option>{(auth.isAdmin ? app.pdvs : auth.myPdvs).map((p) => <option key={p.id} value={p.id}>{p.id}</option>)}</select>
          <button className="btn b" onClick={exportCSV}><Icon name="file" />Exporter CSV</button>
        </div>
      </div>
      <div className="scroll">
        <table className="errlog">
          <thead><tr><th>Date et heure</th><th>PDV</th><th>Type</th><th>Auteur</th><th>Valeur initiale</th><th>Valeur rectifiée</th><th>Explication</th><th>Décision Admin</th><th>Empreinte SHA-256</th></tr></thead>
          <tbody>
            {rows.length ? rows.map((r) => (
              <tr key={r.seq}>
                <td className="nowrap">{dateTime(r.at)}<div className="hint">journée {r.date ? r.date.split('-').reverse().join('/') : '—'}</div></td>
                <td className="wh strong">{r.pdv}</td>
                <td><Badge tone={r.type === 'tx-decision' ? 'blue' : 'wait'}>{ERROR_TYPES[r.type]}</Badge></td>
                <td className="nowrap">{r.who}</td>
                <td className="errcell">{r.avant || '—'}</td><td className="errcell">{r.apres || '—'}</td><td className="errcell">{r.explication || '—'}</td>
                <td className={/Refus/.test(r.decision) ? 'bad' : /Autoris|Accord/.test(r.decision) ? 'ok' : ''}>{r.decision || '—'}</td>
                <td className="num hash" title={r.hash}>{r.hash.slice(0, 16)}…</td>
              </tr>
            )) : <EmptyRow cols={9}>Aucune erreur ni anomalie enregistrée : tant mieux.</EmptyRow>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
