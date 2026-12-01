// Encadre toutes les pages de caisse : création de la journée, verrouillage,
// et fournit la journée + ses calculs aux pages.
import { useState } from 'react';
import Icon from '../ui/Icon.jsx';
import { MoneyInput } from '../ui/Primitives.jsx';
import { useApp } from '../../store/AppStore.jsx';
import { useAuth } from '../../store/AuthStore.jsx';
import { useUI } from '../../store/UIStore.jsx';
import { emptyDay } from '../../services/calc.js';
import { ConfirmButton } from '../ui/Primitives.jsx';
import { clone, dateTime, fmt, fmtSigned, longDate, today } from '../../utils/format.js';
import MorningPanel, { MorningBar } from './MorningPanel.jsx';

const REASONS = {
  nostart: 'Choisissez votre point de vente et cliquez sur START (Tableau de bord ou Comptes virtuels) pour commencer votre shift et déverrouiller la saisie.',
  finished: 'Vous avez terminé votre journée (FINISH) : la saisie est fermée. Une erreur se signale ensuite par une note de correction, après la clôture.',
  otherday: 'Les collaborateurs ne saisissent que la journée du jour. Revenez à la date d’aujourd’hui pour modifier.',
  admin: 'Supervision en lecture seule : l’Administrateur suit la caisse sans pouvoir modifier les saisies des collaborateurs (règle de non-ingérence). Utilisez la Messagerie ou les Preuves & Signaux pour intervenir.',
  otherpdv: 'Vous avez pointé START sur un autre point de vente : vous ne pouvez saisir que dans cette caisse-là. Ce PDV est affiché en consultation.',
  notassigned: 'Vous n’êtes pas affecté à ce point de vente : consultation seulement.',
};

export function LockBar({ date }) {
  const app = useApp();
  const auth = useAuth();
  const d = app.days[date];
  const reason = auth.lockReason(date);
  if (!reason) return null;
  if (reason === 'closed') return <ClosedBar date={date} day={d} />;
  return <div className={`lockbar ${reason === 'admin' ? 'info' : 'warn'}`}><Icon name={reason === 'admin' ? 'shield' : 'lock'} /><span>{REASONS[reason]}</span></div>;
}

/**
 * Double validation du soir : l'agent a clôturé ; l'Administrateur valide à son tour le compte du soir
 * (VALIDER LA CLÔTURE DU SOIR). Double trace Agent + Admin dans le journal, sans réécrire la saisie.
 */
export function AdminCloseLine({ date, day }) {
  const app = useApp();
  const auth = useAuth();
  const ui = useUI();
  const e = app.adminClose?.[app.pdv]?.[date];
  const r = app.calc[date];
  const validate = async () => {
    await app.actions.adminClose({ date, pdv: app.pdv, by: auth.user.id, hash: day.closed?.hash || app.seals[date]?.payload?.hash || '', agent: day.closed?.by || '', total: r?.c.total ?? 0, benef: r?.benef ?? 0, ecart: r?.residuel ?? 0,
      text: `Clôture du soir du ${app.pdv} (${date.split('-').reverse().join('/')}) validée par l’Administrateur ${auth.user.nom} après clôture par ${auth.displayName(day.closed?.by)} — compte du soir ${fmt(r?.c.total ?? 0)}, bénéfice ${fmtSigned(r?.benef ?? 0)}` });
    ui.notify('Clôture du soir validée par l’Administrateur (double trace Agent + Admin).');
  };
  if (e) return <div className="okline admin-close"><Icon name="check" />Clôture du soir validée par l’Administrateur {auth.displayName(e.payload.by)} le {dateTime(e.at)} — empreinte {e.hash.slice(0, 12)}… (double trace Agent + Admin).</div>;
  if (!auth.isAdmin) return <div className="hint">En attente de la validation du compte du soir par l’Administrateur.</div>;
  return (
    <div className="acts">
      <ConfirmButton className="save" confirmLabel="Cliquez encore pour valider" onConfirm={validate}><Icon name="check" />VALIDER LA CLÔTURE DU SOIR</ConfirmButton>
      <span className="hint">Après vérification : transparence Agent + Admin, sans modifier les déclarations de l’agent.</span>
    </div>
  );
}

