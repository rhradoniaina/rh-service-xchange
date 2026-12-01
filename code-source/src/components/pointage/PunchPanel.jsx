// Pointage verrouillé : START le matin, FINISH le soir. Chaque pointage est
// écrit dans le journal inaltérable et apparaît aussitôt chez l'Admin.
// Au START, l'agent DÉCLARE son point de vente (choix + confirmation) : ce PDV est alors
// verrouillé pour tout le shift — il ne peut plus le changer, et le choix disparaît de ses vues.
import { useEffect, useState } from 'react';
import Icon from '../ui/Icon.jsx';
import { useApp } from '../../store/AppStore.jsx';
import { useAuth } from '../../store/AuthStore.jsx';
import { useUI } from '../../store/UIStore.jsx';
import { cap1, duration, hm, hms, longDate, today } from '../../utils/format.js';

export default function PunchPanel() {
  const app = useApp();
  const auth = useAuth();
  const ui = useUI();
  const [now, setNow] = useState(new Date());
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const choices = (auth.myPdvs || []).filter((x) => x.actif !== false);
  const [pdvChoice, setPdvChoice] = useState('');
  const [confirmPdv, setConfirmPdv] = useState(false);
  const chosen = choices.some((x) => x.id === pdvChoice) ? pdvChoice : (choices.length === 1 ? choices[0].id : '');
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  useEffect(() => { if (!armed) return undefined; const t = setTimeout(() => setArmed(false), 4000); return () => clearTimeout(t); }, [armed]);

  const p = auth.punchToday;
  const punch = async (action) => {
    if (busy) return;
    if (action === 'finish' && !armed) { setArmed(true); return; }
    setBusy(true); setArmed(false);
    try {
      const date = today();
      const fresh = app.punches[auth.user.id]?.[date] || {};
      if (fresh[action]) return ui.notify(action === 'start' ? 'Début déjà enregistré aujourd’hui.' : 'Fin déjà enregistrée.', true);
      if (action === 'start' && (!chosen || !app.agentOf(auth.user.id, chosen))) return ui.notify('Choisissez votre point de vente.', true);
      const pdv = action === 'start' ? chosen : (fresh.pdv || app.pdv);
      const e = await app.actions.append('punch', { uid: auth.user.id, date, action, pdv });
      if (action === 'start') { setConfirmPdv(false); app.actions.setPdv(pdv); }
      ui.notify(action === 'start' ? `Shift commencé à ${hm(e.at)} — point de vente verrouillé` : `Journée terminée à ${hm(e.at)}`);
    } catch {
      ui.notify('Pointage impossible, réessayez.', true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card punch">
      <div className="between">
        <div><div className="h3">Bonjour {auth.user.nom}</div><p className="sub">{cap1(longDate(today()))}</p></div>
        <div className="clock" aria-live="off">{hms(now)}</div>
      </div>
      <div className="pgrid">
        <div>
          {!p.start && confirmPdv ? (
            <div className="pdv-confirm" role="alertdialog" aria-label="Confirmer le point de vente">
              <span>Vous déclarez travailler aujourd’hui au :</span>
              <b className="big">{chosen} · {app.pdvName(chosen)}</b>
              <small>Ce choix est définitif pour ce shift : vous ne pourrez plus le modifier.</small>
              <div className="acts">
                <button type="button" className="save" disabled={busy} onClick={() => punch('start')}><Icon name="play" />Confirmer et démarrer</button>
                <button type="button" className="btn b" onClick={() => setConfirmPdv(false)}>Changer</button>
              </div>
            </div>
          ) : (
            <button type="button" className="pbtn start" disabled={!!p.start || busy || (!p.start && !chosen)} onClick={() => setConfirmPdv(true)}>
              <Icon name={p.start ? 'lock' : 'play'} />START<small>Commencer le shift</small>
            </button>
          )}
          {p.start
            ? <div className="pdone"><Icon name="lock" />Shift commencé à {hm(p.start)} · point de vente déclaré et verrouillé</div>
            : !confirmPdv && (
              <label className="pdv-choice">
                <span className="sub">Point de vente de ce shift</span>
                <select className="inp txt" aria-label="Point de vente du shift" value={chosen} onChange={(e) => setPdvChoice(e.target.value)}>
                  {choices.length !== 1 && <option value="">— Choisissez votre PDV —</option>}
                  {choices.map((x) => <option key={x.id} value={x.id}>{x.id} · {x.nom}</option>)}
                </select>
              </label>
            )}
        </div>
        <div>
          <button type="button" className={`pbtn finish${armed ? ' arm' : ''}`} disabled={!p.start || !!p.finish || busy} onClick={() => punch('finish')}>
            <Icon name={p.finish ? 'lock' : 'stop'} />FINISH<small>{armed ? 'Cliquez encore pour confirmer' : 'Terminer la journée'}</small>
          </button>
          {p.finish && <div className="pdone"><Icon name="check" />Fin enregistrée à {hm(p.finish)} · {duration(p.start, p.finish)}</div>}
        </div>
      </div>
      <p className="note">Heure exacte et point de vente déclarés au START, transmis au superviseur et scellés dans le journal : ils ne peuvent plus être modifiés ni annulés. Pendant le shift, vous travaillez uniquement dans la caisse de ce point de vente.</p>
    </div>
  );
}
