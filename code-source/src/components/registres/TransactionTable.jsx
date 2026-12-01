// Registre des transactions — 11 colonnes strictes, dans cet ordre (v1.7, conservées en v1.8) :
// DATE & HEURE · OPÉRATEUR · NUMÉRO · TYPE DE TRANSACTION · CIBLE / DESTINATAIRE ·
// MODALITÉ D'EXÉCUTION · MONTANT (MGA) · FRAIS (AUTO) · COMMISSION (MANUEL / BARÈME) ·
// RÉFÉRENCES (TRANS ID) · SAISI PAR / REMARQUE.
// v1.8 : statut sous le type (Envoyé / Échec / À revoir ; Reçu pour un retrait), bouton VALIDER
// (irréversible) et demande de modification à l'Administrateur dans la dernière cellule ;
// numéro formaté « 03X XX XXX XX » et Trans ID regroupé par 3 (valeur brute conservée).
// Retrait : aucun frais PDV (frais déjà prélevés par l'opérateur) ; seule la commission compte.
// À distance, les frais affichent la part prélevée par l'opérateur (isolée) et la part du PDV.
import { useEffect, useState } from 'react';
import Icon from '../ui/Icon.jsx';
import { Badge, ConfirmButton, MoneyInput, TextInput, EmptyRow } from '../ui/Primitives.jsx';
import { TX_CONTEXTS, TX_MAIN_OPERATORS, TX_OPERATORS, TX_OPERATOR_LABELS, TX_TYPES, TX_TYPE_LABELS } from '../../constants.js';
import { cibleOptions, distanceAllowed, rowFee } from '../../services/registre.js';
import { serviceCeiling, serviceKey } from '../../services/tarifs.js';
import { TX_STATUS, TX_STATUS_TONE, isCounted, statusChoices, statusOf } from '../../services/txstatus.js';
import { dateTime, fmt, formatNumber, formatPhone, formatTransId, fromDisplay, phoneDigits, rawTransId, toDisplay } from '../../utils/format.js';

export const COLUMNS = ['Date & heure', 'Opérateur', 'Numéro', 'Type de transaction', 'Cible / destinataire', 'Modalité d’exécution', 'Montant (MGA)', 'Frais (auto)', 'Commission (manuel / barème)', 'Références (Trans ID)', 'Saisi par / remarque'];

/** Détail des frais à distance : part opérateur (isolée) + part du point de vente. */
export function FeeSplit({ t }) {
  if (!(t.fOp > 0)) return null;
  return <small className="hint fee-split">dont opérateur {formatNumber(t.fOp)} (isolé) · PDV {formatNumber(t.f - t.fOp)}</small>;
}

function DateTimeCell({ value, onChange }) {
  const [text, setText] = useState(toDisplay(value));
  useEffect(() => setText(toDisplay(value)), [value]);
  const ok = fromDisplay(text) != null;
  return (
    <input className={`inp txt num${ok ? '' : ' bad'}`} value={text} placeholder="JJ/MM/AAAA HH:mm" aria-label="Date et heure" inputMode="numeric" data-col="t"
      onChange={(e) => { setText(e.target.value); const v = fromDisplay(e.target.value); if (v && v !== value) onChange(v); }}
      onBlur={() => setText(toDisplay(value))} />
  );
}

const opLabel = (o) => TX_OPERATOR_LABELS[o] || o;
const typeLabel = (t) => TX_TYPE_LABELS[t] || t;
/** Numéro affiché « 03X XX XXX XX » (texte libre conservé s'il ne contient aucun chiffre). */
export const showPhone = (n) => formatPhone(n) || n || '—';

function FeeHint({ t, tarifs }) {
  const g = rowFee(tarifs, t);
  if (g.status === 'aucun') return <small className="hint">sans frais</small>;
  if (t.type === 'Retrait') return <small className="hint">0 Ar · frais pris par l’opérateur</small>;
  if (g.status === 'sans-grille') return <small className="hint">Pas de grille : saisie libre</small>;
  if (g.status === 'indisponible') return <small className="hint bad">Non disponible pour ce montant (max {formatNumber(serviceCeiling(tarifs, t.op, t.service || tarifs?.operators?.[t.op]?.roles?.transfer) || 0)} Ar)</small>;
  if (t.fOp > 0) return <FeeSplit t={t} />;
  if (g.status === 'hors-grille') return t.m ? <small className="hint bad">Montant hors grille</small> : null;
  if (t.sim && t.fManual && g.fee !== t.f) return <small className="hint">simulateur · grille : {fmt(g.fee)}</small>;
  if (g.rule === 'depot-proximite') return <small className="hint">auto · dépôt à proximité</small>;
  return <small className="hint">auto{t.ctx === 'distance' && distanceAllowed(t.type) ? ' · à distance' : ''}{g.min != null ? ` · tranche ${formatNumber(g.min)}–${formatNumber(g.max)}` : ''}</small>;
}

