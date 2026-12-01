// Tarifs & Commissions : simulateur au guichet, barème de commissions (Admin),
// grilles tarifaires issues de « tarifs_mobile_money_madagascar.xlsx » et import d'une nouvelle grille.
import { useState } from 'react';
import Icon from '../components/ui/Icon.jsx';
import { Badge, ConfirmButton, EmptyRow, MoneyInput } from '../components/ui/Primitives.jsx';
import { NO_FEE_TYPES, TX_OPERATORS, TX_TYPES } from '../constants.js';
import { useApp } from '../store/AppStore.jsx';
import { useAuth } from '../store/AuthStore.jsx';
import { useUI } from '../store/UIStore.jsx';
import { ANY, COMMISSION_MODES, commissionFor, describeRule, normRule } from '../services/commissions.js';
import { buildTarifs, feeFor, serviceCeiling, servicesFor } from '../services/tarifs.js';
import { readXlsx } from '../services/xlsx.js';
import { BAREME_TEMPLATE, importBaremeFile, mergeBareme } from '../services/bareme.js';
import { downloadFile } from '../services/files.js';
import { TX_OPERATOR_LABELS, TX_TYPE_LABELS } from '../constants.js';
import { dateTime, fmt, formatNumber, uid } from '../utils/format.js';

function Bareme() {
  const app = useApp();
  const auth = useAuth();
  const rules = app.bareme.map(normRule);
  const edit = auth.isAdmin;
  const save = (next) => app.actions.saveBareme(next);
  const set = (i, k, v) => save(rules.map((r, j) => (j === i ? { ...r, [k]: v, ...(k === 'op' || k === 'type' ? { service: ANY } : {}) } : r)));
  const add = () => save([...rules, normRule({ id: uid(), op: 'MVola', type: 'Retrait', mode: 'pct_frais', value: 0 })]);
  return (
    <div className="card stack">
      <div className="between">
        <div><div className="h3">Barème de commissions</div>
          <p className="sub">Commission de l’agent sur chaque opération (dépôt, retrait, transfert, crédit), par opérateur, type et service. « Tous » s’applique à défaut d’une règle plus précise. {edit ? 'Chaque modification est enregistrée aussitôt et s’applique aux nouvelles saisies.' : 'Seul le gérant peut modifier le barème.'}</p></div>
        {edit && <button className="btn y" onClick={add}><Icon name="plus" />Ajouter une règle</button>}
      </div>
      <div className="scroll">
        <table className="rules">
          <thead><tr><th>Opérateur</th><th>Type</th><th>Service</th><th>Mode</th><th className="n">Valeur</th><th className="n">Minimum</th><th className="n">Maximum</th><th>Active</th><th /></tr></thead>
          <tbody>
            {rules.length ? rules.map((r, i) => {
              const svcs = r.op !== ANY && r.type !== ANY ? servicesFor(app.tarifs, r.op, r.type) : [];
              return edit ? (
                <tr key={r.id || i}>
                  <td><select className="inp txt" value={r.op} onChange={(e) => set(i, 'op', e.target.value)}><option value={ANY}>Tous</option>{TX_OPERATORS.map((o) => <option key={o}>{o}</option>)}</select></td>
                  <td><select className="inp txt" value={r.type} onChange={(e) => set(i, 'type', e.target.value)}><option value={ANY}>Tous</option>{TX_TYPES.map((o) => <option key={o}>{o}</option>)}</select></td>
                  <td><select className="inp txt" value={r.service} onChange={(e) => set(i, 'service', e.target.value)}><option value={ANY}>Tous</option>{svcs.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select></td>
                  <td><select className="inp txt" value={r.mode} onChange={(e) => set(i, 'mode', e.target.value)}>{Object.entries(COMMISSION_MODES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>
                  <td style={{ minWidth: 100 }}><MoneyInput value={r.value} label="Valeur" onChange={(v) => set(i, 'value', v)} placeholder={r.mode === 'fixe' ? 'Ar' : '%'} /></td>
                  <td style={{ minWidth: 100 }}><MoneyInput value={r.min} label="Minimum" onChange={(v) => set(i, 'min', v)} /></td>
                  <td style={{ minWidth: 100 }}><MoneyInput value={r.max} label="Maximum" onChange={(v) => set(i, 'max', v)} placeholder="sans" /></td>
                  <td><input type="checkbox" checked={r.active} aria-label="Règle active" onChange={(e) => set(i, 'active', e.target.checked)} /></td>
                  <td><ConfirmButton className="x" confirmLabel="OK ?" ariaLabel="Supprimer la règle" onConfirm={() => save(rules.filter((_, j) => j !== i))}><Icon name="trash" /></ConfirmButton></td>
                </tr>
              ) : (
                <tr key={r.id || i}><td>{r.op === ANY ? 'Tous' : r.op}</td><td>{r.type === ANY ? 'Tous' : r.type}</td><td>{r.service === ANY ? 'Tous' : servicesFor(app.tarifs, r.op, r.type).find((s) => s.key === r.service)?.label || r.service}</td>
                  <td colSpan={4}>{describeRule(r)}</td><td>{r.active ? <Badge tone="ok">Oui</Badge> : <Badge>Non</Badge>}</td><td /></tr>
              );
            }) : <EmptyRow cols={9}>Aucune règle : les commissions sont à 0 tant que le gérant n’a pas défini le barème.</EmptyRow>}
          </tbody>
        </table>
      </div>
    </div>
  );
}


/** Barèmes de commission par opérateur (fichier importé : type / modalité / tranche de montant). */
function BaremeOperateurs() {
  const app = useApp();
  const auth = useAuth();
  const ui = useUI();
  const ops = Object.keys(app.baremeOps.operators || {});
  const [op, setOp] = useState(ops[0] || 'MVola');
  const [msg, setMsg] = useState('');
  const g = app.baremeOps.operators?.[op];
  const show = (c) => (c ? (c.mode === 'pct' ? `${String(c.v).replace('.', ',')} %` : formatNumber(c.v)) : '—');
  const importFile = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setMsg('Lecture du fichier…');
    try {
      const imported = await importBaremeFile(f.name, await f.arrayBuffer());
      const n = Object.keys(imported.operators).length;
      if (!n) throw new Error(imported.warnings[0] || 'Aucun barème MVola, Orange Money ou Airtel Money reconnu dans ce fichier.');
      await app.actions.saveBaremeOps(mergeBareme(app.baremeOps, imported));
      await auth.audit('bareme', `Barème de commission importé par ${auth.user.nom} : ${f.name} (${Object.keys(imported.operators).map((o) => TX_OPERATOR_LABELS[o] || o).join(', ')})`);
      setOp(Object.keys(imported.operators)[0]);
      setMsg(`Barème importé : ${n} opérateur(s).${imported.warnings.length ? ` ${imported.warnings.length} avertissement(s) : ${imported.warnings.slice(0, 3).join(' · ')}` : ''}`);
      ui.notify('Barème de commission appliqué au registre');
    } catch (err) { setMsg(`Import impossible : ${err.message || err}`); }
  };
  const remove = async () => {
    const operators = { ...app.baremeOps.operators }; delete operators[op];
    await app.actions.saveBaremeOps({ ...app.baremeOps, operators });
    await auth.audit('bareme', `Barème de commission ${TX_OPERATOR_LABELS[op] || op} supprimé par ${auth.user.nom}`);
    setOp(Object.keys(operators)[0] || 'MVola');
  };
  return (
    <div className="card stack">
      <div className="between">
        <div><div className="h3">Barèmes de commission par opérateur</div>
          <p className="sub">Importez le règlement de commission de chaque opérateur (MVola, Orange Money, Airtel Money) : une ligne par tranche de montant, une colonne par type d’opération (Dépôt, Retrait, Transfert, Crédit ; « … à distance » / « … à proximité » pour distinguer la modalité). Il est relié au Registre : la commission est pré-remplie d’après l’opérateur, le type, la modalité et le montant, avec ajustement manuel tracé. Enregistré dans la base partagée (data/db_rh_service.json) et le cache local. Les retraits n’ont aucun frais PDV : seule la commission compte.</p></div>
        {ops.length > 0 && <div className="tabs" role="tablist">{ops.map((o) => <button key={o} className={o === op ? 'on' : ''} onClick={() => setOp(o)}>{TX_OPERATOR_LABELS[o] || o}</button>)}</div>}
      </div>
      {g ? (
        <>
          <p className="hint">Source : {g.source} · importé le {dateTime(g.importedAt)} · « — » = pas de commission pour cette tranche.</p>
          <div className="scroll">
            <table className="grid-table">
              <thead><tr><th className="n">Min (Ar)</th><th className="n">Max (Ar)</th>{g.cols.map((c) => <th key={c.key} className="n">{TX_TYPE_LABELS[c.type] || c.type}{c.ctx === 'distance' ? ' · à distance' : c.ctx === 'proximite' ? ' · à proximité' : ''}</th>)}</tr></thead>
              <tbody>{g.rows.map((r) => <tr key={r.min}><td className="n">{formatNumber(r.min)}</td><td className="n">{formatNumber(r.max)}</td>{g.cols.map((c) => <td key={c.key} className={`n${r.values[c.key] ? '' : ' na'}`}>{show(r.values[c.key])}</td>)}</tr>)}</tbody>
            </table>
          </div>
        </>
      ) : <p className="hint">Aucun barème importé : les commissions suivent les règles générales ci-dessus.</p>}
      {auth.isAdmin && (
        <div className="between">
          <label className="fld m0"><span>Ajouter / remplacer le barème d’un opérateur (.xlsx ou .csv)</span><input type="file" accept=".xlsx,.csv" onChange={importFile} /></label>
          <div className="acts">
            <button type="button" className="btn b" onClick={() => downloadFile('Modele_bareme_commission.csv', `\uFEFF${BAREME_TEMPLATE}`, 'text/csv')}><Icon name="file" />Télécharger un modèle</button>
            {g && <ConfirmButton className="btn r" confirmLabel="Confirmer la suppression" onConfirm={remove}>Supprimer ce barème</ConfirmButton>}
          </div>
        </div>
      )}
      {msg && <div className="msg">{msg}</div>}
    </div>
  );
}

function Grilles() {
  const app = useApp();
  const auth = useAuth();
  const ui = useUI();
  const ops = Object.keys(app.tarifs.operators || {});
  const [op, setOp] = useState(ops[0] || 'MVola');
  const [msg, setMsg] = useState('');
  const grid = app.tarifs.operators?.[op];
  const custom = !!app.meta.tarifs;

  const importFile = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setMsg('Lecture du fichier…');
    try {
      const t = buildTarifs(await readXlsx(await f.arrayBuffer()), f.name);
      const n = Object.keys(t.operators).length;
      if (!n) throw new Error('Aucune feuille MVola, Orange Money ou Airtel Money reconnue dans ce fichier.');
      await app.actions.saveTarifs(t);
      await auth.audit('tarifs', `Grille tarifaire importée par ${auth.user.nom} : ${f.name} (${n} opérateur(s))`);
      setMsg(`Grille importée : ${n} opérateur(s).${t.warnings.length ? ` ${t.warnings.length} avertissement(s) ci-dessous.` : ''}`);
      ui.notify('Nouvelle grille tarifaire appliquée');
    } catch (err) {
      setMsg(`Import impossible : ${err.message || err}`);
    }
  };

  return (
    <div className="card stack">
      <div className="between">
        <div><div className="h3">Grilles tarifaires Mobile Money</div>
          <p className="sub">Source : {app.tarifs.source} {custom ? `· importée le ${dateTime(app.tarifs.importedAt)}` : '· grille d’origine intégrée'} · « — » = opération non disponible pour la tranche.</p></div>
        <div className="tabs" role="tablist">{ops.map((o) => <button key={o} className={o === op ? 'on' : ''} onClick={() => setOp(o)}>{o}</button>)}</div>
      </div>
      {app.tarifs.warnings?.length > 0 && (
        <div className="warnlist">{app.tarifs.warnings.map((w) => <div key={w}>{w}</div>)}</div>
      )}
      {app.tarifs.notes?.map((n) => <p key={n} className="hint">{n}</p>)}
      {grid?.roles && (
        <div className="rules-box">
          <b>Règles appliquées par le simulateur ({op})</b>
          <ul>
            <li>Transfert de référence : <b>{grid.services.find((s) => s.key === grid.roles.transfer)?.label || '—'}</b>{grid.roles.appli ? <> · option Appli : <b>{grid.services.find((s) => s.key === grid.roles.appli)?.label}</b></> : null} · retrait de référence : <b>{grid.services.find((s) => s.key === grid.roles.retrait)?.label || '—'}</b></li>
            <li>À proximité : frais de la grille ; dépôt gratuit.</li>
            <li>À distance : milieu de tranche = transfert × 2 ; borne haute = transfert (tranche actuelle) + transfert (tranche suivante) ; dernière tranche × 2.</li>
            <li>Maka Tsy Banga : capital envoyé = net + retrait ; frais = transfert du contexte + retrait.</li>
            {grid.computed?.length > 0 && <li>Colonnes calculées du fichier, recalculées et non importées : {grid.computed.map((c) => `${c.label}${c.formula ? ` (= ${c.formula})` : ''}`).join(' · ')}</li>}
          </ul>
        </div>
      )}
      {grid && (
        <div className="scroll">
          <table className="grid-table">
            <thead><tr><th className="n">Min (Ar)</th><th className="n">Max (Ar)</th>{grid.services.map((s) => <th key={s.key} className="n" title={`Type : ${s.type}`}>{s.label}</th>)}</tr></thead>
            <tbody>
              {grid.rows.map((r) => (
                <tr key={r.min}>
                  <td className="n">{formatNumber(r.min)}</td><td className="n">{formatNumber(r.max)}</td>
                  {grid.services.map((s) => (r.values[s.key] == null ? <td key={s.key} className="na">—</td> : <td key={s.key} className="n">{formatNumber(r.values[s.key])}</td>))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {auth.isAdmin && (
        <div className="between">
          <label className="fld m0"><span>Importer une nouvelle grille (.xlsx, même présentation)</span><input type="file" accept=".xlsx" onChange={importFile} /></label>
          {custom && <ConfirmButton className="btn b" confirmLabel="Confirmer le retour" onConfirm={async () => { await app.actions.saveTarifs(null); await auth.audit('tarifs', `Retour à la grille tarifaire d’origine par ${auth.user.nom}`); setMsg('Grille d’origine rétablie.'); }}>Revenir à la grille d’origine</ConfirmButton>}
        </div>
      )}
      {msg && <div className="msg">{msg}</div>}
    </div>
  );
}

export default function TarifsPage() {
  return (
    <>
      <Bareme />
      <BaremeOperateurs />
      <Grilles />
    </>
  );
}