/** Journée clôturée : scellée, irréversible. Seules des notes de correction peuvent s'ajouter. */
function ClosedBar({ date, day }) {
  const app = useApp();
  const auth = useAuth();
  const ui = useUI();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [amount, setAmount] = useState(0);
  const [sign, setSign] = useState(-1);
  const list = app.corrections[date] || [];
  // Notes de correction : agents du PDV ; observations (sans montant) : superviseur.
  const canNote = auth.isAdmin || app.agentOf(auth.user.id, app.pdv);
  const seal = app.seals[date];
  const add = async () => {
    if (text.trim().length < 5) return ui.notify('Décrivez la correction (5 caractères minimum).', true);
    // L'Admin ne rectifie pas les comptes d'un collaborateur : il ajoute une observation sans montant.
    const montant = auth.isAdmin ? 0 : Math.round(amount) * sign;
    const what = auth.isAdmin ? 'Observation du superviseur' : 'Correction';
    await app.actions.append('correction', { date, pdv: app.pdv, by: auth.user.id, obs: auth.isAdmin, text: text.trim(), montant, label: `${what} — ${app.pdv}, journée du ${date}, par ${auth.user.nom}${montant ? ` (${fmtSigned(montant)})` : ''} : ${text.trim()}` });
    setText(''); setAmount(0); setOpen(false);
    ui.notify(auth.isAdmin ? 'Observation enregistrée (définitive).' : 'Note de correction enregistrée (définitive).');
  };
  return (
    <div className="lockbar closed">
      <div className="lock-head">
        <Icon name="lock" />
        <span>Journée clôturée par {auth.displayName(day.closed.by)} le {dateTime(day.closed.at)} — <b>scellée, irréversible</b>{seal ? ` · empreinte ${seal.payload.hash.slice(0, 12)}…` : ''}.</span>
        {canNote && !open && <button className="btn y" style={{ marginLeft: 'auto' }} onClick={() => setOpen(true)}><Icon name="edit" />{auth.isAdmin ? 'Observation' : 'Note de correction'}</button>}
      </div>
      <AdminCloseLine date={date} day={day} />
      {list.length > 0 && (
        <ul className="corrections">
          {list.map((e) => <li key={e.seq}><b>{dateTime(e.at)}</b> · {e.payload.obs ? 'Observation de ' : ''}{auth.displayName(e.payload.by)}{e.payload.montant ? <> · <b>{fmtSigned(e.payload.montant)}</b></> : null} — {e.payload.text}</li>)}
        </ul>
      )}
      {open && (
        <div className="corr-form">
          <p className="sub">{auth.isAdmin ? 'Observation de supervision, sans montant : elle ne modifie pas les comptes du collaborateur.' : 'Les montants de la journée ne changent pas'} — la note est ajoutée au journal inaltérable, au rapport de clôture et à l’historique. Elle est elle-même définitive.</p>
          <textarea className="inp txt" rows={2} value={text} placeholder="Ex. : erreur de saisie MVola soir, solde réel 713 000 Ar" onChange={(e) => setText(e.target.value)} />
          <div className="acts">
            {!auth.isAdmin && <><div className="seg"><button type="button" className={sign < 0 ? 'on' : ''} onClick={() => setSign(-1)}>Manquant (−)</button><button type="button" className={sign > 0 ? 'on' : ''} onClick={() => setSign(1)}>Excédent (+)</button></div>
            <div style={{ width: 170 }}><MoneyInput value={amount} onChange={setAmount} label="Montant de la correction" placeholder="Montant (facultatif)" /></div></>}
            <button className="save" onClick={add}><Icon name="save" />Enregistrer la note</button>
            <button className="btn b" onClick={() => setOpen(false)}>Annuler</button>
          </div>
        </div>
      )}
    </div>
  );
}