/** Libellé de la source d'une commission (barème importé, règle, ajustement manuel tracé). */
function CommHint({ t }) {
  if (t.cManual) return <small className="hint" title="Ajustement manuel, tracé dans le journal d’audit">manuel{t.cBar != null && t.cBar !== t.c ? ` · barème ${formatNumber(t.cBar)}` : ''}</small>;
  return <small className="hint">{t.cSrc || 'barème'}</small>;
}

function StatusBadge({ t }) {
  const s = statusOf(t);
  if (!s) return null;
  return <Badge tone={TX_STATUS_TONE[s]}>{TX_STATUS[s]}</Badge>;
}

/** Demande de modification d'une transaction validée : explication obligatoire, adressée à l'Admin. */
function RequestBox({ t, onRequest, onCancel }) {
  const [text, setText] = useState('');
  return (
    <div className="corr-form tx-request">
      <textarea className="inp txt" rows={2} value={text} placeholder="Expliquez ce qui doit être corrigé et pourquoi (5 caractères minimum)" onChange={(e) => setText(e.target.value)} />
      <div className="acts">
        <button type="button" className="save" disabled={text.trim().length < 5} onClick={() => onRequest(t, text.trim())}><Icon name="send" />Envoyer à l’Admin</button>
        <button type="button" className="btn b" onClick={onCancel}>Annuler</button>
      </div>
    </div>
  );
}

