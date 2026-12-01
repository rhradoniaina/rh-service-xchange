// Compte du matin (ouverture du shift) — v1.7.
// Agent : prend connaissance du compte dispatché par le gérant, peut « Reprendre hier soir »,
// SIGNALER un écart, puis VALIDER : le compte du matin est alors verrouillé (irréversible
// sans déverrouillage accordé par le gérant).
// Gérant : suit l'état, lit les signalements et accorde les déverrouillages demandés.
import { useState } from 'react';
import Icon from '../ui/Icon.jsx';
import { Badge, ConfirmButton, MoneyInput } from '../ui/Primitives.jsx';
import { useApp } from '../../store/AppStore.jsx';
import { useAuth } from '../../store/AuthStore.jsx';
import { useUI } from '../../store/UIStore.jsx';
import { compareMorning } from '../../services/morning.js';
import { clone, dateTime, fmt, fmtSigned, longDate } from '../../utils/format.js';
import { pageHref } from '../../pages.config.js';

const dd = (d) => String(d).split('-').reverse().join('/');

/** État du compte du matin du PDV suivi pour une date. */
export function useMorning(date) {
  const app = useApp();
  const ms = app.morningOf(app.pdv, date);
  const day = app.days[date];
  const prevKey = Object.keys(app.days).filter((k) => k < date).sort().pop();
  return { ms, day, prev: prevKey ? app.days[prevKey] : null, prevKey };
}

export function MorningStatus({ ms }) {
  if (ms.locked) return <Badge tone="ok"><Icon name="lock" className="sm" /> Matin validé · verrouillé</Badge>;
  if (ms.unlocks.length) return <Badge tone="wait">Matin déverrouillé — à revalider</Badge>;
  return <Badge tone="wait">Matin à valider</Badge>;
}

/** Bandeau compact, affiché en tête des pages de caisse. */
export function MorningBar({ date }) {
  const auth = useAuth();
  const { ms, day } = useMorning(date);
  const ui = useUI();
  if (!day || day.closed) return null;
  const pending = ms.pendingRequest;
  if (ms.locked) {
    if (ui.side !== 'o' && !pending) return null;
    return (
      <div className="lockbar info morning-bar">
        <Icon name="lock" />
        <span>Compte du matin validé par {auth.displayName(ms.validated.payload.by)} le {dateTime(ms.validated.at)} — <b>verrouillé</b>.{pending ? ' Demande de déverrouillage en attente du gérant.' : ' Toute modification passe par une demande de déverrouillage au gérant.'}</span>
        <a className="link sm" href={pageHref('virtuels')} style={{ marginLeft: 'auto' }}>Compte du matin →</a>
      </div>
    );
  }
  return (
    <div className="lockbar warn morning-bar">
      <Icon name="alert" />
      <span>{auth.isAdmin ? 'Compte du matin pas encore validé par l’agent.' : <>Compte du matin <b>à vérifier et VALIDER</b> pour démarrer officiellement votre shift.</>}{ms.dispatch ? ` Dispatch du gérant reçu le ${dateTime(ms.dispatch.at)}.` : ''}</span>
      <a className="link sm" href={pageHref('virtuels')} style={{ marginLeft: 'auto' }}>{auth.isAdmin ? 'Voir →' : 'Vérifier et valider →'}</a>
    </div>
  );
}

/** Écart d'un signalement (ancien format : un seul poste ; v1.7 : plusieurs lignes). */
export function signalLines(p) {
  if (Array.isArray(p.lignes) && p.lignes.length) return p.lignes;
  return [{ poste: p.poste, label: p.posteLabel, attendu: p.attendu, constate: p.montant, ecart: (p.montant || 0) - (p.attendu || 0) }];
}
export const signalText = (p) => signalLines(p).map((l) => `${l.label} : dispatché ${fmt(l.attendu)}, constaté ${fmt(l.constate)} (${fmtSigned(l.ecart)})`).join(' ; ');

