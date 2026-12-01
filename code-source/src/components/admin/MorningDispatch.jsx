// Dispatch du compte du matin par le gérant (Supervision) — v1.7.
// Le gérant prépare le fonds de caisse en espèces et les soldes Mobile Money remis à un point
// de vente pour une date. Le dispatch est écrit au journal inaltérable ; il ne touche jamais la
// journée de l'agent (non-ingérence) : c'est l'agent qui le charge, le compte, le SIGNALE ou le VALIDE.
// Le gérant suit aussi ici les validations, les signalements et les demandes de déverrouillage.
import { useEffect, useMemo, useState } from 'react';
import Icon from '../ui/Icon.jsx';
import { Badge, ConfirmButton, MoneyInput } from '../ui/Primitives.jsx';
import BilletageGrid from '../billetage/BilletageGrid.jsx';
import FundsTable from '../caisse/FundsTable.jsx';
import { useApp } from '../../store/AppStore.jsx';
import { useAuth } from '../../store/AuthStore.jsx';
import { useUI } from '../../store/UIStore.jsx';
import { VIRTUAL_ACCOUNTS } from '../../constants.js';
import { calcSide, normSide } from '../../services/calc.js';
import { MorningStatus, signalText } from '../caisse/MorningPanel.jsx';
import { clone, dateTime, fmt, fmtSigned, uid } from '../../utils/format.js';

const dd = (d) => String(d).split('-').reverse().join('/');