export default function TransactionTable({ rows, canEdit, onChange, onDelete, nameOf, tarifs, reqIndex = {}, onValidate, onRequest, refCount = () => 0, isAdmin = false, canRequest = () => false }) {
  const ops = [...TX_MAIN_OPERATORS, ...TX_OPERATORS.filter((o) => !TX_MAIN_OPERATORS.includes(o))];
  const [asking, setAsking] = useState(null);
  return (
    <div className="scroll">
      <table className="reg reg11">
        <thead>
          <tr>{COLUMNS.map((c, i) => <th key={c} className={i >= 6 && i <= 8 ? 'n' : undefined}>{c}</th>)}<th /></tr>
        </thead>
        <tbody>
          {rows.length ? rows.map((t) => {
            const edit = canEdit(t);
            const cibles = cibleOptions(tarifs, t.op, t.type);
            const svc = serviceKey(t.service || '');
            const cible = cibles.find((o) => o.value === svc)?.label || cibles[0]?.label || '—';
            const ctxLabel = TX_CONTEXTS[distanceAllowed(t.type) ? t.ctx : 'proximite'];
            const rq = reqIndex[t.id] || {};
            const dup = t.ref && refCount(t.ref) > 1;
            const counted = isCounted(t);
            const refCell = (ro) => ro
              ? <><span className="num">{formatTransId(t.ref) || '—'}</span>{dup && <Badge tone="off">doublon</Badge>}</>
              : <>
                <TextInput value={formatTransId(t.ref)} placeholder="Trans ID" aria-label="Référence de transaction" data-col="ref" autoCapitalize="characters" onChange={(v) => onChange({ ...t, ref: rawTransId(v) }, 'ref')} />
                {dup && <small className="hint bad">Doublon : cette référence existe déjà</small>}
              </>;
            const actionCell = () => (
              <td className="nowrap tx-actions">
                {t.valid
                  ? <>
                    <Badge tone="ok"><Icon name="lock" className="sm" /> Validée</Badge>
                    <small className="hint">{nameOf(t.valid.by)} · {dateTime(t.valid.at)}</small>
                    {rq.granted && <Badge tone="wait">Modification autorisée</Badge>}
                    {!rq.granted && rq.pending && <Badge tone="wait">Demande en attente</Badge>}
                    {!rq.granted && !rq.pending && !isAdmin && canRequest(t) && <button type="button" className="btn y sm" onClick={() => setAsking(t.id)}><Icon name="edit" />Demander une modification</button>}
                  </>
                  : edit && <>
                    <ConfirmButton className="btn g sm" confirmLabel="Valider définitivement ?" disabled={!(t.m > 0) || statusOf(t) === 'revoir'} title={statusOf(t) === 'revoir' ? 'Statut « À revoir » : tranchez avant de valider' : 'Validation irréversible'} onConfirm={() => onValidate(t)}><Icon name="check" />Valider</ConfirmButton>
                    {(t.fManual || t.cManual) && <button type="button" className="x ok" title="Recalculer frais et commission d’après la grille et le barème" aria-label="Recalculer" onClick={() => onChange(t, 'reset')}><Icon name="reset" /></button>}
                    <button type="button" className="x" aria-label="Supprimer la transaction" onClick={() => onDelete(t.id)}><Icon name="trash" /></button>
                  </>}
                {t.valid && edit && rq.granted && <button type="button" className="x" aria-label="Supprimer la transaction" onClick={() => onDelete(t.id)}><Icon name="trash" /></button>}
              </td>
            );
            const askRow = asking === t.id && (
              <tr key={`${t.id}-ask`} className="ro"><td colSpan={12}><RequestBox t={t} onRequest={(x, text) => { onRequest(x, text); setAsking(null); }} onCancel={() => setAsking(null)} /></td></tr>
            );
            if (!edit) {
              return [
                <tr key={t.id} className={`ro${counted ? '' : ' tx-out'}`}>
                  <td className="num nowrap">{toDisplay(t.t)}</td><td>{opLabel(t.op)}</td><td className="num">{showPhone(t.num)}</td>
                  <td>{typeLabel(t.type)}<br /><StatusBadge t={t} /></td>
                  <td>{cible}</td><td>{ctxLabel}</td><td className="n">{fmt(t.m)}</td><td className="n">{fmt(t.f)}<FeeSplit t={t} /></td><td className="n">{fmt(t.c)}</td>
                  <td>{refCell(true)}</td><td><b>{nameOf(t.by)}</b>{t.rem ? <><br /><small>{t.rem}</small></> : null}</td>
                  {actionCell()}
                </tr>,
                askRow,
              ];
            }
            const set = (k, v) => onChange({ ...t, [k]: v }, k);
            const g = rowFee(tarifs, t);
            const freeFee = g.status === 'sans-grille';
            const sts = statusChoices(t.type);
            return [
              <tr key={t.id} data-id={t.id} className={counted ? '' : 'tx-out'}>
                <td style={{ minWidth: 150 }}><DateTimeCell value={t.t} onChange={(v) => set('t', v)} /></td>
                <td style={{ minWidth: 135 }}>
                  <select className="inp txt" value={t.op} aria-label="Opérateur" data-col="op" onChange={(e) => set('op', e.target.value)}>{ops.map((o) => <option key={o} value={o}>{opLabel(o)}</option>)}</select>
                </td>
                <td style={{ minWidth: 130 }}><TextInput value={formatPhone(t.num)} inputMode="tel" placeholder="03X XX XXX XX" aria-label="Numéro" data-col="num" onChange={(v) => set('num', phoneDigits(v))} /></td>
                <td style={{ minWidth: 135 }}>
                  <select className="inp txt" value={t.type} aria-label="Type de transaction" data-col="type" onChange={(e) => set('type', e.target.value)}>{TX_TYPES.map((o) => <option key={o} value={o}>{typeLabel(o)}</option>)}</select>
                  {sts.length > 0 && (
                    <select className={`inp txt st-select st-${statusOf(t)}`} value={statusOf(t)} aria-label="Statut de la transaction" data-col="st" disabled={sts.length < 2} onChange={(e) => set('st', e.target.value)}>
                      {sts.map((k) => <option key={k} value={k}>{TX_STATUS[k]}</option>)}
                    </select>
                  )}
                  {!counted && <small className="hint warn">{statusOf(t) === 'revoir' ? 'À revoir' : 'Échec'} : ni frais ni commission cumulés</small>}
                </td>
                <td style={{ minWidth: 160 }}>
                  <select className="inp txt" value={svc} aria-label="Cible / destinataire" data-col="service" disabled={cibles.length < 2} onChange={(e) => set('service', e.target.value)}>{cibles.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
                  {t.sim && <span className="hint sim-origin" title={t.sim}>Simulateur : {t.sim}</span>}
                </td>
                <td style={{ minWidth: 130 }}>
                  <select className="inp txt" value={distanceAllowed(t.type) ? t.ctx : 'proximite'} aria-label="Modalité d’exécution" data-col="ctx" disabled={!distanceAllowed(t.type)} title={!distanceAllowed(t.type) ? 'Toujours à proximité pour ce type' : undefined} onChange={(e) => set('ctx', e.target.value)}>
                    {Object.entries(TX_CONTEXTS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </select>
                </td>
                <td style={{ minWidth: 120 }}><MoneyInput value={t.m} label="Montant" data-col="m" onChange={(v) => set('m', v)} /></td>
                <td style={{ minWidth: 130 }}>
                  {freeFee && t.type !== 'Retrait'
                    ? <MoneyInput value={t.f} label="Frais" data-col="f" onChange={(v) => set('f', v)} />
                    : <output className="inp n ro-val" data-col="f" aria-label="Frais (automatique)">{formatNumber(t.f)}</output>}
                  <FeeHint t={t} tarifs={tarifs} />
                </td>
                <td style={{ minWidth: 120 }}>
                  <MoneyInput value={t.c} label="Commission" data-col="c" onChange={(v) => set('c', v)} />
                  <CommHint t={t} />
                </td>
                <td style={{ minWidth: 150 }}>{refCell(false)}</td>
                <td style={{ minWidth: 170 }}>
                  <div className="who-cell">{nameOf(t.by)}</div>
                  <TextInput value={t.rem} placeholder="Remarque" aria-label="Remarque" data-col="rem" onChange={(v) => set('rem', v)} />
                </td>
                {actionCell()}
              </tr>,
              askRow,
            ];
          }) : <EmptyRow cols={12}>Aucune transaction saisie pour ce jour.</EmptyRow>}
        </tbody>
      </table>
    </div>
  );
}