/** SIGNALER : écarts détaillés poste par poste (espèces, chaque solde, fonds de tiers). */
function SignalForm({ cmp, onSend, onCancel }) {
  const [vals, setVals] = useState(() => Object.fromEntries(cmp.rows.map((r) => [r.key, r.s])));
  const [motif, setMotif] = useState('');
  const lines = cmp.rows.map((r) => ({ poste: r.key, label: r.label, attendu: r.d, constate: Math.round(+vals[r.key] || 0), ecart: Math.round(+vals[r.key] || 0) - r.d }));
  const gaps = lines.filter((l) => l.ecart);
  const tot = gaps.reduce((a, l) => a + l.ecart, 0);
  return (
    <div className="corr-form morning-signal">
      <p className="sub">Indiquez ce que vous constatez réellement pour chaque poste. Seules les lignes en écart sont envoyées au gérant (journal inaltérable et notifications). Vos montants de caisse ne changent pas.</p>
      <div className="scroll">
        <table className="morning-cmp signal-lines">
          <thead><tr><th>Poste</th><th className="n">Dispatché</th><th className="n">Constaté</th><th className="n">Écart</th></tr></thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.poste}>
                <td>{l.label}</td><td className="n">{fmt(l.attendu)}</td>
                <td className="n" style={{ width: 160 }}><MoneyInput value={vals[l.poste]} onChange={(v) => setVals((x) => ({ ...x, [l.poste]: v }))} label={`Constaté ${l.label}`} /></td>
                <td className={`n ${l.ecart ? (l.ecart < 0 ? 'bad' : 'warn') : 'ok'}`}>{l.ecart ? fmtSigned(l.ecart) : '✓'}</td>
              </tr>
            ))}
            <tr className="strong"><td>Total des écarts</td><td /><td /><td className={`n ${tot < 0 ? 'bad' : tot > 0 ? 'warn' : 'ok'}`}>{tot ? fmtSigned(tot) : '—'}</td></tr>
          </tbody>
        </table>
      </div>
      <textarea className="inp txt" rows={2} value={motif} placeholder="Motif / détail : ex. il manque 1 billet de 20 000 Ar dans l’enveloppe" onChange={(e) => setMotif(e.target.value)} />
      <div className="acts">
        <button type="button" className="btn r" onClick={() => onSend({ lignes: gaps, motif: motif.trim(), total: tot })}><Icon name="alert" />Envoyer le signalement{gaps.length ? ` (${gaps.length} poste${gaps.length > 1 ? 's' : ''})` : ''}</button>
        <button type="button" className="btn b" onClick={onCancel}>Annuler</button>
      </div>
    </div>
  );
}

