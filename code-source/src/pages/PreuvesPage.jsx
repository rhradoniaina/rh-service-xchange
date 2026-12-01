// Preuves & Signaux : remises de fonds, règlements et paiements entre agents,
// confirmés par le destinataire et supervisés par l'Admin. Tout est définitif.
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import Icon from '../components/ui/Icon.jsx';
import { Badge, MoneyInput, Stat , PrintBrand } from '../components/ui/Primitives.jsx';
import { APP_NAME, APP_VERSION } from '../constants.js';
import { useApp } from '../store/AppStore.jsx';
import { useAuth } from '../store/AuthStore.jsx';
import { useUI } from '../store/UIStore.jsx';
import { ACTION_LABEL, FUND_KIND_LABEL, PROOF_KINDS, PROOF_MODES, PROOF_STATUS, pendingFor, canAnswerProof } from '../services/proofs.js';

/** Libellé « de → vers » d'une preuve (agents, tiers ou points de vente). */
export function proofRoute(p, displayName) {
  if (p.kind === 'entraide') return `${p.fromPdv} → ${p.toPdv}${p.to ? ` (${displayName(p.to)})` : ''}`;
  return `${displayName(p.from)} → ${p.to ? displayName(p.to) : `${p.toName} (tiers)`}`;
}
import { dateTime, fmt, longDate, uid } from '../utils/format.js';

/** Bon de remise imprimable (A5 / A4). */
export function ProofReceipt({ proof }) {
  const auth = useAuth();
  if (!proof) return null;
  const [, st] = PROOF_STATUS[proof.status];
  return createPortal(
    <div className="print-report" aria-hidden="true">
      <header className="pr-head">
        <PrintBrand sub="Preuve inter-agents sous supervision" />
        <div className="pr-title"><h1>{PROOF_KINDS[proof.kind]}</h1><div>Référence {proof.ref}</div><div className="pr-state">{st}</div></div>
      </header>
      <section className="pr-kpis">
        <div className="hl"><span>Montant</span><b>{fmt(proof.montant)}</b></div>
        <div><span>Mode</span><b>{proof.mode}</b></div>
        <div><span>Journée</span><b>{proof.date}</b></div>
        <div><span>Statut</span><b>{st}</b></div>
      </section>
      <table><tbody>
        <tr><td>Émetteur</td><td>{auth.displayName(proof.from)} — {proof.fromPdv || proof.pdv}</td></tr>
        <tr><td>Destinataire</td><td>{proof.kind === 'entraide' ? `${proof.toPdv}${proof.to ? ` — ${auth.displayName(proof.to)}` : ''}${proof.answeredBy ? ` — réponse de ${auth.displayName(proof.answeredBy)}` : ''}` : proof.to ? auth.displayName(proof.to) : `${proof.toName} (tiers hors application)`}</td></tr>
        <tr><td>Motif</td><td>{proof.motif}</td></tr>
        {proof.link && <tr><td>Ligne de fonds liée</td><td>{FUND_KIND_LABEL[proof.link.kind]} — {proof.link.label}</td></tr>}
      </tbody></table>
      <h2>Traçabilité</h2>
      <table><tbody>{proof.history.map((h) => <tr key={h.seq}><td>{dateTime(h.at)}</td><td>{ACTION_LABEL[h.action]} par {auth.displayName(h.by)}{h.comment ? ` — ${h.comment}` : ''}</td><td className="n">journal n° {h.seq}</td></tr>)}</tbody></table>
      <section className="pr-sign">
        <div><span>L’émetteur</span><div className="line" /><small>Nom et signature</small></div>
        <div><span>Le destinataire</span><div className="line" /><small>Nom et signature</small></div>
      </section>
      <footer className="pr-foot"><div>Empreinte d’émission SHA-256 : {proof.hash}</div>Édité le {dateTime(new Date().toISOString())} — {APP_NAME} v{APP_VERSION}</footer>
    </div>,
    document.body,
  );
}