export default function MorningDispatch() {
  const app = useApp();
  const auth = useAuth();
  const ui = useUI();
  const date = ui.date;
  const actifs = app.pdvs.filter((p) => p.actif !== false);
  const [pdv, setPdv] = useState(actifs[0]?.id || app.pdv);
  const [open, setOpen] = useState(false);
  const ms = app.morningOf(pdv, date);
  const lastClosing = useMemo(() => {
    const days = app.daysBy[pdv] || {};
    const k = Object.keys(days).filter((x) => x < date).sort().pop();
    return k ? { date: k, side: days[k].c } : null;
  }, [app.daysBy, pdv, date]);
  const initial = () => normSide(ms.dispatch?.payload?.o || lastClosing?.side || {});
  const [draft, setDraft] = useState(initial);
  const [note, setNote] = useState('');
  // Changement de PDV ou de date : on repart du dernier dispatch, sinon de la clôture précédente.
  useEffect(() => { setDraft(initial()); setNote(ms.dispatch?.payload?.note || ''); }, [pdv, date, ms.dispatch?.seq]);
  const tot = calcSide(draft);
  const set = (fn) => setDraft((d) => { const n = clone(d); fn(n); return n; });

  const send = async () => {
    if (ms.locked) return ui.notify('L’agent a déjà validé ce compte du matin : déverrouillez-le d’abord.', true);
    await app.actions.append('dispatch', { date, pdv, by: auth.user.id, o: clone(draft), total: tot.total, note: note.trim(),
      text: `Compte du matin du ${dd(date)} dispatché vers ${pdv} (${app.pdvName(pdv)}) par ${auth.user.nom} : ${fmt(tot.total)} — espèces ${fmt(tot.esp)}, virtuels ${fmt(tot.virt)}, fonds à déduire ${fmt(tot.ded)}, vola any @ olona ${fmt(tot.add)}` });
    ui.notify(`Compte du matin dispatché vers ${pdv} : ${fmt(tot.total)}`);
    setOpen(false);
  };
  const unlock = async (p, st) => {
    await app.actions.append('morning', { date, pdv: p, by: auth.user.id, action: 'unlock', reqSeq: st.pendingRequest?.seq || null,
      text: `Compte du matin du ${p} (${dd(date)}) déverrouillé par ${auth.user.nom}${st.pendingRequest ? ` à la demande de ${auth.displayName(st.pendingRequest.payload.by)}` : ''}` });
    ui.notify(`Compte du matin du ${p} déverrouillé.`);
  };

  return (
    <div className="card stack morning-dispatch">
      <div className="between">
        <div><div className="h3"><Icon name="sun" /> Compte du matin — dispatch et suivi ({dd(date)})</div>
          <p className="sub">Préparez le fonds de caisse et les soldes remis à chaque point de vente. L’agent le vérifie, peut le SIGNALER, puis le VALIDE : il est alors verrouillé.</p></div>
        <button type="button" className={`btn ${open ? 'b' : 'y'}`} onClick={() => setOpen((x) => !x)}><Icon name={open ? 'up' : 'plus'} />{open ? 'Fermer' : 'Préparer un dispatch'}</button>
      </div>

      <div className="scroll">
        <table>
          <thead><tr><th>Point de vente</th><th>Dispatch</th><th className="n">Montant dispatché</th><th>Compte du matin</th><th>Signalements</th><th /></tr></thead>
          <tbody>
            {actifs.map((p) => {
              const st = app.morningOf(p.id, date);
              const day = app.daysBy[p.id]?.[date];
              const last = st.signals[st.signals.length - 1];
              return (
                <tr key={p.id}>
                  <td><b>{p.id}</b> · {p.nom}</td>
                  <td>{st.dispatch ? `${dateTime(st.dispatch.at)}` : <span className="hint">—</span>}</td>
                  <td className="n">{st.dispatch ? fmt(st.dispatch.payload.total) : ''}</td>
                  <td>{!day ? <Badge>Caisse non ouverte</Badge> : day.closed ? <Badge tone="ok">Journée scellée</Badge> : <MorningStatus ms={st} />}
                    {st.validated && <div className="hint">par {auth.displayName(st.validated.payload.by)} · {fmt(st.validated.payload.total)}{st.validated.payload.ecart ? ` (écart ${fmtSigned(st.validated.payload.ecart)})` : ''}</div>}</td>
                  <td>{st.signals.length ? <><Badge tone="off">{st.signals.length}</Badge> <span className="hint">{signalText(last.payload)} — {last.payload.motif}</span></> : <span className="hint">—</span>}</td>
                  <td className="nowrap">
                    {st.pendingRequest && <div className="hint">Demande : « {st.pendingRequest.payload.motif} »</div>}
                    {st.locked && !day?.closed && <ConfirmButton className={`btn ${st.pendingRequest ? 'y' : 'b'} sm`} confirmLabel="Confirmer" onConfirm={() => unlock(p.id, st)}><Icon name="lock" />Déverrouiller</ConfirmButton>}
                    {!st.locked && !day?.closed && <button type="button" className="btn b sm" onClick={() => { setPdv(p.id); setOpen(true); }}>{st.dispatch ? 'Modifier' : 'Dispatcher'}</button>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {open && (
        <div className="stack dispatch-form">
          <div className="acts">
            <label className="fld m0"><span>Point de vente</span>
              <select className="inp txt" value={pdv} onChange={(e) => setPdv(e.target.value)}>{actifs.map((p) => <option key={p.id} value={p.id}>{p.id} · {p.nom}</option>)}</select>
            </label>
            {lastClosing && <button type="button" className="btn g" onClick={() => setDraft(normSide(lastClosing.side))}><Icon name="reset" />Reprendre la clôture du {dd(lastClosing.date)}</button>}
            <button type="button" className="btn b" onClick={() => setDraft(normSide({}))}>Remettre à zéro</button>
          </div>
          {ms.locked && <div className="lockbar warn"><Icon name="lock" /><span>Ce compte du matin est déjà validé et verrouillé par l’agent : déverrouillez-le avant de dispatcher à nouveau.</span></div>}
          <div className="h3 sm">Fonds de caisse en espèces</div>
          <BilletageGrid counts={draft.b} disabled={ms.locked} onChange={(den, n) => set((d) => { d.b[den] = n; })} />
          <div className="h3 sm">Soldes initiaux Mobile Money</div>
          <div className="g2">
            {VIRTUAL_ACCOUNTS.map((v) => (
              <label key={v.key} className="vc" style={{ borderColor: `${v.color}66` }}>
                <span className="t" style={{ color: v.color }}>{v.label}</span>
                <MoneyInput className="lg" value={draft.v[v.key]} disabled={ms.locked} label={`Solde ${v.label}`} onChange={(n) => set((d) => { d.v[v.key] = n; })} />
              </label>
            ))}
          </div>
          <div className="between">
            <div><div className="h3 sm">Vola any @ olona (+) — fonds confiés à des tiers</div><p className="sub">S’ajoute au compte total dispatché.</p></div>
            <button type="button" className="btn y sm" disabled={ms.locked} onClick={() => set((d) => { d.add.push({ id: uid(), n: '', m: 0, r: '' }); })}><Icon name="plus" />Ajouter une ligne</button>
          </div>
          <FundsTable rows={draft.add} disabled={ms.locked} placeholder="Avance, attente…" onChange={(rows) => set((d) => { d.add = rows; })} />
          <div className="between">
            <div><div className="h3 sm">Fonds à déduire (−) — Volan’olona aty amiko</div><p className="sub">Argent en caisse qui appartient à des tiers : se retire du compte total dispatché.</p></div>
            <button type="button" className="btn r sm" disabled={ms.locked} onClick={() => set((d) => { d.ded.push({ id: uid(), n: '', m: 0, r: '' }); })}><Icon name="plus" />Ajouter une ligne</button>
          </div>
          <FundsTable rows={draft.ded} disabled={ms.locked} placeholder="Dépôt client, R F…" onChange={(rows) => set((d) => { d.ded = rows; })} />
          <label className="fld m0"><span>Note pour l’agent (facultatif)</span><input className="inp txt" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex. : enveloppe remise par Rakoto à 7 h 30" /></label>
          <div className="foot between">
            <div className="sub">Espèces {fmt(tot.esp)} + virtuels {fmt(tot.virt)} = Total 1 {fmt(tot.t1)}<br />− fonds à déduire {fmt(tot.ded)} + vola any @ olona {fmt(tot.add)}</div>
            <div className="right"><div className="cap">Compte total dispatché</div><div className="big em num">{fmt(tot.total)}</div></div>
          </div>
          <div className="acts"><button type="button" className="save" disabled={ms.locked} onClick={send}><Icon name="send" />Dispatcher vers {pdv}</button></div>
        </div>
      )}
    </div>
  );
}
