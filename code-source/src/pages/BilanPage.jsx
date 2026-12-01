import { useState } from 'react';
import Icon from '../components/ui/Icon.jsx';
import { Stat, EmptyRow } from '../components/ui/Primitives.jsx';
import { DailyBars } from '../components/tableaux/Charts.jsx';
import { useApp } from '../store/AppStore.jsx';
import { useUI } from '../store/UIStore.jsx';
import { ecartLabel } from '../services/calc.js';
import { Ecart } from '../components/ui/Primitives.jsx';
import { downloadFile, toCSV } from '../services/files.js';
import { cap1, fmt, fmtSigned, monthName, shortDate } from '../utils/format.js';
import { pageHref } from '../pages.config.js';

export default function BilanPage() {
  const app = useApp();
  const ui = useUI();
  const [month, setMonth] = useState(ui.date.slice(0, 7));
  const tol = app.settings.tol;
  const keys = Object.keys(app.days).sort();
  const rows = keys.filter((k) => k.startsWith(month)).map((k) => ({ k, ...app.calc[k] }));
  const T = (f) => rows.reduce((a, r) => a + f(r), 0);
  const ben = T((r) => r.benef), comm = T((r) => r.comm), dep = T((r) => r.dep), ret = T((r) => r.retrait), ec = T((r) => r.ecart);
  const withGap = rows.filter((r) => Math.abs(r.ecart) > tol).length;
  const endCum = rows.length ? rows[rows.length - 1].cum : null;
  const [y, m] = month.split('-').map(Number);
  const nd = new Date(y, m, 0).getDate();

  const byMonth = {};
  for (const k of keys) {
    const r = app.calc[k], a = (byMonth[k.slice(0, 7)] ||= { n: 0, ben: 0, comm: 0, dep: 0, ec: 0, cum: 0 });
    a.n++; a.ben += r.benef; a.comm += r.comm; a.dep += r.dep; a.ec += r.ecart; a.cum = r.cum;
  }
  const exportCSV = () => {
    const csv = toCSV(['Date', 'Compte_matin', 'Compte_soir', 'Benefice', 'Commission', 'Depenses', 'Retrait', 'Ecart', 'Epargne'], rows.map((r) => [r.k, r.o.total, r.c.total, r.benef, r.comm, r.dep, r.retrait, r.ecart, r.cum]));
    ui.notify(downloadFile(`Bilan_RHX_${month}.csv`, csv, 'text/csv') ? 'Fichier CSV téléchargé' : 'Téléchargement impossible ici');
  };

  return (
    <>
      <div className="between">
        <div><div className="h3 xl">{cap1(monthName(month))}</div><p className="sub">{rows.length} journée(s) saisie(s)</p></div>
        <label className="fld m0"><span>Mois affiché</span><input type="month" className="inp txt" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} /></label>
      </div>
      <div className="kpis">
        <Stat label="Bénéfice du mois" value={fmtSigned(ben)} tone="em" icon="vault" />
        <Stat label="Commission du mois" value={fmt(comm)} tone="pu" icon="coins" />
        <Stat label="Moyenne bénéfice / jour" value={fmtSigned(rows.length ? ben / rows.length : 0)} tone="bl" icon="chart" />
        <Stat label="Dépenses du mois" value={fmt(dep)} tone="rd" icon="money" />
        <Stat label="Écarts résiduels cumulés" value={ecartLabel(ec).text} tone={ec < 0 ? 'rd' : 'em'} icon="check" />
        <Stat label="Jours avec écart" value={`${withGap} / ${rows.length}`} tone={withGap ? 'am' : 'em'} icon="cal" />
        <Stat label="Épargne fin de mois" value={endCum === null ? '—' : fmt(endCum)} tone="em" icon="wallet" />
      </div>
      <div className="card">
        <div className="between" style={{ marginBottom: 8 }}><div className="h3 sm">Bénéfice par jour</div><span className="sub">Rouge : écart hors tolérance</span></div>
        <DailyBars days={nd} bars={rows.map((r) => ({ day: +r.k.slice(8), value: r.benef, alert: Math.abs(r.ecart) > tol }))} />
      </div>
      <div className="card">
        <div className="scroll">
          <table>
            <thead><tr><th>Date</th><th className="n">Compte matin</th><th className="n">Compte soir</th><th className="n">Bénéfice</th><th className="n">Commission</th><th className="n">Dépenses</th><th className="n">Retrait</th><th className="n">Écart résiduel</th><th className="n">Épargne</th></tr></thead>
            <tbody>
              {rows.length ? rows.map((r) => (
                <tr key={r.k}>
                  <td><a className="link" href={pageHref('dashboard')} onClick={() => ui.setDate(r.k)}>{shortDate(r.k)}</a></td>
                  <td className="n">{fmt(r.o.total)}</td><td className="n">{fmt(r.c.total)}</td><td className={`n ${r.benef < 0 ? 'rd' : 'em'}`}>{fmtSigned(r.benef)}</td>
                  <td className="n pu">{fmt(r.comm)}</td><td className="n">{fmt(r.dep)}</td><td className="n">{r.retrait ? fmt(r.retrait) : ''}</td>
                  <td className="n"><Ecart value={r.ecart} /></td><td className="n em">{fmt(r.cum)}</td>
                </tr>
              )) : <EmptyRow cols={9}>Aucune journée ce mois-ci.</EmptyRow>}
            </tbody>
            {rows.length > 0 && (
              <tfoot><tr><td>Total</td><td /><td /><td className="n">{fmtSigned(ben)}</td><td className="n">{fmt(comm)}</td><td className="n">{fmt(dep)}</td><td className="n">{ret ? fmt(ret) : ''}</td><td className="n">{fmtSigned(ec)}</td><td className="n">{fmt(endCum)}</td></tr></tfoot>
            )}
          </table>
        </div>
        <div className="acts" style={{ marginTop: 14 }}><button className="btn b" onClick={exportCSV}><Icon name="file" />Exporter le mois (CSV)</button></div>
      </div>
      <div className="card">
        <div className="h3 sm" style={{ marginBottom: 12 }}>Récapitulatif par mois</div>
        <div className="scroll">
          <table>
            <thead><tr><th>Mois</th><th className="n">Jours</th><th className="n">Bénéfice</th><th className="n">Commission</th><th className="n">Dépenses</th><th className="n">Écarts résiduels</th><th className="n">Épargne fin</th></tr></thead>
            <tbody>
              {Object.keys(byMonth).length ? Object.keys(byMonth).sort().reverse().map((ym) => {
                const a = byMonth[ym];
                return (
                  <tr key={ym}>
                    <td><button className="link" onClick={() => { setMonth(ym); window.scrollTo({ top: 0 }); }}>{cap1(monthName(ym))}</button></td>
                    <td className="n">{a.n}</td><td className="n em">{fmtSigned(a.ben)}</td><td className="n pu">{fmt(a.comm)}</td><td className="n">{fmt(a.dep)}</td>
                    <td className="n"><Ecart value={a.ec} /></td><td className="n em">{fmt(a.cum)}</td>
                  </tr>
                );
              }) : <EmptyRow cols={7}>Aucune donnée.</EmptyRow>}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