export function ProofCard({ p, onPrint }) {
  const app = useApp();
  const auth = useAuth();
  const ui = useUI();
  const [mode, setMode] = useState(null); // 'dispute' | 'reject' | 'validate'
  const [comment, setComment] = useState('');
  const [tone, label] = PROOF_STATUS[p.status];
  const me = auth.user;
  const canAnswer = canAnswerProof(p, me, app.agentOf);
  const canSupervise = auth.isAdmin && ['confirme', 'conteste', 'a_superviser'].includes(p.status);
  const act = async (action, text) => {
    if ((action === 'dispute' || action === 'reject') && (text || '').trim().length < 3) return ui.notify('Indiquez le motif (3 caractères minimum).', true);
    const verb = ACTION_LABEL[action].toLowerCase();
    await app.actions.append('proof', { id: p.id, action, by: me.id, pdv: app.pdv, comment: (text || '').trim(), label: `${p.kind === 'entraide' ? 'Entraide' : 'Preuve'} ${p.ref} ${verb} par ${me.nom}${text ? ` : ${text.trim()}` : ''}` });
    setMode(null); setComment('');
    ui.notify(`Preuve ${p.ref} : ${verb}`);
  };
  return (
    <div className={`proof ${tone}`}>
      <div className="between">
        <div>
          <div className="h3 sm">{PROOF_KINDS[p.kind]} · <span className="num">{fmt(p.montant)}</span> <Badge tone={tone}>{label}</Badge></div>
          <div className="sub">
            {p.ref} · {proofRoute(p, auth.displayName)} · {p.mode} · émise par {auth.displayName(p.from)} · journée du {p.date}{p.kind !== 'entraide' ? ` · ${p.pdv}` : ''}
          </div>
        </div>
        <button className="btn b" onClick={() => onPrint(p.id)}><Icon name="file" />Bon</button>
      </div>
      <p className="motif">{p.motif}{p.link ? <span className="sub"> — ligne liée : {FUND_KIND_LABEL[p.link.kind]} « {p.link.label} »</span> : null}</p>
      <ol className="timeline">
        {p.history.map((h) => <li key={h.seq}><b>{ACTION_LABEL[h.action]}</b> par {auth.displayName(h.by)} · {dateTime(h.at)}{h.comment ? <> — <i>{h.comment}</i></> : null}</li>)}
      </ol>
      {(canAnswer || canSupervise) && !mode && (
        <div className="acts">
          {canAnswer && <><button className="save" onClick={() => act('confirm')}><Icon name="check" />Confirmer la réception{p.kind === 'entraide' ? ` au ${p.toPdv}` : ''}</button><button className="btn r" onClick={() => setMode('dispute')}>Contester</button></>}
          {canSupervise && <><button className="save" onClick={() => setMode('validate')}><Icon name="shield" />Valider</button><button className="btn r" onClick={() => setMode('reject')}>Rejeter</button></>}
        </div>
      )}
      {mode && (
        <div className="corr-form">
          <textarea className="inp txt" rows={2} value={comment} placeholder={mode === 'validate' ? 'Commentaire de supervision (facultatif)' : 'Motif (obligatoire)'} onChange={(e) => setComment(e.target.value)} />
          <div className="acts">
            <button className={mode === 'validate' ? 'save' : 'btn r'} onClick={() => act(mode, comment)}>{mode === 'dispute' ? 'Contester (définitif)' : mode === 'reject' ? 'Rejeter (définitif)' : 'Valider (définitif)'}</button>
            <button className="btn b" onClick={() => setMode(null)}>Annuler</button>
          </div>
        </div>
      )}
    </div>
  );
}

