import { useState } from 'react';
import Icon from '../components/ui/Icon.jsx';
import { Badge, EmptyRow } from '../components/ui/Primitives.jsx';
import { useApp } from '../store/AppStore.jsx';
import { useAuth } from '../store/AuthStore.jsx';
import { useUI } from '../store/UIStore.jsx';
import { Ecart } from '../components/ui/Primitives.jsx';
import { downloadFile, toCSV } from '../services/files.js';
import { cap1, fmt, fmtSigned, monthName, shortDate, today } from '../utils/format.js';

export default function HistoriquePage() {
  const app = useApp();
  const auth = useAuth();
  const ui = useUI();
  const [month, setMonth] = useState('');
  const keys = Object.keys(app.days).sort().reverse();
  const months = [...new Set(keys.map((k) => k.slice(0, 7)))];
  const rows = keys.filter((k) => !month || k.startsWith(month));

  const exportCSV = () => {
    const csv = toCSV(['Date', 'Compte_matin', 'Compte_soir', 'Benefice', 'Commission', 'Depenses', 'Ecart', 'Epargne', 'Etat', 'Cloture_par'],
      rows.map((k) => { const r = app.calc[k], d = app.days[k]; return [k, r.o.total, r.c.total, r.benef, r.comm, r.dep, r.ecart, r.cum, d.closed ? 'cloturee' : d.validation ? 'validee' : 'ouverte', d.closed ? auth.displayName(d.closed.by) : '']; }));
    ui.notify(downloadFile(`Clotures_RHX_${month || today()}.csv`, csv, 'text/csv') ? 'Fichier CSV téléchargé' : 'Téléchargement impossible ici', false);
  };

  return (
    <div className="card stack">
      <div className="between">
        <div><div className="h3">Historique global des journées</div><p className="sub">{app.pdv} · {app.pdvName(app.pdv)} — {keys.length} journée(s). Lecture seule : les journées appartiennent aux collaborateurs du point de vente.</p></div>
        <div className="acts">
          <select className="inp txt auto" value={month} aria-label="Filtrer par mois" onChange={(e) => setMonth(e.target.value)}>
            <option value="">Tous les mois</option>
            {months.map((m) => <option key={m} value={m}>{cap1(monthName(m))}</option>)}
          </select>
          <button className="btn b" onClick={exportCSV}><Icon name="file" />Exporter CSV</button>
        </div>
      </div>
      <div className="scroll">
        <table>
          <thead><tr><th>Date</th><th className="n">Compte matin</th><th className="n">Compte soir</th><th className="n">Bénéfice</th><th className="n">Commission</th><th className="n">Dépenses</th><th className="n">Écart résiduel</th><th>État</th><th className="n">Action</th></tr></thead>
          <tbody>
            {rows.length ? rows.map((k) => {
              const r = app.calc[k], d = app.days[k];
              return (
                <tr key={k}>
                  <td className="wh strong nowrap">{shortDate(k)}</td>
                  <td className="n">{fmt(r.o.total)}</td><td className="n">{fmt(r.c.total)}</td>
                  <td className={`n ${r.benef < 0 ? 'rd' : 'em'}`}>{fmtSigned(r.benef)}</td><td className="n pu">{fmt(r.comm)}</td><td className="n rd">{fmt(r.dep)}</td>
                  <td className="n"><Ecart value={r.ecart} /></td>
                  <td className="nowrap">{d.closed ? <><Badge tone="ok"><Icon name="lock" className="sm" /> Scellée</Badge>{' '}{app.adminClose?.[app.pdv]?.[k] ? <Badge tone="blue">Validée Admin</Badge> : <Badge tone="wait">À valider (Admin)</Badge>}</> : d.validation ? <Badge tone="blue">Validée</Badge> : <Badge tone="wait">Ouverte</Badge>}
                    {(app.corrections[k] || []).length > 0 && <> <Badge tone="wait">{app.corrections[k].length} correction(s)</Badge></>}</td>
                  <td className="n nowrap">
                    <button className="x ok" aria-label="Ouvrir la journée" onClick={() => { ui.setDate(k); ui.go('dashboard'); }}><Icon name="open" /></button>
                  </td>
                </tr>
              );
            }) : <EmptyRow cols={9}>Aucune journée enregistrée pour le moment.</EmptyRow>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
