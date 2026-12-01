// VÉRIFIER — contrôle intermédiaire de la caisse en cours de journée, SANS clôturer (v1.7).
// Compare le compte du soir théorique (matin + commission − dépenses − retrait) au compte réel
// saisi à cet instant (billetage provisoire, soldes virtuels, fonds de tiers). Chaque contrôle
// est inscrit au journal inaltérable (audit) ; il ne modifie ni la journée ni sa validation.
import { useState } from 'react';
import Icon from '../ui/Icon.jsx';
import { useApp } from '../../store/AppStore.jsx';
import { useAuth } from '../../store/AuthStore.jsx';
import { useUI } from '../../store/UIStore.jsx';
import { checkSnapshot } from '../../services/morning.js';
import { ecartLabel } from '../../services/calc.js';
import { Ecart } from '../ui/Primitives.jsx';
import { fmt, fmtSigned, formatNumber, hm } from '../../utils/format.js';

export default function CheckPanel({ date, r, editable }) {
  const app = useApp();
  const auth = useAuth();
  const ui = useUI();
  const [shown, setShown] = useState(null);
  const checks = app.morningOf(app.pdv, date).checks;
  const tol = app.settings.tol;
  const verify = async () => {
    const s = checkSnapshot(r);
    setShown(s);
    if (!editable || auth.isAdmin) return; // le gérant consulte sans rien inscrire
    await app.actions.append('check', { date, pdv: app.pdv, by: auth.user.id, ...s,
      text: `VÉRIFIER (${app.pdv}, ${hm(new Date().toISOString())}) par ${auth.user.nom} : théorique ${fmt(s.theo)}, réel ${fmt(s.reel)}, ${ecartLabel(s.ecart).text} — espèces ${fmt(s.esp)} (${s.nb} billets)` });
    ui.notify(`Contrôle enregistré : ${ecartLabel(s.ecart).text}. La journée reste ouverte.`);
  };
  const s = shown;
  return (
    <div className="box check-panel">
      <div className="between">
        <div><span className="lbl bl">Contrôle intermédiaire</span>
          <p className="sub">État théorique et réel de la caisse à cet instant, sans clôturer.</p></div>
        <button type="button" className="btn b" onClick={verify}><Icon name="search" />VÉRIFIER</button>
      </div>
      {s && (
        <div className="sum check-sum" aria-live="polite">
          <div><span>Compte du matin</span><b>{fmt(s.matin)}</b></div>
          <div><span>+ Commission du jour ({s.tx} transaction(s) + bonus)</span><b className="pu">{fmt(s.comm)}</b></div>
          <div><span>− Dépenses</span><b className="rd">{fmt(s.dep)}</b></div>
          {s.retrait > 0 && <div><span>− Retrait gérant</span><b>{fmt(s.retrait)}</b></div>}
          <div className="hi"><span>Compte soir THÉORIQUE</span><b>{fmt(s.theo)}</b></div>
          <div><span>Billetage provisoire ({formatNumber(s.nb)} billets)</span><b className="em">{fmt(s.esp)}</b></div>
          <div><span>Soldes virtuels</span><b className="bl">{fmt(s.virt)}</b></div>
          <div><span>− Fonds à déduire / + vola any @ olona</span><b>{fmtSigned(s.add - s.ded)}</b></div>
          <div className="hi"><span>Compte soir RÉEL (saisi)</span><b>{fmt(s.reel)}</b></div>
          <div className="fin"><span className="wh">Écart résiduel (réel − théorique)</span><Ecart value={s.ecart} /></div>
          <p className="hint">{s.ecart === 0 ? 'Caisse cohérente.' : s.ecart < 0 ? 'Recomptez billets et soldes, vérifiez le registre.' : 'Une transaction ou un fonds de tiers est peut-être oublié.'} Rien n’est clôturé ni scellé.</p>
        </div>
      )}
      {checks.length > 0 && (
        <ul className="corrections">
          {checks.slice(-6).reverse().map((e) => <li key={e.seq}><b>{hm(e.at)}</b> · {auth.displayName(e.payload.by)} — théorique {fmt(e.payload.theo)}, réel {fmt(e.payload.reel)}, <Ecart value={e.payload.ecart} /></li>)}
        </ul>
      )}
    </div>
  );
}
