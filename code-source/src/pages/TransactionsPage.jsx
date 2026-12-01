import { useMemo, useState } from 'react';
import TxRequests from '../components/admin/TxRequests.jsx';
import { TXREQ_KIND, txEditable, txSnap } from '../services/txstatus.js';
import { rawTransId } from '../utils/format.js';
import DayGuard from '../components/caisse/DayGuard.jsx';
import SimulateurGuichet from '../components/simulateur/SimulateurGuichet.jsx';
import TransactionTable from '../components/registres/TransactionTable.jsx';
import Icon from '../components/ui/Icon.jsx';
import { TX_OPERATORS, TX_OPERATOR_LABELS } from '../constants.js';
import { autofillTx } from '../services/commissions.js';
import { useApp } from '../store/AppStore.jsx';
import { useAuth } from '../store/AuthStore.jsx';
import { useUI } from '../store/UIStore.jsx';
import { cap1, fmt, formatNumber, localDateTime, longDate, pad, today, uid } from '../utils/format.js';

export default function TransactionsPage() {
  const app = useApp();
  const auth = useAuth();
  const ui = useUI();
  const [sim, setSim] = useState(false);
  // Doublons de Trans ID : comparés sur la chaîne brute (sans espaces), tous PDV et tous jours confondus.
  const refs = useMemo(() => { const m = {}; for (const t of Object.values(app.tx)) { const r = rawTransId(t.ref); if (r) m[r] = (m[r] || 0) + 1; } return m; }, [app.tx]);
  return (
    <>
    {!auth.isAdmin && (
      <div className="acts" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className={`btn ${sim ? 'g' : 'b'}`} aria-expanded={sim} onClick={() => setSim((x) => !x)}><Icon name="coins" />{sim ? 'Masquer le simulateur' : 'Simulateur au guichet'}</button>
      </div>
    )}
    {sim && <SimulateurGuichet />}
    <TxRequests scope="pdv" />
    <DayGuard>
      {({ date, r, editable, day }) => {
        const rows = app.txByDate[date] || [];
        const canEdit = (t) => editable && (auth.isAdmin || t.by === auth.user.id) && txEditable(t, app.txReq);
        const canRequest = (t) => !auth.isAdmin && !day.closed && t.by === auth.user.id;
        const failed = (e) => ui.notify(e?.message || String(e), true);
        const validateTx = (t) => app.actions.validateTx(t.id, auth.user.id).then(() => ui.notify('Transaction validée : elle ne peut plus être modifiée directement.')).catch(failed);
        const requestChange = (t, text) => app.actions.append(TXREQ_KIND, { txId: t.id, date: t.date, pdv: t.pointDeVenteId, by: auth.user.id, action: 'request', before: txSnap(t), text: `Demande de modification de la transaction ${t.id.slice(-6)} (${t.pointDeVenteId}, ${t.date}) par ${auth.user.nom} : ${text}` }).then(() => ui.notify('Demande envoyée à l’Administrateur.')).catch(failed);
        // Pré-remplissage des frais (grille tarifaire) et de la commission (barème).
        const fill = (t, field) => autofillTx(t, field, { tarifs: app.tarifs, rules: app.bareme, schedule: app.baremeOps });
        // Toute modification du registre annule une validation de bénéfice non clôturée.
        const unvalidate = () => { if (app.days[date]?.validation) app.actions.updateDay(date, () => {}, auth.user.id); };
        const add = () => {
          const n = new Date();
          const t = date === today() ? localDateTime(n) : `${date}T${pad(n.getHours())}:${pad(n.getMinutes())}`;
          const base = { id: uid(), date, t, op: 'MVola', type: 'DÉPÔT', ctx: 'proximite', service: '', m: 0, f: 0, c: 0, ref: '', num: '', rem: '', st: 'envoye', by: auth.user.id };
          app.actions.putTx(fill(base, 'op')).catch(failed);
          unvalidate();
          const focusNew = (n = 0) => { const el = document.querySelector(`.reg tbody tr[data-id="${base.id}"] [data-col="num"]`); if (el) el.focus(); else if (n < 20) setTimeout(() => focusNew(n + 1), 30); };
          focusNew();
        };
        const byOp = TX_OPERATORS.map((op) => {
          const l = rows.filter((t) => t.op === op);
          return { op, n: l.length, m: l.reduce((a, t) => a + t.m, 0), f: l.reduce((a, t) => a + t.f, 0), c: l.reduce((a, t) => a + t.c, 0) };
        }).filter((x) => x.n);
        return (
          <div className="card stack">
            <div className="between">
              <div><div className="h3">Registre des transactions — {cap1(longDate(date))}</div><p className="sub">Commission du jour = Σ frais propres du PDV + Σ commissions des transactions Envoyées / Reçues (le frais à distance prélevé par l’opérateur est isolé ; « À revoir » et « Échec » ne cumulent rien). Frais calculés automatiquement ; commission pré-remplie d’après le barème de l’opérateur (tranche de montant) et modifiable, ajustement tracé. <b>Retrait : aucun frais PDV</b>, seule la commission s’applique. Dépôt à proximité, Crédit et Fonds à déduire : sans frais. <b>Valider</b> une transaction est irréversible.</p></div>
              <button className="btn y" disabled={!editable} onClick={add}><Icon name="plus" />Nouvelle transaction</button>
            </div>
            <div className="kpis">
              <div className="box"><span className="cap">Transactions</span><b className="big wh num">{formatNumber(r.tx.n)}</b></div>
              <div className="box"><span className="cap">Volume</span><b className="big bl num">{fmt(r.tx.m)}</b></div>
              <div className="box"><span className="cap">Σ Frais PDV</span><b className="big am num">{fmt(r.tx.fPdv)}</b>{r.tx.fOp > 0 && <small className="hint">+ {fmt(r.tx.fOp)} frais opérateur à distance (isolés, hors produit)</small>}</div>
              <div className="box"><span className="cap">Σ Commissions</span><b className="big pu num">{fmt(r.tx.c)}</b></div>
              <div className="box hl"><span className="cap em">Commission du jour</span><b className="big em num">{fmt(r.commTx)}</b>{r.tx.nOut > 0 && <small className="hint warn">{r.tx.nRevoir ? `${r.tx.nRevoir} à revoir` : ''}{r.tx.nRevoir && r.tx.nEchec ? ' · ' : ''}{r.tx.nEchec ? `${r.tx.nEchec} échec(s)` : ''} : non cumulé{r.tx.pendF + r.tx.pendC > 0 ? ` (${fmt(r.tx.pendF + r.tx.pendC)})` : ''}</small>}</div>
            </div>
            <TransactionTable rows={rows} canEdit={canEdit} nameOf={auth.displayName} tarifs={app.tarifs} reqIndex={app.txReq} refCount={(x) => refs[rawTransId(x)] || 0} isAdmin={auth.isAdmin} canRequest={canRequest} onValidate={validateTx} onRequest={requestChange} onChange={(t, field) => { app.actions.putTx(fill(t, field)).then(unvalidate, failed); }} onDelete={(id) => { app.actions.deleteTx(id).then(unvalidate, failed); }} />
            {byOp.length > 0 && (
              <div>
                <div className="h3 sm" style={{ marginBottom: 8 }}>Par opérateur</div>
                <div className="scroll">
                  <table>
                    <thead><tr><th>Opérateur</th><th className="n">Nb</th><th className="n">Volume</th><th className="n">Frais</th><th className="n">Commission</th><th className="n">Total commission</th></tr></thead>
                    <tbody>{byOp.map((x) => <tr key={x.op}><td>{TX_OPERATOR_LABELS[x.op] || x.op}</td><td className="n">{x.n}</td><td className="n">{fmt(x.m)}</td><td className="n">{fmt(x.f)}</td><td className="n">{fmt(x.c)}</td><td className="n em">{fmt(x.f + x.c)}</td></tr>)}</tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        );
      }}
    </DayGuard>
    </>
  );
}
