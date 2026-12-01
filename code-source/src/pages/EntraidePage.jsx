// Entraide inter-points de vente : un PDV avance des espèces ou du solde (MVola, Airtel…)
// à un autre PDV en manque. Chaque mouvement est une preuve « entraide » du journal
// inaltérable : émise par un agent du PDV émetteur, confirmée ou contestée par un agent
// du PDV récepteur, puis validée ou rejetée par l'Administrateur — qui supervise sans
// jamais saisir lui-même un mouvement (non-ingérence).
//
// Effet sur la caisse (soir du jour du mouvement) :
//   PDV émetteur : + montant (fonds sortis, créance sur l'autre PDV) — sauf rejet ;
//   PDV récepteur : − montant (argent d'un autre PDV en caisse) — sauf contestation ou rejet.
// À la clôture, ces montants sont figés dans la journée scellée.
import { useEffect, useMemo, useState } from 'react';
import Icon from '../components/ui/Icon.jsx';
import { Badge, EmptyRow, MoneyInput, Stat } from '../components/ui/Primitives.jsx';
import { ProofCard, ProofReceipt } from './PreuvesPage.jsx';
import { useApp } from '../store/AppStore.jsx';
import { useAuth } from '../store/AuthStore.jsx';
import { useUI } from '../store/UIStore.jsx';
import { ENTRAIDE_NATURES, PROOF_STATUS, entraideBalances, entraideCounts, pendingFor } from '../services/proofs.js';
import { downloadFile, toCSV } from '../services/files.js';
import { dateTime, fmt, today, uid } from '../utils/format.js';

function EmitEntraide() {
  const app = useApp();
  const auth = useAuth();
  const ui = useUI();
  const others = app.pdvs.filter((p) => p.id !== app.pdv && p.actif !== false);
  const blank = { toPdv: others[0]?.id || '', to: '', nature: 'Espèces', montant: 0, motif: '' };
  const [f, setF] = useState(blank);
  const [err, setErr] = useState('');
  useEffect(() => { if (!others.some((p) => p.id === f.toPdv)) setF((x) => ({ ...x, toPdv: others[0]?.id || '', to: '' })); }, [app.pdv, others.length]);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const day = app.days[today()];
  const can = !auth.isAdmin && auth.inServiceHere && app.agentOf(auth.user.id, app.pdv) && day && !day.closed;
  const receivers = Object.values(app.users).filter((u) => u.role === 'collab' && u.statut === 'valide' && u.id !== auth.user.id && f.toPdv && app.agentOf(u.id, f.toPdv));

  const emit = async () => {
    if (!f.toPdv) return setErr('Choisissez le point de vente qui reçoit.');
    if (!(f.montant > 0)) return setErr('Indiquez le montant.');
    if (f.motif.trim().length < 3) return setErr('Indiquez le motif (ex. : manque d’espèces pour retraits).');
    setErr('');
    const montant = Math.round(f.montant);
    await app.actions.append('proof', {
      id: uid(), action: 'emit', by: auth.user.id, kind: 'entraide', pdv: app.pdv, fromPdv: app.pdv, toPdv: f.toPdv, to: f.to || null,
      toName: f.to ? auth.displayName(f.to) : f.toPdv, montant, mode: f.nature, motif: f.motif.trim(), date: today(),
      label: `Entraide ${app.pdv} → ${f.toPdv} : ${fmt(montant)} (${f.nature}) envoyés par ${auth.user.nom}`,
    });
    setF({ ...blank, toPdv: f.toPdv });
    ui.notify(`Entraide envoyée au ${f.toPdv} : en attente de confirmation de réception.`);
  };

  if (auth.isAdmin) {
    return <div className="lockbar info"><Icon name="shield" /><span>Supervision : les mouvements d’entraide sont déclarés par l’agent du PDV qui envoie et confirmés par un agent du PDV qui reçoit. Vous les validez ou les rejetez ci-dessous, sans pouvoir en créer ni en modifier.</span></div>;
  }
  if (!others.length) return <div className="lockbar warn"><Icon name="users" /><span>Un seul point de vente est configuré : l’entraide sera possible dès que le gérant en ajoutera un second.</span></div>;
  return (
    <div className="card stack" id="entraide-form">
      <div><div className="h3">Envoyer de l’aide depuis le {app.pdv}</div><p className="sub">Déclarez la sortie au moment où les fonds partent. Le PDV récepteur confirme la réception, le superviseur valide. Le mouvement est définitif.</p></div>
      {!can && <div className="lockbar warn"><Icon name="lock" /><span>Pour envoyer de l’aide, soyez en service (START) sur ce point de vente, journée du jour ouverte et non clôturée.</span></div>}
      <div className="form three">
        <label><span className="fl">PDV récepteur</span>
          <select className="inp txt" value={f.toPdv} disabled={!can} onChange={(e) => setF((x) => ({ ...x, toPdv: e.target.value, to: '' }))}>
            {others.map((p) => <option key={p.id} value={p.id}>{p.id} · {p.nom}</option>)}
          </select>
        </label>
        <label><span className="fl">Agent qui reçoit (facultatif)</span>
          <select className="inp txt" value={f.to} disabled={!can} onChange={(e) => set('to', e.target.value)}>
            <option value="">Tout agent du {f.toPdv || 'PDV'}</option>
            {receivers.map((u) => <option key={u.id} value={u.id}>{u.nom}</option>)}
          </select>
        </label>
        <label><span className="fl">Nature</span>
          <select className="inp txt" value={f.nature} disabled={!can} onChange={(e) => set('nature', e.target.value)}>{ENTRAIDE_NATURES.map((n) => <option key={n}>{n}</option>)}</select>
        </label>
        <label><span className="fl">Montant (Ar)</span><MoneyInput value={f.montant} disabled={!can} onChange={(v) => set('montant', v)} label="Montant de l’entraide" /></label>
        <label className="full"><span className="fl">Motif</span><textarea className="inp txt" rows={2} disabled={!can} value={f.motif} onChange={(e) => set('motif', e.target.value)} placeholder="Ex. : plus d’espèces pour les retraits MVola, avance de solde Orange…" /></label>
      </div>
      {err && <div className="msg bad">{err}</div>}
      <div className="acts"><button className="save" disabled={!can} onClick={emit}><Icon name="send" />Envoyer l’entraide (définitif)</button></div>
    </div>
  );
}

