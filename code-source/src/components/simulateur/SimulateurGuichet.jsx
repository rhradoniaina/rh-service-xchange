// Simulateur au guichet (agents et gérant) : toutes les opérations du quotidien, avec les
// règles du fichier tarifaire (proximité, distance, borne haute, Maka Tsy Banga, Appli −50 %).
// L'agent en service injecte le résultat validé directement dans le registre de sa caisse.
// Le simulateur n'affiche jamais les règles du barème de commissions (réservées au gérant).
import { useMemo, useState } from 'react';
import Icon from '../ui/Icon.jsx';
import { MoneyInput } from '../ui/Primitives.jsx';
import { useApp } from '../../store/AppStore.jsx';
import { useAuth } from '../../store/AuthStore.jsx';
import { useUI } from '../../store/UIStore.jsx';
import { SIM_CONTEXTS, SIM_OPERATIONS, bornes, simServices, simulate, solveEnvelope } from '../../services/simulateur.js';
import { commissionFor } from '../../services/commissions.js';
import { scheduleCommission } from '../../services/bareme.js';
import { fmt, localDateTime, today, uid } from '../../utils/format.js';
import { pageHref } from '../../pages.config.js';
import { operatorLogo } from '../../media.js';

const OPS = [['MVola', 'MVola'], ['Orange', 'Orange Money'], ['Airtel', 'Airtel Money']];
const fmtN = (n) => new Intl.NumberFormat('fr-FR').format(n).replace(/\s/g, ' ');

function Seg({ value, options, onChange, label, disabled, logos }) {
  return (
    <div className="seg sim-seg" role="radiogroup" aria-label={label}>
      {options.map(([k, l]) => (
        <button key={k} type="button" role="radio" aria-checked={value === k} className={value === k ? 'on' : ''} disabled={disabled?.(k)} onClick={() => onChange(k)}>{logos && operatorLogo(k) ? <span className="op-logo"><img src={operatorLogo(k)} alt="" /></span> : null}{l}</button>
      ))}
    </div>
  );
}

