// Supervision multi-points de vente (Administrateur) : vue globale en temps réel de
// toutes les caisses, en LECTURE SEULE. Le superviseur suit, alerte et valide les
// preuves ; il ne saisit ni ne corrige jamais les comptes des collaborateurs.
import Icon from '../components/ui/Icon.jsx';
import { Badge, EmptyRow, Stat } from '../components/ui/Primitives.jsx';
import { useApp } from '../store/AppStore.jsx';
import { useAuth } from '../store/AuthStore.jsx';
import { useUI } from '../store/UIStore.jsx';
import { Ecart } from '../components/ui/Primitives.jsx';
import { PROOF_STATUS, entraideBalances, pendingFor } from '../services/proofs.js';
import { cap1, dateTime, fmt, fmtSigned, hm, longDate } from '../utils/format.js';
import { pageHref } from '../pages.config.js';
import PendingApprovals from '../components/admin/PendingApprovals.jsx';
import MorningDispatch from '../components/admin/MorningDispatch.jsx';
import TxRequests from '../components/admin/TxRequests.jsx';
import { ConfirmButton } from '../components/ui/Primitives.jsx';

/** Clôtures du soir faites par les agents et pas encore validées par l'Administrateur. */
function EveningToValidate() {
  const app = useApp();
  const auth = useAuth();
  const ui = useUI();
  const todo = [];
  for (const [pdv, days] of Object.entries(app.daysBy)) for (const d of Object.values(days)) if (d.closed && !app.adminClose?.[pdv]?.[d.date]) todo.push({ pdv, d });
  todo.sort((a, b) => b.d.date.localeCompare(a.d.date));
  if (!todo.length) return null;
  const validate = async ({ pdv, d }) => {
    const r = app.calcBy[pdv]?.[d.date];
    await app.actions.adminClose({ date: d.date, pdv, by: auth.user.id, hash: d.closed.hash || '', agent: d.closed.by, total: r?.c.total ?? 0, benef: r?.benef ?? 0, ecart: r?.residuel ?? 0,
      text: `Clôture du soir du ${pdv} (${d.date.split('-').reverse().join('/')}) validée par l’Administrateur ${auth.user.nom} après clôture par ${auth.displayName(d.closed.by)} — compte du soir ${fmt(r?.c.total ?? 0)}, bénéfice ${fmtSigned(r?.benef ?? 0)}` });
    ui.notify(`Clôture du soir du ${pdv} validée.`);
  };
  return (
    <div className="card stack">
      <div className="h3"><Icon name="check" /> Clôtures du soir à valider <Badge tone="wait">{todo.length}</Badge></div>
      <p className="sub">Après vérification, validez le compte du soir : double trace Agent + Admin dans le journal d’audit. Vous ne modifiez jamais les déclarations de l’agent.</p>
      <div className="scroll"><table>
        <thead><tr><th>PDV</th><th>Date</th><th>Clôturée par</th><th className="n">Compte soir</th><th className="n">Bénéfice</th><th>Écart résiduel</th><th /></tr></thead>
        <tbody>{todo.slice(0, 12).map(({ pdv, d }) => { const r = app.calcBy[pdv]?.[d.date]; return (
          <tr key={`${pdv}${d.date}`}><td className="wh strong">{pdv}</td><td>{d.date.split('-').reverse().join('/')}</td><td>{auth.displayName(d.closed.by)}</td>
            <td className="n">{r ? fmt(r.c.total) : '—'}</td><td className="n">{r ? fmtSigned(r.benef) : '—'}</td><td>{r ? <Ecart value={r.residuel} /> : '—'}</td>
            <td className="nowrap"><button className="btn b sm" onClick={() => { app.actions.setPdv(pdv); ui.setDate(d.date); ui.go('commissions'); }}>Examiner</button> <ConfirmButton className="btn g sm" confirmLabel="Confirmer" onConfirm={() => validate({ pdv, d })}><Icon name="check" />VALIDER LA CLÔTURE DU SOIR</ConfirmButton></td></tr>); })}</tbody>
      </table></div>
    </div>
  );
}