/** Panneau complet (Comptes virtuels, Tableau de bord). */
export default function MorningPanel({ date, editable }) {
  const app = useApp();
  const auth = useAuth();
  const ui = useUI();
  const { ms, day, prev, prevKey } = useMorning(date);
  const [signal, setSignal] = useState(false);
  const [askUnlock, setAskUnlock] = useState(false);
  const [reason, setReason] = useState('');
  if (!day) return null;
  const dispatched = ms.dispatch?.payload?.o;
  const cmp = compareMorning(dispatched || day.o, day.o);
  const canAct = editable && !auth.isAdmin && !day.closed;
  const base = { date, pdv: app.pdv, by: auth.user.id };
  const who = `${auth.user.nom}${auth.user.matricule ? ` (${auth.user.matricule})` : ''}`;

  const setMorning = async (o, msg) => {
    try {
      await app.actions.updateDay(date, (d) => { d.o = clone(o); });
      ui.notify(msg);
    } catch (e) { ui.notify(e.message, true); }
  };
  const sendSignal = async (s) => {
    if (!s.lignes.length && s.motif.length < 5) return ui.notify('Indiquez au moins un écart ou le motif du signalement (5 caractères minimum).', true);
    const attendu = s.lignes.reduce((a, l) => a + l.attendu, 0), montant = s.lignes.reduce((a, l) => a + l.constate, 0);
    const payload = { ...base, action: 'signal', lignes: s.lignes, motif: s.motif || 'Écart constaté', total: s.total, poste: s.lignes.length === 1 ? s.lignes[0].poste : 'multi', posteLabel: s.lignes.length === 1 ? s.lignes[0].label : `${s.lignes.length} poste(s)`, attendu, montant };
    await app.actions.append('morning', { ...payload, text: `Incohérence signalée par ${who} au ${app.pdv}, matin du ${dd(date)} — ${s.lignes.length ? signalText(payload) : 'sans écart chiffré'}${s.total ? ` — total ${fmtSigned(s.total)}` : ''}. Motif : ${payload.motif}` });
    setSignal(false);
    ui.notify('Signalement envoyé au gérant.');
  };
  const validate = async () => {
    // Écart avec le dispatch non signalé : un signalement automatique part avec la validation.
    const lastSignal = ms.signals[ms.signals.length - 1];
    if (dispatched && !cmp.same && !(lastSignal && (!ms.dispatch || lastSignal.seq > ms.dispatch.seq))) {
      const gaps = cmp.rows.filter((r) => r.diff).map((r) => `${r.label} ${fmtSigned(r.diff)}`).join(', ');
      const lignes = cmp.rows.filter((r) => r.diff).map((r) => ({ poste: r.key, label: r.label, attendu: r.d, constate: r.s, ecart: r.diff }));
      await app.actions.append('morning', { ...base, action: 'signal', auto: true, lignes, total: cmp.total.diff, poste: 'multi', posteLabel: cmp.total.label, attendu: cmp.total.d, montant: cmp.total.s, motif: `Écart constaté à la validation : ${gaps}`,
        text: `Écart automatique à la validation du matin (${app.pdv}, ${dd(date)}) par ${who} : dispatché ${fmt(cmp.total.d)}, validé ${fmt(cmp.total.s)} (${fmtSigned(cmp.total.diff)}) — ${gaps}` });
    }
    await app.actions.append('morning', { ...base, action: 'validate', o: clone(day.o), total: cmp.total.s, dispatchSeq: ms.dispatch?.seq || null, ecart: dispatched ? cmp.total.diff : 0,
      text: `Compte du matin validé et verrouillé par ${who} au ${app.pdv} (${dd(date)}) : ${fmt(cmp.total.s)}${dispatched ? ` — dispatché ${fmt(cmp.total.d)}, écart ${fmtSigned(cmp.total.diff)}` : ' — sans dispatch du gérant'}` });
    ui.notify('Compte du matin validé : il est verrouillé. Bon shift !');
  };
  const requestUnlock = async () => {
    if (reason.trim().length < 5) return ui.notify('Expliquez pourquoi le compte du matin doit être modifié (5 caractères minimum).', true);
    await app.actions.append('morning', { ...base, action: 'unlock-request', motif: reason.trim(), text: `Demande de déverrouillage du compte du matin (${app.pdv}, ${dd(date)}) par ${who} : ${reason.trim()}` });
    setReason(''); setAskUnlock(false);
    ui.notify('Demande de déverrouillage envoyée au gérant.');
  };
  const unlock = async () => {
    await app.actions.append('morning', { ...base, action: 'unlock', reqSeq: ms.pendingRequest?.seq || null, text: `Compte du matin du ${app.pdv} (${dd(date)}) déverrouillé par ${auth.user.nom}${ms.pendingRequest ? ` à la demande de ${auth.displayName(ms.pendingRequest.payload.by)}` : ''}` });
    ui.notify('Compte du matin déverrouillé : l’agent peut corriger puis revalider.');
  };

  return (
    <div className="card narrow stack morning">
      <div className="between">
        <div>
          <div className="h3"><Icon name="sun" /> Compte du matin — ouverture du shift</div>
          <p className="sub">{app.pdv} · {app.pdvName(app.pdv)} — {longDate(date)}</p>
        </div>
        <MorningStatus ms={ms} />
      </div>

      {ms.dispatch
        ? <p className="sub">Dispatché par <b>{auth.displayName(ms.dispatch.payload.by)}</b> le {dateTime(ms.dispatch.at)}{ms.dispatch.payload.note ? <> — « {ms.dispatch.payload.note} »</> : null}</p>
        : <p className="sub">Aucun dispatch du gérant pour ce jour : le compte du matin est celui que vous avez saisi{prev ? ' ou repris d’hier soir' : ''}.</p>}

      <div className="scroll">
        <table className="morning-cmp">
          <thead><tr><th>Poste</th>{dispatched && <th className="n">Dispatché</th>}<th className="n">Compté (matin)</th>{dispatched && <th className="n">Écart</th>}</tr></thead>
          <tbody>
            {cmp.rows.filter((r) => r.d || r.s).map((r) => (
              <tr key={r.key}><td>{r.label}</td>{dispatched && <td className="n">{fmt(r.d)}</td>}<td className="n">{fmt(r.s)}</td>{dispatched && <td className={`n ${r.diff ? (r.diff < 0 ? 'bad' : 'warn') : 'ok'}`}>{r.diff ? fmtSigned(r.diff) : '✓'}</td>}</tr>
            ))}
            <tr className="strong"><td>{cmp.total.label}</td>{dispatched && <td className="n">{fmt(cmp.total.d)}</td>}<td className="n">{fmt(cmp.total.s)}</td>{dispatched && <td className={`n ${cmp.total.diff ? (cmp.total.diff < 0 ? 'bad' : 'warn') : 'ok'}`}>{cmp.total.diff ? fmtSigned(cmp.total.diff) : '✓'}</td>}</tr>
          </tbody>
        </table>
      </div>

      {ms.locked ? (
        <div className="okline"><Icon name="lock" />Validé par {auth.displayName(ms.validated.payload.by)} le {dateTime(ms.validated.at)} : {fmt(ms.validated.payload.total)}. Compte du matin verrouillé.</div>
      ) : canAct ? (
        <>
          <p className="sub">Comptez les billets et vérifiez chaque solde (pages Billetage et Comptes virtuels, côté <b>Matin</b>). En cas d’écart avec le dispatch, <b>SIGNALER</b> (détail poste par poste). Sinon, <b>VALIDER</b> en un clic : le compte du matin est aussitôt verrouillé.</p>
          <div className="acts">
            {dispatched && !compareMorning(dispatched, day.o).same && <button type="button" className="btn b" onClick={() => setMorning(dispatched, 'Compte dispatché appliqué au matin : vérifiez-le.')}><Icon name="download" />Appliquer le dispatch</button>}
            {prev && <button type="button" className="btn g" title={`Clôture du ${dd(prevKey)}`} onClick={() => setMorning(prev.c, `Compte du matin repris de la clôture du ${dd(prevKey)}.`)}><Icon name="reset" />Reprendre hier soir</button>}
            <button type="button" className="btn r" onClick={() => setSignal((x) => !x)}><Icon name="alert" />SIGNALER</button>
            <button type="button" className="save" title="Un clic : valide et verrouille le compte du matin" onClick={validate}><Icon name="check" />VALIDER</button>
          </div>
          {dispatched && !cmp.same && <p className="hint bad">Écart de {fmtSigned(cmp.total.diff)} avec le dispatch : s’il n’est pas signalé, un signalement automatique partira au gérant avec la validation.</p>}
        </>
      ) : !auth.isAdmin && <p className="hint">{day.closed ? 'Journée clôturée.' : 'Pointez START sur ce point de vente pour valider le compte du matin.'}</p>}

      {signal && canAct && <SignalForm cmp={compareMorning(dispatched || day.o, day.o)} onSend={sendSignal} onCancel={() => setSignal(false)} />}

      {ms.locked && !auth.isAdmin && editable && (
        ms.pendingRequest
          ? <p className="hint">Demande de déverrouillage envoyée le {dateTime(ms.pendingRequest.at)} — en attente du gérant.</p>
          : askUnlock
            ? (
              <div className="corr-form">
                <textarea className="inp txt" rows={2} value={reason} placeholder="Pourquoi modifier le compte du matin ? Ex. : solde MVola mal recopié" onChange={(e) => setReason(e.target.value)} />
                <div className="acts">
                  <button type="button" className="save" onClick={requestUnlock}><Icon name="send" />Envoyer la demande</button>
                  <button type="button" className="btn b" onClick={() => setAskUnlock(false)}>Annuler</button>
                  <button type="button" className="btn r" onClick={() => setSignal(true)}><Icon name="alert" />SIGNALER plutôt</button>
                </div>
              </div>
            )
            : <div className="acts"><button type="button" className="btn y" onClick={() => setAskUnlock(true)}><Icon name="lock" />Demander le déverrouillage</button><button type="button" className="btn r" onClick={() => setSignal((x) => !x)}><Icon name="alert" />SIGNALER</button></div>
      )}

      {auth.isAdmin && ms.locked && !day.closed && (
        <div className={`lockbar ${ms.pendingRequest ? 'warn' : 'info'}`}>
          <Icon name="lock" />
          <span>{ms.pendingRequest ? <>Demande de {auth.displayName(ms.pendingRequest.payload.by)} ({dateTime(ms.pendingRequest.at)}) : « {ms.pendingRequest.payload.motif} »</> : 'Aucune demande de déverrouillage.'}</span>
          <ConfirmButton className="btn y" confirmLabel="Cliquez encore pour déverrouiller" onConfirm={unlock}>Déverrouiller</ConfirmButton>
        </div>
      )}

      {ms.signals.length > 0 && (
        <div>
          <div className="h3 sm">Signalements</div>
          <ul className="corrections">
            {ms.signals.map((e) => (
              <li key={e.seq}><b>{dateTime(e.at)}</b> · {auth.displayName(e.payload.by)}{e.payload.auto ? ' (automatique)' : ''} — {e.payload.motif}
                <ul>{signalLines(e.payload).map((l, i) => <li key={i}>{l.label} : dispatché {fmt(l.attendu)}, constaté {fmt(l.constate)} (<b>{fmtSigned(l.ecart)}</b>)</li>)}</ul>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
