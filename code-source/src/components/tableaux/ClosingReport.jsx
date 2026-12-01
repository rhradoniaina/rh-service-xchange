// Rapport de clôture journalière, format A4, destiné à l'impression ou au PDF.
// Rendu hors de l'application (portail) : il n'apparaît qu'à l'impression.
import { createPortal } from 'react-dom';
import { APP_NAME, APP_VERSION, DENOMINATIONS, TX_OPERATORS, VIRTUAL_ACCOUNTS } from '../../constants.js';
import { useApp } from '../../store/AppStore.jsx';
import { useAuth } from '../../store/AuthStore.jsx';
import { ecartLabel } from '../../services/calc.js';
import { PrintBrand } from '../ui/Primitives.jsx';
import { cap1, dateTime, duration, fmt, fmtSigned, formatNumber, hm, longDate } from '../../utils/format.js';

const Row = ({ label, o, c, strong }) => (
  <tr className={strong ? 'strong' : ''}><td>{label}</td><td className="n">{o}</td><td className="n">{c}</td></tr>
);

export default function ClosingReport({ date }) {
  const app = useApp();
  const auth = useAuth();
  const d = app.days[date];
  const r = app.calc[date];
  if (!d || !r) return null;
  const tx = app.txByDate[date] || [];
  const ms = app.morningOf(app.pdv, date);
  const byOp = TX_OPERATORS.map((op) => {
    const l = tx.filter((t) => t.op === op);
    return { op, n: l.length, m: l.reduce((a, t) => a + t.m, 0), f: l.reduce((a, t) => a + t.f, 0), c: l.reduce((a, t) => a + t.c, 0) };
  }).filter((x) => x.n);
  const extraAccounts = Object.keys(d.c.v).filter((k) => !VIRTUAL_ACCOUNTS.some((v) => v.key === k) && (d.o.v[k] || d.c.v[k]));
  const staff = Object.values(app.users).filter((u) => u.role === 'collab' && app.punches[u.id]?.[date] && (app.punches[u.id][date].pdv || 'PDV-01') === app.pdv);
  const funds = (kind) => {
    const names = [...new Set([...d.o[kind], ...d.c[kind]].map((x) => x.n || '—'))];
    return names.map((n) => ({ n, o: d.o[kind].filter((x) => (x.n || '—') === n).reduce((a, x) => a + x.m, 0), c: d.c[kind].filter((x) => (x.n || '—') === n).reduce((a, x) => a + x.m, 0) }));
  };
  const state = d.closed
    ? `Clôturée par ${auth.displayName(d.closed.by)} le ${dateTime(d.closed.at)}`
    : d.validation ? `Bénéfice validé par ${auth.displayName(d.validation.by)} le ${dateTime(d.validation.at)} — non clôturée` : 'Journée non clôturée';

  return createPortal(
    <div className="print-report" aria-hidden="true">
      {!d.closed && <div className="provisoire">PROVISOIRE</div>}
      <header className="pr-head">
        <PrintBrand sub={app.settings.nom !== APP_NAME ? app.settings.nom : 'Caisse espèces & Mobile Money'} />
        <div className="pr-title">
          <h1>Rapport de clôture journalière</h1>
          <div>{app.pdv} · {app.pdvName(app.pdv)} — {cap1(longDate(date))}</div>
          <div className="pr-state">{state}</div>
          <div className="pr-state">{app.adminClose?.[app.pdv]?.[date] ? `Clôture du soir validée par l’Administrateur ${auth.displayName(app.adminClose[app.pdv][date].payload.by)} le ${dateTime(app.adminClose[app.pdv][date].at)}` : d.closed ? 'Clôture du soir : en attente de validation par l’Administrateur' : ''}</div>
          <div className="pr-state">{ms.validated ? `Compte du matin validé par ${auth.displayName(ms.validated.payload.by)} le ${dateTime(ms.validated.at)}${ms.dispatch ? ` (dispatché ${fmt(ms.dispatch.payload.total)})` : ''}` : 'Compte du matin non validé'}{ms.signals.length ? ` · ${ms.signals.length} signalement(s)` : ''}{ms.checks.length ? ` · ${ms.checks.length} contrôle(s) VÉRIFIER` : ''}</div>
        </div>
      </header>

      <section className="pr-kpis">
        <div><span>Compte total matin</span><b>{fmt(r.o.total)}</b></div>
        <div><span>Compte total soir</span><b>{fmt(r.c.total)}</b></div>
        <div className="hl"><span>Bénéfice du jour</span><b>{fmtSigned(r.benef)}</b></div>
        <div><span>Écart résiduel</span><b>{ecartLabel(r.residuel).text}</b></div>
      </section>

      <div className="pr-cols">
        <section>
          <h2>Comptes de caisse</h2>
          <table>
            <thead><tr><th>Poste</th><th className="n">Matin</th><th className="n">Soir</th></tr></thead>
            <tbody>
              {DENOMINATIONS.map((v) => <Row key={v} label={`Billets ${formatNumber(v)} Ar`} o={`${d.o.b[v]} → ${formatNumber(v * d.o.b[v])}`} c={`${d.c.b[v]} → ${formatNumber(v * d.c.b[v])}`} />)}
              <Row strong label="Total espèces" o={fmt(r.o.esp)} c={fmt(r.c.esp)} />
              {VIRTUAL_ACCOUNTS.map((v) => <Row key={v.key} label={v.label} o={fmt(d.o.v[v.key])} c={fmt(d.c.v[v.key])} />)}
              {extraAccounts.map((k) => <Row key={k} label={k === 'commairtel' ? 'Comm Airtel' : k} o={fmt(d.o.v[k])} c={fmt(d.c.v[k])} />)}
              <Row strong label="Total comptes virtuels" o={fmt(r.o.virt)} c={fmt(r.c.virt)} />
              <Row strong label="TOTAL 1" o={fmt(r.o.t1)} c={fmt(r.c.t1)} />
              {funds('ded').map((x) => <Row key={`d${x.n}`} label={`− ${x.n}`} o={fmt(x.o)} c={fmt(x.c)} />)}
              <Row strong label="Fonds à déduire (−)" o={fmt(r.o.ded)} c={fmt(r.c.ded)} />
              {funds('add').map((x) => <Row key={`a${x.n}`} label={`+ ${x.n}`} o={fmt(x.o)} c={fmt(x.c)} />)}
              <Row strong label="Vola any @ olona (+)" o={fmt(r.o.add)} c={fmt(r.c.add)} />
              {(r.c.entOut > 0 || r.c.entIn > 0) && <>
                <Row label="Entraide envoyée à d’autres PDV (+)" o="—" c={fmt(r.c.entOut)} />
                <Row label="Entraide reçue d’autres PDV (−)" o="—" c={fmt(r.c.entIn)} />
              </>}
              <Row strong label="COMPTE TOTAL" o={fmt(r.o.total)} c={fmt(r.c.total)} />
            </tbody>
          </table>
        </section>

        <section>
          <h2>Résultat de la journée</h2>
          <table>
            <tbody>
              <tr><td>Bénéfice (soir − matin)</td><td className="n strong">{fmtSigned(r.benef)}</td></tr>
              <tr><td>Σ frais propres du PDV</td><td className="n">{fmt(r.tx.fPdv)}</td></tr>
              {r.tx.fOp > 0 && <tr><td>Frais opérateur à distance (isolés, hors produit)</td><td className="n">{fmt(r.tx.fOp)}</td></tr>}
              <tr><td>Σ commissions du registre</td><td className="n">{fmt(r.tx.c)}</td></tr>
              {d.bonus.map((b, i) => <tr key={`b${i}`}><td>Bonus : {b.l || '—'}</td><td className="n">{fmt(b.m)}</td></tr>)}
              <tr className="strong"><td>Commission du jour</td><td className="n">{fmt(r.comm)}</td></tr>
              {d.dep.map((x, i) => <tr key={`p${i}`}><td>Dépense : {x.l || '—'}</td><td className="n">{fmt(x.m)}</td></tr>)}
              <tr className="strong"><td>Total dépenses</td><td className="n">{fmt(r.dep)}</td></tr>
              <tr><td>Bénéfice attendu (commission − dépenses)</td><td className="n">{fmt(r.attendu)}</td></tr>
              {r.retrait > 0 && <tr><td>Retrait gérant</td><td className="n">{fmt(r.retrait)}</td></tr>}
              <tr><td>Écart de caisse (soir − matin)</td><td className="n">{fmtSigned(r.ecartCaisse)}</td></tr>
              <tr className="strong"><td>Écart résiduel</td><td className="n">{ecartLabel(r.residuel).text}</td></tr>
              <tr><td>Épargne cumulée</td><td className="n">{fmt(r.cum)}</td></tr>
            </tbody>
          </table>

          <h2>Registre des transactions</h2>
          <table>
            <thead><tr><th>Opérateur</th><th className="n">Nb</th><th className="n">Volume</th><th className="n">Frais</th><th className="n">Comm.</th></tr></thead>
            <tbody>
              {byOp.length ? byOp.map((x) => <tr key={x.op}><td>{x.op}</td><td className="n">{x.n}</td><td className="n">{formatNumber(x.m)}</td><td className="n">{formatNumber(x.f)}</td><td className="n">{formatNumber(x.c)}</td></tr>)
                : <tr><td colSpan={5}>Aucune transaction enregistrée.</td></tr>}
              {byOp.length > 0 && <tr className="strong"><td>Total</td><td className="n">{r.tx.n}</td><td className="n">{formatNumber(r.tx.m)}</td><td className="n">{formatNumber(r.tx.f)}</td><td className="n">{formatNumber(r.tx.c)}</td></tr>}
            </tbody>
          </table>

          <h2>Présence du personnel</h2>
          <table>
            <thead><tr><th>Agent</th><th>START</th><th>FINISH</th><th className="n">Durée</th></tr></thead>
            <tbody>
              {staff.length ? staff.map((u) => { const p = app.punches[u.id][date]; return <tr key={u.id}><td>{u.nom}</td><td>{hm(p.start)}</td><td>{hm(p.finish)}</td><td className="n">{duration(p.start, p.finish)}</td></tr>; })
                : <tr><td colSpan={4}>Aucun pointage ce jour.</td></tr>}
            </tbody>
          </table>
          {d.note && <><h2>Note du jour</h2><p className="pr-note">{d.note}</p></>}
          {(app.corrections[date] || []).length > 0 && (
            <>
              <h2>Notes de correction (après clôture)</h2>
              <table><tbody>{app.corrections[date].map((e) => <tr key={e.seq}><td>{dateTime(e.at)} — {auth.displayName(e.payload.by)} : {e.payload.text}</td><td className="n">{e.payload.montant ? fmtSigned(e.payload.montant) : ''}</td></tr>)}</tbody></table>
            </>
          )}
        </section>
      </div>

      <section className="pr-sign">
        <div><span>Le collaborateur</span><div className="line" /><small>Nom et signature</small></div>
        <div><span>Le gérant</span><div className="line" /><small>Nom et signature</small></div>
      </section>
      <footer className="pr-foot">
        {d.closed?.hash && <div>Empreinte de scellement SHA-256 : {d.closed.hash}</div>}
        Édité le {dateTime(new Date().toISOString())} par {auth.user.nom} — {APP_NAME} v{APP_VERSION}
      </footer>
    </div>,
    document.body,
  );
}
