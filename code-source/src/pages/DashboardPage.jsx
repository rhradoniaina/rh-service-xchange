import PunchPanel from '../components/pointage/PunchPanel.jsx';
import DayGuard from '../components/caisse/DayGuard.jsx';
import { Donut } from '../components/tableaux/Charts.jsx';
import { Stat, Badge, Ecart, ecartTone } from '../components/ui/Primitives.jsx';
import { VIRTUAL_ACCOUNTS } from '../constants.js';
import { useApp } from '../store/AppStore.jsx';
import { useAuth } from '../store/AuthStore.jsx';
import { fmt, fmtSigned, formatNumber, hm, today } from '../utils/format.js';
import { pageHref } from '../pages.config.js';

function TeamCard() {
  const app = useApp();
  const staff = Object.values(app.users).filter((u) => u.role === 'collab' && u.statut === 'valide');
  const t = today();
  return (
    <div className="card">
      <div className="between" style={{ marginBottom: 10 }}>
        <div className="h3 sm">Équipe aujourd’hui</div>
        <a className="link" href={pageHref('admin')}>Panneau Admin →</a>
      </div>
      {staff.length ? staff.map((u) => {
        const p = app.punches[u.id]?.[t] || {};
        return (
          <div className="op" key={u.id}>
            <span className="nm">{u.nom}</span>
            <span>{p.finish ? <Badge>Sorti à {hm(p.finish)}</Badge> : p.start ? <Badge tone="ok">En service depuis {hm(p.start)} · {p.pdv || 'PDV-01'}</Badge> : <Badge tone="wait">Pas encore arrivé</Badge>}</span>
          </div>
        );
      }) : <p className="sub">Aucun collaborateur validé pour le moment.</p>}
    </div>
  );
}

import SimulateurGuichet from '../components/simulateur/SimulateurGuichet.jsx';
import ExportZipCard from '../components/export/ExportZipCard.jsx';

export default function DashboardPage() {
  const app = useApp();
  const auth = useAuth();
  const tol = app.settings.tol;
  return (
    <>
      {!auth.isAdmin && <PunchPanel />}
      <DayGuard morning="full">
        {({ day, r }) => {
          const st = ecartTone(r.residuel);
          const parts = [
            { label: 'Espèces caisse', value: r.c.esp, color: '#10b981' },
            ...VIRTUAL_ACCOUNTS.map((v) => ({ label: v.label, value: day.c.v[v.key], color: v.color })),
            { label: 'Vola any @ olona', value: r.c.add, color: '#8b5cf6' },
          ];
          return (
            <>
              <div className={`verif ${st}`}>
                <div>
                  <div className="cap">Écart de caisse (bénéfice du jour) — caisse du soir − caisse du matin</div>
                  <div className="big num">{fmtSigned(r.benef)}</div>
                  <p>
                    Écart résiduel = écart de caisse ({fmtSigned(r.ecartCaisse)}) − Σ (frais PDV + commissions du registre) ({fmt(r.commTx)}){r.dep || r.retrait || r.bonus ? ', corrigé des dépenses, bonus et retrait' : ''}.
                    {r.residuel < 0 ? ' Recomptez billets et soldes, vérifiez le registre.' : r.residuel > 0 ? ' Une transaction ou un fonds de tiers est peut-être oublié.' : ''}
                  </p>
                </div>
                <div className="ec"><div className="cap">Écart résiduel</div><Ecart value={r.residuel} className="num" /><a className="link" href={pageHref('commissions')}>Voir le calcul →</a></div>
              </div>
              <div className="stats">
                <Stat label="Espèces caisse (soir)" value={fmt(r.c.esp)} sub={`${formatNumber(r.c.nb)} billets comptés`} tone="em" icon="money" />
                <Stat label="Total comptes virtuels" value={fmt(r.c.virt)} sub="6 puces UME / UV" tone="bl" icon="phone" />
                <Stat label="Vola any @ olona" value={fmt(r.c.add)} sub="Fonds chez tiers (+)" tone="am" icon="users" />
                <Stat label="Fonds à déduire" value={fmt(r.c.ded)} sub="Volan’olona aty amiko (−)" tone="rd" icon="minus" />
                <Stat label="Commission du jour" value={fmt(r.comm)} sub={`${r.tx.n} transaction(s) au registre`} tone="pu" icon="chart" />
                <Stat label="Compte total soir" value={fmt(r.c.total)} sub={`Matin : ${fmt(r.o.total)}`} tone="wh" icon="vault" glow />
              </div>
              <div className="g3">
                <div className="card span2">
                  <div className="between" style={{ marginBottom: 12 }}><div className="h3 sm">Répartition des actifs</div><span className="sub">Soir (clôture)</span></div>
                  <Donut parts={parts} />
                </div>
                <div className="card">
                  <div className="h3 sm" style={{ marginBottom: 14 }}>Détail par opérateur</div>
                  {VIRTUAL_ACCOUNTS.map((v) => (
                    <div className="op" key={v.key}>
                      <span className="nm"><i className="dt" style={{ background: v.color }} />{v.label}</span>
                      <span><b className="wh num">{fmt(day.c.v[v.key])}</b><span className="mv num">matin {fmt(day.o.v[v.key])}</span></span>
                    </div>
                  ))}
                  <div className="mini"><span>Dépenses du jour</span><b className="rd num">{fmt(r.dep)}</b></div>
                  <div className="mini"><span>Épargne cumulée</span><b className="em num">{fmt(r.cum)}</b></div>
                </div>
              </div>
            </>
          );
        }}
      </DayGuard>
      {!auth.isAdmin && <SimulateurGuichet />}
      {!auth.isAdmin && <ExportZipCard />}
      {auth.isAdmin && <TeamCard />}
    </>
  );
}