function NewDay({ date }) {
  const app = useApp();
  const auth = useAuth();
  const ui = useUI();
  const prev = Object.keys(app.days).filter((k) => k < date).sort().pop();
  const allowed = !auth.isAdmin && auth.inServiceHere && date === today() && app.agentOf(auth.user.id, app.pdv);
  const dispatch = app.morningOf(app.pdv, date).dispatch;
  /** from : 'dispatch' (compte préparé par le gérant), 'prev' (hier soir) ou '' (à vide). */
  const start = async (from) => {
    const d = emptyDay(date, app.pdv);
    const src = from === 'dispatch' ? dispatch?.payload?.o : from === 'prev' && prev ? app.days[prev].c : null;
    if (src) { d.o = clone(src); d.c = clone(src); }
    d.updatedAt = new Date().toISOString(); d.updatedBy = auth.user.id;
    await app.actions.putDay(d);
    ui.notify(from === 'dispatch' ? 'Compte du matin dispatché chargé : vérifiez-le puis VALIDEZ.' : from === 'prev' ? 'Compte du matin repris d’hier soir : vérifiez-le puis VALIDEZ.' : 'Nouvelle journée créée');
  };
  return (
    <div className="card narrow newday">
      <div className="h3">Nouvelle journée — {auth.isAdmin ? `${app.pdvName(app.pdv)} · ` : ''}{longDate(date)}</div>
      {allowed ? (
        <>
          {dispatch
            ? <p>Le gérant ({auth.displayName(dispatch.payload.by)}) a dispatché le compte du matin le {dateTime(dispatch.at)} : <b>{fmt(dispatch.payload.total)}</b>{dispatch.payload.note ? ` — « ${dispatch.payload.note} »` : ''}. Chargez-le, comptez, puis VALIDEZ ou SIGNALEZ un écart.</p>
            : <p>{prev ? `Aucun dispatch du gérant pour aujourd’hui. La dernière journée enregistrée est le ${longDate(prev)} : reprenez sa clôture (hier soir) comme compte du matin, puis vérifiez chaque montant.` : 'Aucune journée avant celle-ci : commencez le compte du matin à vide.'}</p>}
          <div className="bt">
            {dispatch && <button className="save" onClick={() => start('dispatch')}>Charger le compte dispatché</button>}
            {prev && <button className={dispatch ? 'btn g' : 'save'} onClick={() => start('prev')}>Reprendre hier soir</button>}
            <button className="btn g" onClick={() => start('')}>Commencer à vide</button>
          </div>
        </>
      ) : (
        <p>{auth.isAdmin ? `Aucune caisse ouverte au ${app.pdv} pour cette date. Le collaborateur en service l’ouvre ; vous la suivrez ici en lecture seule.` : date !== today() ? 'Aucune saisie pour cette date.' : auth.inService && !auth.inServiceHere ? REASONS.otherpdv : REASONS.nostart}</p>
      )}
    </div>
  );
}

/**
 * children(ctx) reçoit { day, r (calculs), editable, sideEditable, morningLocked, update }.
 * sideEditable : le côté affiché (matin / soir) est modifiable — le matin validé est verrouillé.
 * morning : 'bar' (bandeau compact), 'full' (panneau Compte du matin) ou 'none'.
 */
export default function DayGuard({ children, morning = 'bar' }) {
  const app = useApp();
  const auth = useAuth();
  const ui = useUI();
  const { date, side } = ui;
  const day = app.days[date];
  if (!day) return <NewDay date={date} />;
  const editable = auth.canEditDay(date);
  const morningLocked = app.morningOf(app.pdv, date).locked;
  const sideEditable = editable && !(side === 'o' && morningLocked);
  const update = (fn, opts) => app.actions.updateDay(date, fn, auth.user.id, opts).catch((e) => ui.notify(e?.message || String(e), true));
  return (
    <>
      <LockBar date={date} />
      {!day.closed && morning === 'full' && <MorningPanel date={date} editable={editable} />}
      {!day.closed && morning === 'bar' && <MorningBar date={date} />}
      {children({ day, r: app.calc[date], editable, sideEditable, morningLocked, update, date })}
    </>
  );
}
