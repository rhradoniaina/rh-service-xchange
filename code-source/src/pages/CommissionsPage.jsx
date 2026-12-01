// Commissions, dépenses, bénéfice du jour, puis validation et clôture officielle.
import DayGuard from '../components/caisse/DayGuard.jsx';
import ClosingReport from '../components/tableaux/ClosingReport.jsx';
import CheckPanel from '../components/caisse/CheckPanel.jsx';
import Icon from '../components/ui/Icon.jsx';
import { MoneyInput, TextInput, ConfirmButton, Ecart } from '../components/ui/Primitives.jsx';
import { useAuth } from '../store/AuthStore.jsx';
import { useApp } from '../store/AppStore.jsx';
import { useUI } from '../store/UIStore.jsx';
import { ecartLabel } from '../services/calc.js';
import { sealHash } from '../services/seal.js';
import { linesWithoutProof, FUND_KIND_LABEL, entraideByDate } from '../services/proofs.js';
import { uid } from '../utils/format.js';
import { dateTime, fmt, fmtSigned } from '../utils/format.js';
import { pageHref } from '../pages.config.js';

function Lines({ rows, editable, onChange, placeholder, addLabel }) {
  const set = (i, k, v) => onChange(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  return (
    <>
      {rows.map((r, i) => (
        <div className="lr" key={i}>
          <TextInput value={r.l} placeholder={placeholder} disabled={!editable} onChange={(v) => set(i, 'l', v)} />
          <MoneyInput value={r.m} disabled={!editable} onChange={(v) => set(i, 'm', v)} label="Montant" />
          {editable ? <button type="button" className="x" aria-label="Supprimer" onClick={() => onChange(rows.filter((_, j) => j !== i))}><Icon name="trash" /></button> : <span />}
        </div>
      ))}
      {editable && <button type="button" className="addl" onClick={() => onChange([...rows, { l: '', m: 0 }])}>+ {addLabel}</button>}
    </>
  );
}

export default function CommissionsPage() {
  const app = useApp();
  const auth = useAuth();
  const ui = useUI();
  return (
    <DayGuard>
      {({ day, r, editable, update, date, morningLocked }) => {
        const pendingIn = Object.values(app.proofs).filter((p) => p.kind === 'entraide' && p.toPdv === app.pdv && p.date === date && p.status === 'emis');
        const validate = async () => {
          await update((d) => { d.validation = { benef: r.benef, ecart: r.ecart, by: auth.user.id, at: new Date().toISOString() }; }, { keepValidation: true });
          await auth.audit('validate', `${auth.user.nom} a validé le bénéfice du ${date} : ${fmtSigned(r.benef)} — écart résiduel : ${ecartLabel(r.residuel).text}`);
          // Signal automatique vers l'Admin pour chaque ligne de fonds du soir sans preuve.
          const missing = linesWithoutProof(day, app.proofs);
          for (const { kind, line } of missing) {
            await app.actions.append('proof', { id: uid(), action: 'emit', by: auth.user.id, kind: 'signal', to: null, toName: line.n || '—', montant: line.m, mode: 'Espèces', auto: true, date, pdv: app.pdv,
              motif: `${FUND_KIND_LABEL[kind]} déclarée sans preuve à la validation du bénéfice${line.r ? ` (${line.r})` : ''}.`,
              link: { date, pdv: app.pdv, kind, lineId: line.id, label: `${line.n || '—'} · ${fmt(line.m)}` },
              label: `Signal automatique ${app.pdv} : ${line.n || '—'} ${fmt(line.m)} (${kind === 'ded' ? 'fonds à déduire' : 'vola any @ olona'}) — journée du ${date}` });
          }
          ui.notify(missing.length ? `Bénéfice validé. ${missing.length} signal(aux) envoyé(s) au gérant pour les fonds de tiers sans preuve.` : 'Bénéfice validé. Vous pouvez clôturer la journée.');
        };
        const close = async () => {
          if (!app.morningOf(app.pdv, date).locked) return ui.notify('Validez d’abord le compte du matin (VALIDER).', true);
          // L'entraide inter-PDV du jour est figée dans la journée : un rejet ultérieur ne change plus ses comptes.
          const ent = entraideByDate(app.proofs, app.pdv)[date] || { out: 0, in: 0, ids: [] };
          const frozen = { ...day, entraide: ent };
          // L'empreinte est calculée sur l'état exact de la journée et de son registre, puis scellée.
          const hash = await sealHash(frozen, app.txByDate[date] || []);
          await update((d) => { d.entraide = ent; d.closed = { by: auth.user.id, at: new Date().toISOString(), hash }; }, { keepValidation: true });
          await app.actions.append('seal', { v: 4, date, pdv: app.pdv, hash, by: auth.user.id, benef: r.benef, ecart: r.ecart, tx: r.tx.n, text: `${app.pdv} — journée du ${date} clôturée et scellée par ${auth.user.nom} — bénéfice ${fmtSigned(r.benef)}` });
          ui.notify('Journée clôturée et scellée : elle ne peut plus être modifiée.');
        };
        return (
          <div className="card narrow stack">
            <div className="between">
              <div><div className="h3">Commissions & dépenses d’exploitation</div><p className="sub">BÉNÉFICE = compte total soir − compte total matin, contrôlé par la commission du registre.</p></div>
              <button className="btn b" onClick={() => window.print()} title="Imprimer ou enregistrer en PDF"><Icon name="file" />Rapport de clôture</button>
            </div>
            <ClosingReport date={date} />
            {!day.closed && <CheckPanel date={date} r={r} editable={editable} />}
            <div className="g2">
              <div className="box">
                <span className="lbl pu">Commission du jour (registre)</span>
                <div className="lr2"><span className="sub">Σ frais propres du PDV</span><b className="num right">{fmt(r.tx.fPdv)}</b></div>
                {r.tx.fOp > 0 && <div className="lr2"><span className="sub">Frais opérateur à distance (isolés, hors produit)</span><b className="num right dim">{fmt(r.tx.fOp)}</b></div>}
                <div className="lr2"><span className="sub">Σ commissions</span><b className="num right">{fmt(r.tx.c)}</b></div>
                <div className="tot"><span>Commission du registre</span><b className="pu num">{fmt(r.commTx)}</b></div>
                <a className="link sm" href={pageHref('transactions')}>Ouvrir le registre →</a>
              </div>
              <div className="box">
                <span className="lbl pu">Bonus hors registre</span>
                <Lines rows={day.bonus} editable={editable} placeholder="Bonus opérateur…" addLabel="Ajouter un bonus" onChange={(rows) => update((d) => { d.bonus = rows; })} />
                <div className="tot"><span>Total bonus</span><b className="pu num">{fmt(r.bonus)}</b></div>
              </div>
              <div className="box">
                <span className="lbl rd">Dépenses / frais du jour</span>
                <Lines rows={day.dep} editable={editable} placeholder="CRD, fako…" addLabel="Ajouter une dépense" onChange={(rows) => update((d) => { d.dep = rows; })} />
                <div className="tot"><span>Total dépenses</span><b className="rd num">{fmt(r.dep)}</b></div>
              </div>
              <div className="box">
                <span className="lbl em">Retrait gérant</span>
                <label className="lr2"><span className="sub">Pris sur l’épargne</span><MoneyInput value={day.retrait} disabled={!editable} label="Retrait gérant" onChange={(v) => update((d) => { d.retrait = v; })} /></label>
                <span className="sub">Argent retiré de la caisse pour le gérant : il baisse l’épargne sans créer d’écart.</span>
              </div>
            </div>
            <div className="sum">
              <div><span>Compte total matin</span><b>{fmt(r.o.total)}</b></div>
              {(r.c.entOut > 0 || r.c.entIn > 0) && <>
                <div><span>dont entraide envoyée à d’autres PDV (+)</span><b className="am">{fmt(r.c.entOut)}</b></div>
                <div><span>dont entraide reçue d’autres PDV (−)</span><b className="rd">{fmt(r.c.entIn)}</b></div>
              </>}
              <div><span>Compte total soir</span><b>{fmt(r.c.total)}</b></div>
              <div className="hi"><span>ÉCART DE CAISSE = bénéfice du jour (soir − matin)</span><b className={r.benef < 0 ? 'rd' : 'em'}>{fmtSigned(r.benef)}</b></div>
              <div><span>− Σ (frais PDV + commissions du registre)</span><b className="pu">{fmt(r.commTx)}</b></div>
              {r.tx.fOp > 0 && <div><span className="dim">Frais opérateur à distance isolés (non comptés)</span><b className="dim">{fmt(r.tx.fOp)}</b></div>}
              {r.bonus > 0 && <div><span>− Bonus hors registre</span><b className="pu">{fmt(r.bonus)}</b></div>}
              {r.dep > 0 && <div><span>+ Dépenses du jour (sorties de caisse)</span><b className="rd">{fmt(r.dep)}</b></div>}
              {r.retrait > 0 && <div><span>+ Retrait gérant</span><b>{fmt(r.retrait)}</b></div>}
              <div><span>Épargne cumulée (fin de journée)</span><b className="em">{fmt(r.cum)}</b></div>
              <div className="fin"><span className="wh">ÉCART RÉSIDUEL</span><Ecart value={r.residuel} /></div>
            </div>
            {!day.closed && (
              <div className="steps">
                <div className={`step${morningLocked ? ' done' : ''}`}>
                  <b>0. Compte du matin</b>
                  {morningLocked
                    ? <p className="sub">Validé et verrouillé à l’ouverture du shift.</p>
                    : <p className="sub">Le compte du matin n’est pas encore validé : ouvrez « Comptes virtuels » et cliquez sur VALIDER. La clôture est impossible avant.</p>}
                  {!morningLocked && <a className="btn g" href={pageHref('virtuels')}><Icon name="sun" />Valider le compte du matin</a>}
                </div>
                <div className={`step${day.validation ? ' done' : ''}`}>
                  <b>1. Validation du bénéfice</b>
                  {day.validation
                    ? <p className="sub">Validé par {auth.displayName(day.validation.by)} le {dateTime(day.validation.at)} : {fmtSigned(day.validation.benef)}. Toute modification annule la validation.</p>
                    : <p className="sub">Vérifiez les comptes du matin et du soir, puis validez le bénéfice de {fmtSigned(r.benef)}.</p>}
                  {!day.validation && <button className="btn g" disabled={!editable} onClick={validate}><Icon name="check" />Valider le bénéfice</button>}
                </div>
                {pendingIn.length > 0 && <div className="lockbar warn"><Icon name="users" /><span>{pendingIn.length} entraide(s) reçue(s) d’un autre PDV attendent votre confirmation (page Entraide inter-PDV). Elles sont comptées comme reçues : confirmez ou contestez avant de clôturer.</span></div>}
                <div className="step">
                  <b>2. Clôture officielle</b>
                  <p className="sub">Clôture du soir définitive : le compte du soir, la journée et son registre sont scellés et ne pourront plus être modifiés ni supprimés, même par le gérant. Les rectifications se font ensuite par notes de correction.</p>
                  <ConfirmButton className="save" disabled={!editable || !day.validation || !morningLocked} confirmLabel="Cliquez encore pour clôturer" onConfirm={close}>
                    <Icon name="lock" />Clôturer la journée
                  </ConfirmButton>
                </div>
              </div>
            )}
            <label className="fld"><span>Note du jour</span>
              <textarea className="inp txt" rows={2} value={day.note} disabled={!editable} placeholder="Remarque, incident, rappel…" onChange={(e) => update((d) => { d.note = e.target.value; }, { keepValidation: true })} />
            </label>
          </div>
        );
      }}
    </DayGuard>
  );
}