export default function SimulateurGuichet({ title = 'Simulateur au guichet', onInjected }) {
  const app = useApp();
  const auth = useAuth();
  const ui = useUI();
  const [op, setOp] = useState('MVola');
  const [operation, setOperation] = useState('transfert');
  const [context, setContext] = useState('proximite');
  const [service, setService] = useState('');
  const [appli, setAppli] = useState(false);
  const [amount, setAmount] = useState(0);
  // Mode de calcul : 'exact' (montant de l'opération / espèces nettes souhaitées) ou
  // 'enveloppe' = « Capital tout inclus » : le client n'a qu'un capital total fixe (ou ce solde)
  // et les frais sont déduits dessus — M + F = capital.
  const [calc, setCalc] = useState('exact');
  const [done, setDone] = useState(null);

  const grid = app.tarifs?.operators?.[op];
  const roles = grid?.roles || {};
  const services = simServices(app.tarifs, op, operation);
  const svc = services.some((s) => s.key === service) ? service : (operation === 'retrait' ? roles.retrait : roles.transfer) || services[0]?.key || '';
  const ctx = operation === 'retrait' ? 'proximite' : context;
  const fmtA = (n) => `${fmtN(n)} Ar`;
  const res = useMemo(() => {
    const input = { op, operation, context: ctx, service: svc, appli: appli && !!roles.appli };
    if (calc === 'exact') { const s = simulate(app.tarifs, { ...input, amount }); return { ...s, m: Math.round(+amount || 0) }; }
    const e = solveEnvelope(app.tarifs, input, amount);
    if (!e.ok) return e;
    const head = operation === 'retrait'
      ? [{ label: 'Capital total (solde du client à débiter)', value: e.envelope, strong: true }]
      : [{ label: 'Capital total remis par le client (frais compris)', value: e.envelope, strong: true }];
    const tail = e.reste ? [{ label: operation === 'retrait' ? 'Reste sur le compte du client' : 'Monnaie à rendre au client', value: e.reste, strong: true }] : [];
    return {
      ...e.sim, m: e.m, envelope: e.envelope, reste: e.reste, exact: e.exact,
      lines: [...head, ...e.sim.lines, ...tail],
      notes: [
        e.exact
          ? `Montant net + frais = capital total : ${fmtA(e.m)} + ${fmtA(e.sim.frais)} = ${fmtA(e.envelope)}.`
          : `Capital non atteignable exactement (saut de frais entre deux tranches) : montant net maximal ${fmtA(e.m)}, ${fmtA(e.reste)} ${operation === 'retrait' ? 'restent sur le compte' : 'à rendre'}.`,
        ...e.sim.notes,
      ],
      registry: { ...e.sim.registry, sim: `${e.sim.registry.sim} — capital tout inclus ${fmtA(e.envelope)}` },
    };
  }, [app.tarifs, op, operation, ctx, amount, svc, appli, roles.appli, calc]);
  const isBorne = grid && res.ok && res.m > 0 && grid.rows.some((r) => r.max === res.m);
  const comTx = res.ok ? { op, type: res.registry.type, service: res.registry.service, ctx: res.registry.ctx, m: res.registry.m, f: res.registry.f } : null;
  const com = comTx ? (scheduleCommission(app.baremeOps, comTx)?.value ?? commissionFor(app.bareme, comTx, app.tarifs).value) : 0;
  const quick = (bornes(app.tarifs, op) || []).filter((b) => b <= 1000000);

  // Injection : réservée à l'agent en service, journée du jour ouverte, sur SON point de vente.
  const date = today();
  const canInject = !auth.isAdmin && auth.canEditDay(date);
  const inject = async () => {
    if (!res.ok || !canInject) return;
    const reg = res.registry;
    const tx = { id: uid(), date, t: localDateTime(), op, type: reg.type, service: reg.service, ctx: reg.ctx, m: reg.m, f: reg.f, fOp: reg.fOp || 0, c: com, ref: '', num: '', rem: '', by: auth.user.id, fManual: reg.f > 0, cManual: false, cBar: com, sim: reg.sim };
    await app.actions.putTx(tx);
    if (app.days[date]?.validation) await app.actions.updateDay(date, () => {}, auth.user.id); // un ajout annule la validation
    setDone({ ...tx, total: res.total, reste: res.reste });
    ui.notify(`Ajouté au registre : ${reg.type} ${op} ${fmt(reg.m)} — frais ${fmt(reg.f)}`);
    onInjected?.(tx);
  };
  const lockMsg = !auth.inServiceHere ? 'Pointez START pour pouvoir injecter le résultat dans votre registre.'
      : app.days[date]?.closed ? 'La journée est clôturée : injection impossible.' : !app.days[date] ? 'Ouvrez la journée de caisse (« Commencer ») pour injecter dans le registre.' : '';

  return (
    <div className="card stack simulateur" id="simulateur">
      <div className="between">
        <div><div className="h3"><Icon name="coins" /> {title}</div>
          <p className="sub">Frais exacts selon la grille officielle : à proximité, à distance (× 2 ou borne haute), Maka Tsy Banga tout frais inclus.</p></div>
      </div>
      <div className="sim-grid">
        <div className="stack">
          <Seg label="Opérateur" logos value={op} options={OPS} onChange={(v) => { setOp(v); setService(''); setDone(null); }} />
          <Seg label="Opération" value={operation} options={Object.entries(SIM_OPERATIONS)} onChange={(v) => { setOperation(v); setService(''); setDone(null); }} />
          <Seg label="Contexte" value={ctx} options={Object.entries(SIM_CONTEXTS)} onChange={(v) => { setContext(v); setDone(null); }} disabled={(k) => operation === 'retrait' && k === 'distance'} />
          {services.length > 0 && (
            <label className="fld m0"><span>Service</span>
              <select className="inp txt" value={svc} aria-label="Service" onChange={(e) => { setService(e.target.value); setDone(null); }}>
                {services.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
              </select>
            </label>
          )}
          {roles.appli && (operation === 'mtb' || (operation === 'depot' && ctx === 'distance')) && (
            <label className="chk"><input type="checkbox" checked={appli} onChange={(e) => setAppli(e.target.checked)} />Transfert par l’application (Appli −50 %)</label>
          )}
          <Seg label="Mode de calcul" value={calc} onChange={(v) => { setCalc(v); setDone(null); }}
            options={operation === 'retrait' ? [['exact', 'Espèces nettes souhaitées'], ['enveloppe', 'Capital tout inclus (solde à débiter)']] : [['exact', operation === 'mtb' ? 'Capital net visé' : 'Montant exact'], ['enveloppe', 'Capital tout inclus (frais déduits)']]} />
          <label className="fld m0"><span>{calc === 'enveloppe'
            ? (operation === 'retrait' ? 'Capital total : solde du client à débiter, frais compris (Ar)' : 'Capital total du client — frais compris (Ar)')
            : operation === 'mtb' ? 'Capital net que le destinataire doit recevoir (Ar)' : operation === 'retrait' ? 'Espèces nettes souhaitées par le client (Ar)' : 'Montant de l’opération (Ar)'}</span>
            <MoneyInput value={amount} onChange={(v) => { setAmount(v); setDone(null); }} label="Montant à simuler" />
          </label>
          {ctx === 'distance' && calc === 'exact' && (
            <div className="bornes" aria-label="Bornes hautes">
              <span className="sub">Bornes hautes :</span>
              {quick.map((b) => <button key={b} type="button" className={`chip-btn${Math.round(amount) === b ? ' on' : ''}`} onClick={() => { setAmount(b); setDone(null); }}>{fmtN(b)}</button>)}
            </div>
          )}
        </div>
        <div className="sim-res" aria-live="polite">
          {!res.ok ? <p className="sub">{res.error}</p> : (
            <>
              {ctx === 'distance' && <div className="sim-tag">{isBorne ? <b className="am">Borne haute — frais tranche actuelle + tranche suivante</b> : <b className="bl">Milieu de tranche — frais × 2</b>}</div>}
              <table className="sim-lines"><tbody>
                {res.lines.map((l, i) => <tr key={i} className={l.strong ? 'strong' : ''}><td>{l.label}</td><td className="n num">{fmt(l.value)}</td></tr>)}
                <tr className="com"><td>Commission agent (barème)</td><td className="n num">{fmt(com)}</td></tr>
              </tbody></table>
              {res.notes.map((n, i) => <p key={i} className="hint">{n}</p>)}
              {calc === 'enveloppe' ? (
                <div className="sim-capital">
                  <div><span>{operation === 'retrait' ? 'Montant net à retirer' : operation === 'mtb' ? 'Montant net reçu (destinataire)' : 'Montant net à transférer'}</span><b className="num em">{fmt(res.m)}</b></div>
                  <div><span>Frais exacts prélevés</span><b className="num am">{fmt(res.frais)}</b></div>
                  <div><span>{operation === 'retrait' ? 'Capital total déduit' : 'Capital total perçu'}</span><b className="num">{fmt(res.total)}</b></div>
                  {res.reste > 0 && <div><span>{operation === 'retrait' ? 'Reste sur le compte' : 'Monnaie à rendre'}</span><b className="num">{fmt(res.reste)}</b></div>}
                </div>
              ) : <div className="sim-big"><span>À percevoir</span><b className="num">{fmt(res.total)}</b></div>}
              <div className="acts">
                <button type="button" className="save" disabled={!canInject} onClick={inject}><Icon name="plus" />Injecter dans le registre</button>
                {done && <a className="link sm" href={pageHref('transactions')}>Voir le registre →</a>}
              </div>
              {lockMsg && <p className="hint">{lockMsg}</p>}
              {done && <p className="okline"><Icon name="check" />Inscrit : {done.type} {done.op} {fmt(done.m)} · frais {fmt(done.f)} · commission {fmt(done.c)}{done.reste != null ? ` · ${done.type === 'Retrait' ? 'reste sur le compte' : 'à rendre'} ${fmt(done.reste)}` : ''}</p>}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