export default function SupervisionPage() {
  const app = useApp();
  const auth = useAuth();
  const ui = useUI();
  const date = ui.date;
  const staff = Object.values(app.users).filter((u) => u.role === 'collab' && u.statut === 'valide');
  const rows = app.pdvs.map((p) => {
    const day = app.daysBy[p.id]?.[date];
    const r = app.calcBy[p.id]?.[date];
    const agents = staff.filter((u) => (app.punches[u.id]?.[date]?.pdv || (app.punches[u.id]?.[date]?.start ? 'PDV-01' : null)) === p.id);
    const entPending = Object.values(app.proofs).filter((x) => x.kind === 'entraide' && (x.fromPdv === p.id || x.toPdv === p.id) && x.date === date && !['valide', 'rejete'].includes(x.status)).length;
    return { p, day, r, agents, entPending };
  });
  const toSupervise = pendingFor(app.proofs, auth.user, app.agentOf);
  const balances = entraideBalances(app.proofs);
  const sum = (k) => rows.reduce((a, x) => a + (x.r ? x.r[k] : 0), 0);
  const open = (id, page) => { app.actions.setPdv(id); ui.go(page); };
  const recent = app.audit.slice(-12).reverse();

  return (
    <>
      <div className="lockbar info"><Icon name="shield" /><span><b>Supervision en lecture seule.</b> Vous voyez toutes les caisses en temps réel ; vous ne pouvez pas modifier les saisies ni les fiches des collaborateurs. Pour intervenir : dispatch du compte du matin, déverrouillage sur demande, Messagerie, observations sur les journées clôturées, validation ou rejet des preuves et entraides.</span></div>
      <PendingApprovals />
      <MorningDispatch />
      <TxRequests scope="all" />
      <EveningToValidate />
      <div className="kpis">
        <Stat label="Points de vente" value={app.pdvs.filter((p) => p.actif !== false).length} sub={`${rows.filter((x) => x.day).length} caisse(s) ouverte(s) le ${date}`} tone="wh" icon="vault" />
        <Stat label="Bénéfice cumulé du jour" value={fmtSigned(sum('benef'))} sub="Tous PDV" tone={sum('benef') < 0 ? 'rd' : 'em'} icon="chart" />
        <Stat label="Commission du jour" value={fmt(sum('comm'))} sub="Σ frais PDV + Σ commissions + bonus" tone="pu" icon="coins" />
        <Stat label="À superviser" value={toSupervise.length} sub="Preuves et entraides" tone={toSupervise.length ? 'am' : 'em'} icon="bell" />
      </div>
      <div className="card stack">
        <div className="between">
          <div><div className="h3">Caisses — {cap1(longDate(date))}</div><p className="sub">Changez la date de session pour consulter un autre jour. « Voir » ouvre la caisse du PDV en consultation.</p></div>
        </div>
        <div className="scroll">
          <table>
            <thead><tr><th>Point de vente</th><th>Agents en service</th><th>État</th><th className="n">Compte matin</th><th className="n">Compte soir</th><th className="n">Bénéfice</th><th className="n">Commission</th><th className="n">Écart résiduel</th><th>Entraide</th><th /></tr></thead>
            <tbody>
              {rows.map(({ p, day, r, agents, entPending }) => (
                <tr key={p.id}>
                  <td className="wh strong nowrap">{p.id}<div className="sub">{p.nom}{p.actif === false ? ' · inactif' : ''}</div></td>
                  <td>{agents.length ? agents.map((u) => { const pu = app.punches[u.id][date]; return <div key={u.id} className="nowrap">{u.nom} <span className="dim">{hm(pu.start)}{pu.finish ? ` → ${hm(pu.finish)}` : ''}</span></div>; }) : <span className="dim">—</span>}</td>
                  <td>{!day ? <Badge>Non ouverte</Badge> : day.closed ? <Badge tone="ok"><Icon name="lock" className="sm" /> Scellée</Badge> : day.validation ? <Badge tone="blue">Validée</Badge> : <Badge tone="wait">Ouverte</Badge>}</td>
                  <td className="n num">{r ? fmt(r.o.total) : '—'}</td>
                  <td className="n num">{r ? fmt(r.c.total) : '—'}</td>
                  <td className={`n num ${r && r.benef < 0 ? 'rd' : 'em'}`}>{r ? fmtSigned(r.benef) : '—'}</td>
                  <td className="n num">{r ? fmt(r.comm) : '—'}</td>
                  <td className="n num">{r ? <Ecart value={r.ecart} /> : '—'}</td>
                  <td className="nowrap">{r && (r.c.entOut || r.c.entIn) ? <><span className="am">+{fmt(r.c.entOut)}</span> / <span className="rd">−{fmt(r.c.entIn)}</span></> : <span className="dim">—</span>}{entPending ? <div><Badge tone="wait">{entPending} en cours</Badge></div> : null}</td>
                  <td className="nowrap"><button className="btn b sm" onClick={() => open(p.id, 'dashboard')}><Icon name="open" />Voir</button></td>
                </tr>
              ))}
              {!rows.length && <EmptyRow cols={10}>Aucun point de vente.</EmptyRow>}
            </tbody>
          </table>
        </div>
      </div>
      <div className="g2">
        <div className="card stack">
          <div className="between"><div className="h3 sm">À superviser</div><a className="link sm" href={pageHref('preuves')}>Toutes les preuves →</a></div>
          {toSupervise.length ? (
            <ul className="corrections">
              {toSupervise.slice(0, 8).map((p) => <li key={p.id}><Badge tone={PROOF_STATUS[p.status][0]}>{PROOF_STATUS[p.status][1]}</Badge> <b>{p.ref}</b> · {p.kind === 'entraide' ? `${p.fromPdv} → ${p.toPdv}` : p.pdv} · {fmt(p.montant)} — <a className="link sm" href={pageHref(p.kind === 'entraide' ? 'entraide' : 'preuves')} onClick={() => p.kind === 'entraide' && app.actions.setPdv(p.toPdv)}>traiter</a></li>)}
            </ul>
          ) : <p className="sub">Rien à superviser pour le moment.</p>}
          <div className="h3 sm">Soldes d’entraide entre PDV</div>
          {balances.length ? <ul className="corrections">{balances.map((b) => <li key={`${b.creditor}${b.debtor}`}><b>{b.debtor}</b> doit <b className="am">{fmt(b.amount)}</b> au <b>{b.creditor}</b></li>)}</ul> : <p className="sub">Aucun solde en cours.</p>}
        </div>
        <div className="card stack">
          <div className="h3 sm">Activité récente (journal inaltérable)</div>
          <ul className="corrections">
            {recent.length ? recent.map((e) => <li key={e.seq}><b>{dateTime(e.at)}</b> — {e.payload?.label || e.payload?.text || (e.kind === 'punch' ? `${auth.displayName(e.payload.uid)} : ${e.payload.action === 'start' ? 'START' : 'FINISH'} au ${e.payload.pdv || 'PDV-01'}` : e.kind)}</li>) : <li>Aucune activité.</li>}
          </ul>
        </div>
      </div>
    </>
  );
}
