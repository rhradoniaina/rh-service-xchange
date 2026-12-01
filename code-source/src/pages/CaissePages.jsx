// Caisse Matin / Soir : billetage, comptes virtuels, vola any @ olona, fonds à déduire.
import DayGuard from '../components/caisse/DayGuard.jsx';
import PunchPanel from '../components/pointage/PunchPanel.jsx';
import { useAuth } from '../store/AuthStore.jsx';
import { operatorLogo } from '../media.js';
import SideToggle, { sideName } from '../components/caisse/SideToggle.jsx';
import BilletageGrid from '../components/billetage/BilletageGrid.jsx';
import FundsTable from '../components/caisse/FundsTable.jsx';
import Icon from '../components/ui/Icon.jsx';
import { MoneyInput } from '../components/ui/Primitives.jsx';
import { VIRTUAL_ACCOUNTS } from '../constants.js';
import { useUI } from '../store/UIStore.jsx';
import { useApp } from '../store/AppStore.jsx';
import { Badge } from '../components/ui/Primitives.jsx';
import { PROOF_STATUS, proofForLine } from '../services/proofs.js';
import { uid } from '../utils/format.js';
import { clone, fmt, fmtSigned, formatNumber } from '../utils/format.js';

const Total = ({ label, value, tone = 'wh', hint }) => (
  <div className="foot between"><div><div className="sub">{label}</div>{hint && <div className="sub dim">{hint}</div>}</div><div className={`big num ${tone}`}>{value}</div></div>
);

export function BilletagePage() {
  const { side } = useUI();
  return (
    <DayGuard>
      {({ day, r, sideEditable: editable, update }) => {
        const other = side === 'o' ? 'c' : 'o';
        return (
          <div className="card narrow stack">
            <div className="between hd">
              <div><div className="h3">Décompte des billets de banque (MGA)</div><p className="sub">Quantité pour chaque coupure — {sideName(side)}</p></div>
              <div className="right"><div className="cap">Total espèces</div><div className="big em num">{fmt(r[side].esp)}</div></div>
            </div>
            <div className="between">
              <SideToggle />
              {side === 'c' && editable && <button className="btn g" onClick={() => update((d) => { d.c.b = clone(d.o.b); })}>Reprendre le billetage du matin</button>}
            </div>
            <BilletageGrid counts={day[side].b} disabled={!editable} onChange={(den, n) => update((d) => { d[side].b[den] = n; })} />
            <div className="foot between">
              <div className="sub" style={{ fontSize: 14 }}>
                Nombre total de billets : <b className="wh">{formatNumber(r[side].nb)}</b><br />
                {side === 'c' ? 'Matin' : 'Soir'} : {fmt(r[other].esp)} · différence soir − matin : {fmtSigned(r.c.esp - r.o.esp)}
              </div>
              <div className="right"><div className="cap">Total espèces en caisse</div><div className="big em num">{fmt(r[side].esp)}</div></div>
            </div>
          </div>
        );
      }}
    </DayGuard>
  );
}

export function VirtuelsPage() {
  const { side } = useUI();
  const auth = useAuth();
  // Page d'arrivée du collaborateur après connexion : le pointage START / FINISH y est accessible.
  return (
    <>
    {!auth.isAdmin && <PunchPanel />}
    <DayGuard morning="full">
      {({ day, r, sideEditable: editable, update }) => {
        const other = side === 'o' ? 'c' : 'o';
        const extra = Object.keys(day[side].v).filter((k) => !VIRTUAL_ACCOUNTS.some((v) => v.key === k) && (day.o.v[k] || day.c.v[k]));
        const accounts = [...VIRTUAL_ACCOUNTS, ...extra.map((k) => ({ key: k, label: k === 'commairtel' ? 'Comm Airtel (ancien)' : k, color: '#94a3b8' }))];
        return (
          <div className="card narrow stack">
            <div className="between">
              <div><div className="h3">Soldes des comptes virtuels (UME / UV)</div><p className="sub">Montants disponibles sur les puces — {sideName(side)}</p></div>
              <SideToggle />
            </div>
            <div className="g2">
              {accounts.map((v) => (
                <label key={v.key} className="vc" style={{ borderColor: `${v.color}66` }}>
                  <span className="t" style={{ color: v.color }}>{operatorLogo(v.key) ? <span className="op-logo"><img src={operatorLogo(v.key)} alt={v.label} /></span> : null}{v.label}</span>
                  <MoneyInput className="lg" value={day[side].v[v.key]} disabled={!editable} label={`Solde ${v.label}`} onChange={(n) => update((d) => { d[side].v[v.key] = n; })} />
                  <span className="h num">{side === 'c' ? 'Matin' : 'Soir'} : {fmt(day[other].v[v.key])}</span>
                </label>
              ))}
            </div>
            <Total label={`Total comptes virtuels — ${sideName(side)}`} value={fmt(r[side].virt)} tone="bl" />
            <Total label="Total 1 = soldes virtuels + billetage espèces" value={fmt(r[side].t1)} />
          </div>
        );
      }}
    </DayGuard>
    </>
  );
}