export default function EntraidePage() {
  const app = useApp();
  const auth = useAuth();
  const [scope, setScope] = useState('pdv'); // 'pdv' | 'all' (superviseur)
  const [printId, setPrintId] = useState(null);
  useEffect(() => {
    if (!printId) return undefined;
    const t = setTimeout(() => { window.print(); setPrintId(null); }, 50);
    return () => clearTimeout(t);
  }, [printId]);
  const moves = useMemo(() => Object.values(app.proofs).filter((p) => p.kind === 'entraide')
    .filter((p) => (scope === 'all' && auth.isAdmin) || p.fromPdv === app.pdv || p.toPdv === app.pdv)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [app.proofs, app.pdv, scope, auth.isAdmin]);
  const todo = pendingFor(app.proofs, auth.user, app.agentOf).filter((p) => p.kind === 'entraide');
  const d = today();
  const outToday = moves.filter((p) => p.fromPdv === app.pdv && p.date === d && entraideCounts(p, 'out')).reduce((a, p) => a + p.montant, 0);
  const inToday = moves.filter((p) => p.toPdv === app.pdv && p.date === d && entraideCounts(p, 'in')).reduce((a, p) => a + p.montant, 0);
  const balances = entraideBalances(app.proofs).filter((b) => scope === 'all' || b.creditor === app.pdv || b.debtor === app.pdv);
  const exportCsv = () => downloadFile(`RHX_entraide_${scope === 'all' ? 'tous' : app.pdv}_${d}.csv`, toCSV(
    ['Reference', 'Horodatage', 'Journee', 'PDV_emetteur', 'PDV_recepteur', 'Nature', 'Montant', 'Emis_par', 'Recu_par', 'Statut', 'Supervise_par', 'Motif'],
    moves.map((p) => {
      const sup = p.history.find((h) => h.action === 'validate' || h.action === 'reject');
      return [p.ref, p.createdAt, p.date, p.fromPdv, p.toPdv, p.mode, p.montant, auth.displayName(p.from), p.answeredBy ? auth.displayName(p.answeredBy) : p.to ? auth.displayName(p.to) : '', PROOF_STATUS[p.status][1], sup ? auth.displayName(sup.by) : '', p.motif];
    }),
  ), 'text/csv');

  return (
    <>
      <div className="kpis">
        <Stat label={`Envoyé aujourd’hui (${app.pdv})`} value={fmt(outToday)} sub="Sorties : + au compte du soir" tone="am" icon="send" />
        <Stat label={`Reçu aujourd’hui (${app.pdv})`} value={fmt(inToday)} sub="Entrées : − au compte du soir" tone="rd" icon="down" />
        <Stat label="À traiter par moi" value={todo.length} tone={todo.length ? 'am' : 'em'} icon="bell" />
        <Stat label="Mouvements" value={moves.length} sub={scope === 'all' ? 'Tous les PDV' : app.pdv} tone="bl" icon="list" />
      </div>
      <EmitEntraide />
      {todo.length > 0 && (
        <div className="card stack">
          <div className="h3">À confirmer ou superviser</div>
          {todo.map((p) => <ProofCard key={p.id} p={p} onPrint={setPrintId} />)}
        </div>
      )}
      <div className="card stack">
        <div className="between">
          <div><div className="h3">Registre des entrées / sorties inter-PDV</div><p className="sub">Chaque ligne est définitive : PDV émetteur, PDV récepteur, nature, montant, agents et horodatage.</p></div>
          <div className="acts">
            {auth.isAdmin && <div className="tabs"><button className={scope === 'pdv' ? 'on' : ''} onClick={() => setScope('pdv')}>{app.pdv}</button><button className={scope === 'all' ? 'on' : ''} onClick={() => setScope('all')}>Tous les PDV</button></div>}
            <button className="btn b" onClick={exportCsv} disabled={!moves.length}><Icon name="down" />CSV</button>
          </div>
        </div>
        <div className="scroll">
          <table className="entraide-reg">
            <thead><tr><th>Horodatage</th><th>Réf.</th><th>Sens</th><th>Émetteur → récepteur</th><th>Nature</th><th className="n">Montant</th><th>Émis par</th><th>Reçu par</th><th>Statut</th><th /></tr></thead>
            <tbody>
              {moves.length ? moves.map((p) => {
                const [tone, label] = PROOF_STATUS[p.status];
                const sens = scope === 'all' ? '—' : p.fromPdv === app.pdv ? <Badge tone="wait">Sortie</Badge> : <Badge tone="blue">Entrée</Badge>;
                const recv = p.answeredBy || (p.history.find((h) => h.action === 'confirm' || h.action === 'dispute')?.by);
                return (
                  <tr key={p.id}>
                    <td className="nowrap">{dateTime(p.createdAt)}</td>
                    <td className="nowrap num">{p.ref}</td>
                    <td>{sens}</td>
                    <td className="nowrap wh">{p.fromPdv} → {p.toPdv}</td>
                    <td>{p.mode}</td>
                    <td className="n num">{fmt(p.montant)}</td>
                    <td>{auth.displayName(p.from)}</td>
                    <td>{recv ? auth.displayName(recv) : p.to ? <span className="dim">{auth.displayName(p.to)} (attendu)</span> : <span className="dim">—</span>}</td>
                    <td><Badge tone={tone}>{label}</Badge></td>
                    <td><button className="x ok" aria-label="Imprimer le bon" onClick={() => setPrintId(p.id)}><Icon name="file" /></button></td>
                  </tr>
                );
              }) : <EmptyRow cols={10}>Aucun mouvement d’entraide.</EmptyRow>}
            </tbody>
          </table>
        </div>
      </div>
      <div className="card stack">
        <div className="h3 sm">Soldes nets entre points de vente (mouvements confirmés ou validés)</div>
        {balances.length
          ? <ul className="corrections">{balances.map((b) => <li key={`${b.creditor}${b.debtor}`}><b>{b.debtor}</b> doit <b className="am">{fmt(b.amount)}</b> au <b>{b.creditor}</b> — à régler par une entraide en sens inverse.</li>)}</ul>
          : <p className="sub">Aucun solde en cours entre points de vente.</p>}
      </div>
      <ProofReceipt proof={printId ? app.proofs[printId] : null} />
    </>
  );
}