function EmitForm() {
  const app = useApp();
  const auth = useAuth();
  const ui = useUI();
  const draft = ui.proofDraft;
  const agents = Object.values(app.users).filter((u) => u.id !== auth.user.id && (u.role === 'admin' || u.statut === 'valide'));
  const blank = { kind: 'remise', to: agents[0]?.id || 'tiers', toName: '', montant: 0, mode: 'Espèces', motif: '', link: null };
  const [f, setF] = useState(blank);
  const [err, setErr] = useState('');
  useEffect(() => {
    if (!draft) return;
    setF({ ...blank, ...draft, to: draft.to || 'tiers' });
    ui.setProofDraft(null);
    requestAnimationFrame(() => document.getElementById('proof-form')?.scrollIntoView({ block: 'center' }));
  }, [draft]);
  const day = app.days[ui.date];
  const pdvNow = app.pdv;
  const lines = day ? ['ded', 'add'].flatMap((kind) => day.c[kind].filter((l) => l.m > 0).map((l) => ({ kind, line: l }))) : [];
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const emit = async () => {
    if (!(f.montant > 0)) return setErr('Indiquez un montant.');
    if (f.to === 'tiers' && f.toName.trim().length < 2) return setErr('Indiquez le nom du tiers.');
    if (f.motif.trim().length < 3) return setErr('Indiquez le motif.');
    setErr('');
    const id = uid();
    const to = f.to === 'tiers' ? null : f.to;
    const toName = to ? auth.displayName(to) : f.toName.trim();
    await app.actions.append('proof', { id, action: 'emit', by: auth.user.id, pdv: pdvNow, kind: f.kind, to, toName, montant: Math.round(f.montant), mode: f.mode, motif: f.motif.trim(), date: ui.date, link: f.link ? { ...f.link, pdv: f.link.pdv || pdvNow } : null,
      label: `${PROOF_KINDS[f.kind]} de ${fmt(f.montant)} émise par ${auth.user.nom} vers ${toName}` });
    setF(blank);
    ui.notify(to ? 'Preuve émise : en attente de confirmation du destinataire.' : 'Preuve émise : en attente de supervision.');
  };
  return (
    <div className="card stack" id="proof-form">
      <div><div className="h3">Émettre une preuve</div><p className="sub">Pour toute remise de fonds, tout règlement ou paiement entre agents, ou avec un tiers. Une preuve émise est définitive : elle ne peut être ni modifiée ni supprimée.</p></div>
      <div className="form three">
        <label><span className="fl">Nature</span><select className="inp txt" value={f.kind} onChange={(e) => set('kind', e.target.value)}>{Object.entries(PROOF_KINDS).filter(([k]) => k !== 'signal' && k !== 'entraide').map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label><span className="fl">Destinataire</span>
          <select className="inp txt" value={f.to} onChange={(e) => set('to', e.target.value)}>
            {agents.map((u) => <option key={u.id} value={u.id}>{u.nom}{u.role === 'admin' ? ' (gérant)' : ''}</option>)}
            <option value="tiers">Tiers hors application…</option>
          </select>
        </label>
        {f.to === 'tiers' ? <label><span className="fl">Nom du tiers</span><input className="inp txt" value={f.toName} onChange={(e) => set('toName', e.target.value)} placeholder="Nom, téléphone" /></label> : <div />}
        <label><span className="fl">Montant (Ar)</span><MoneyInput value={f.montant} onChange={(v) => set('montant', v)} label="Montant de la preuve" /></label>
        <label><span className="fl">Mode</span><select className="inp txt" value={f.mode} onChange={(e) => set('mode', e.target.value)}>{PROOF_MODES.map((m) => <option key={m}>{m}</option>)}</select></label>
        <label><span className="fl">Ligne de fonds liée (journée du {ui.date})</span>
          <select className="inp txt" value={f.link ? `${f.link.kind}|${f.link.lineId}` : ''} onChange={(e) => {
            const [kind, lineId] = e.target.value.split('|');
            const l = lines.find((x) => x.kind === kind && x.line.id === lineId);
            set('link', l ? { date: ui.date, pdv: pdvNow, kind, lineId, label: `${l.line.n || '—'} · ${fmt(l.line.m)}` } : null);
          }}>
            <option value="">Aucune</option>
            {lines.map(({ kind, line }) => <option key={`${kind}|${line.id}`} value={`${kind}|${line.id}`}>{kind === 'ded' ? '− ' : '+ '}{line.n || '—'} · {fmt(line.m)}</option>)}
          </select>
        </label>
        <label className="full"><span className="fl">Motif</span><textarea className="inp txt" rows={2} value={f.motif} onChange={(e) => set('motif', e.target.value)} placeholder="Ex. : remise de la caisse du matin, règlement de l’avance de Mamisoa…" /></label>
      </div>
      {err && <div className="msg bad">{err}</div>}
      <div className="acts"><button className="save" onClick={emit}><Icon name="send" />Émettre la preuve (définitif)</button></div>
    </div>
  );
}

const FILTERS = { todo: 'À traiter', open: 'En cours', valide: 'Validées', rejete: 'Rejetées', all: 'Toutes' };

export default function PreuvesPage() {
  const app = useApp();
  const auth = useAuth();
  const ui = useUI();
  const [filter, setFilter] = useState('todo');
  const [printId, setPrintId] = useState(null);
  const all = useMemo(() => Object.values(app.proofs)
    .filter((p) => auth.isAdmin || p.from === auth.user.id || p.to === auth.user.id || p.answeredBy === auth.user.id || (p.kind === 'entraide' && (app.agentOf(auth.user.id, p.fromPdv) || app.agentOf(auth.user.id, p.toPdv))))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [app.proofs, auth.isAdmin, auth.user.id]);
  const todo = pendingFor(app.proofs, auth.user, app.agentOf);
  const list = filter === 'todo' ? todo : filter === 'open' ? all.filter((p) => !['valide', 'rejete'].includes(p.status)) : filter === 'all' ? all : all.filter((p) => p.status === filter);
  useEffect(() => {
    if (!printId) return undefined;
    const t = setTimeout(() => { window.print(); setPrintId(null); }, 50);
    return () => clearTimeout(t);
  }, [printId]);
  return (
    <>
      <div className="kpis">
        <Stat label="À traiter par moi" value={todo.length} tone={todo.length ? 'am' : 'em'} icon="bell" />
        <Stat label="En cours" value={all.filter((p) => !['valide', 'rejete'].includes(p.status)).length} tone="bl" icon="clock" />
        <Stat label="Validées" value={all.filter((p) => p.status === 'valide').length} tone="em" icon="shield" />
        <Stat label="Contestées / rejetées" value={all.filter((p) => ['conteste', 'rejete'].includes(p.status)).length} tone="rd" icon="lock" />
      </div>
      <EmitForm />
      <div className="card stack">
        <div className="between">
          <div><div className="h3">Preuves et signaux</div><p className="sub">{auth.isAdmin ? 'Vous supervisez toutes les preuves. ' : 'Vos preuves émises et reçues. '}Journée sélectionnée : {longDate(ui.date)}.</p></div>
          <div className="tabs">{Object.entries(FILTERS).map(([k, l]) => <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{l}{k === 'todo' && todo.length ? ` (${todo.length})` : ''}</button>)}</div>
        </div>
        {list.length ? list.map((p) => <ProofCard key={p.id} p={p} onPrint={setPrintId} />) : <p className="sub">Aucune preuve dans cette catégorie.</p>}
      </div>
      <ProofReceipt proof={printId ? app.proofs[printId] : null} />
    </>
  );
}