function FundsPage({ kind }) {
  const ui = useUI();
  const app = useApp();
  const { side } = ui;
  const plus = kind === 'add';
  // Chaque ligne de fonds peut recevoir une preuve (remise / règlement) supervisée par l'Admin.
  const proofCell = (date) => (line) => {
    const p = proofForLine(app.proofs, date, kind, line.id, app.pdv);
    if (p) return <Badge tone={PROOF_STATUS[p.status][0]}>{p.ref} · {PROOF_STATUS[p.status][1]}</Badge>;
    if (!(line.m > 0)) return <span className="hint">—</span>;
    return (
      <button type="button" className="btn b sm" onClick={() => {
        ui.setProofDraft({ kind: plus ? 'remise' : 'reglement', to: 'tiers', toName: line.n, montant: line.m, motif: `${plus ? 'Fonds confiés à' : 'Fonds de tiers en caisse :'} ${line.n || '—'}${line.r ? ` (${line.r})` : ''}`, link: { date, pdv: app.pdv, kind, lineId: line.id, label: `${line.n || '—'} · ${new Intl.NumberFormat('fr-FR').format(line.m)} Ar` } });
        ui.go('preuves');
      }}><Icon name="shield" />Émettre la preuve</button>
    );
  };
  return (
    <DayGuard>
      {({ day, r, sideEditable: editable, update }) => (
        <div className="card narrow stack">
          <div className="between">
            <div>
              <div className="h3">{plus ? 'Vola any @ olona — Volako any amin’olona (+)' : 'Fonds à déduire — Volan’olona aty amiko (−)'}</div>
              <p className="sub">{plus ? 'Argent de la caisse confié à des tiers ou agents : il s’ajoute au compte total.' : 'Argent présent en caisse qui appartient à des tiers : il se retire du compte total.'} — {sideName(side)}</p>
            </div>
            {editable && <button className={`btn ${plus ? 'y' : 'r'}`} onClick={() => update((d) => { d[side][kind].push({ id: uid(), n: '', m: 0, r: '' }); })}><Icon name="plus" />Ajouter une ligne</button>}
          </div>
          <div className="between">
            <SideToggle />
            {side === 'c' && editable && <button className="btn g" onClick={() => update((d) => { d.c[kind] = clone(d.o[kind]).map((l) => ({ ...l, id: uid() })); })}>Reprendre la liste du matin</button>}
          </div>
          <FundsTable rows={day[side][kind]} disabled={!editable} placeholder={plus ? 'Avance, attente…' : 'Dépôt client, R F…'} proofCell={side === 'c' ? proofCell(day.date) : null} onChange={(rows) => update((d) => { d[side][kind] = rows; })} />
          <Total label={plus ? 'Total vola any @ olona' : 'Total fonds à déduire'} value={fmt(r[side][kind])} tone={plus ? 'am' : 'rd'} />
          <Total label={`Compte total ${sideName(side)}`} hint="Total 1 − fonds à déduire + vola any @ olona" value={fmt(r[side].total)} />
        </div>
      )}
    </DayGuard>
  );
}
export const VolaPage = () => <FundsPage kind="add" />;
export const DeduirePage = () => <FundsPage kind="ded" />;
