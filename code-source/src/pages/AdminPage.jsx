// Panneau de contrôle : pointage en temps réel, comptes collaborateurs,
// intégrité du journal, sauvegarde et réglages.
import { useEffect, useState } from 'react';
import Icon from '../components/ui/Icon.jsx';
import { Badge, ConfirmButton, EmptyRow, MoneyInput, TextInput, Field } from '../components/ui/Primitives.jsx';
import { PROFILE_FIELDS, SELF_EDITABLE_FIELDS } from '../constants.js';
import ProfileForm from '../components/formulaires/ProfileForm.jsx';
import PhotoField, { Avatar } from '../components/formulaires/PhotoField.jsx';
import { validateProfile } from '../utils/validation.js';
import PendingApprovals from '../components/admin/PendingApprovals.jsx';
import ExportZipCard from '../components/export/ExportZipCard.jsx';
import ActivityJournal from '../components/admin/ActivityJournal.jsx';
import { unzip } from '../services/xlsx.js';
import { useApp } from '../store/AppStore.jsx';
import { useAuth } from '../store/AuthStore.jsx';
import { useUI } from '../store/UIStore.jsx';
import { verifyLedger } from '../services/ledger.js';
import { verifySeals } from '../services/seal.js';
import { storageEstimate, allFiles } from '../services/persistence.js';
import { sha256Hex } from '../utils/crypto.js';
import { humanSize } from '../utils/image.js';
import { copyText, downloadFile } from '../services/files.js';
import { hashPassword } from '../utils/crypto.js';
import { cap1, dateTime, duration, hm, longDate, monthName, shortDate, today, uid } from '../utils/format.js';

const STATUT = { valide: ['ok', 'Validé'], desactive: ['off', 'Désactivé'], attente: ['wait', 'En attente'] };

function StaffCard({ u }) {
  const app = useApp();
  const auth = useAuth();
  const ui = useUI();
  const [mode, setMode] = useState(null); // 'edit' | 'pwd'
  const [errors, setErrors] = useState({});
  const [vals, setVals] = useState(u);
  // Le gérant modifie les données administratives ; les téléphones restent au collaborateur.
  const saveEdit = async () => {
    const er = validateProfile(vals, PROFILE_FIELDS.map(([k]) => k).filter((k) => !SELF_EDITABLE_FIELDS.includes(k)));
    if (!vals.photo) er.photo = 'Photo obligatoire.';
    setErrors(er);
    if (Object.keys(er).length) return;
    const r = await auth.adminUpdateProfile(u, vals);
    if (r.error) return setErrors(r.error);
    setMode(null); ui.notify(r.changed.length ? `Fiche de ${vals.nom} enregistrée` : 'Aucune modification');
  };
  const aff = app.meta.affectations?.value?.[u.id] || [];
  const toggleAff = async (id) => {
    const next = aff.includes(id) ? aff.filter((x) => x !== id) : [...aff, id];
    await app.actions.saveAffectation(u.id, next);
    await auth.audit('affectation', `${u.nom} affecté(e) à : ${next.length ? next.join(', ') : 'tous les points de vente'} (par ${auth.user.nom})`, u.id);
  };
  const [tmp, setTmp] = useState('');
  const [tone, label] = STATUT[u.statut] || STATUT.attente;

  const setStatut = async (statut, verb) => {
    await app.actions.putUser({ ...u, statut, statutAt: new Date().toISOString() });
    await auth.audit(statut, `${u.nom} : compte ${verb} par ${auth.user.nom}`, u.id);
    ui.notify(`${u.nom} : compte ${verb}`);
  };
  // Assistance « mot de passe oublié » : mot de passe PROVISOIRE que le collaborateur doit
  // remplacer à sa connexion. Le gérant ne connaît jamais le mot de passe définitif.
  const resetPwd = async () => {
    if (tmp.length < 6) return setErrors({ tmp: '6 caractères minimum.' });
    await app.actions.putUser({ ...u, pwd: await hashPassword(tmp), mustChange: true });
    await auth.audit('pwd', `Assistance : mot de passe provisoire remis à ${u.nom} par ${auth.user.nom}`, u.id);
    await app.actions.append('msg', { id: uid(), from: auth.user.id, to: u.id, body: 'Assistance : un mot de passe provisoire vous a été remis à votre demande. Vous devrez le remplacer par le vôtre à la prochaine connexion.' });
    setMode(null); setTmp(''); ui.notify(`Mot de passe provisoire enregistré pour ${u.nom}`);
  };

  return (
    <div className="staff">
      <div className="between">
        <div>
          <div className="staff-id">
            <Avatar user={u} />
            <div>
              <b className="wh lg">{u.nom}</b> <Badge tone={tone}>{label}</Badge> {u.matricule && <span className="badge b-blue">{u.matricule}</span>}
              <div className="sub">{u.tel1} · CIN {u.cin} · inscrit le {dateTime(u.createdAt)}{u.mustChange ? ' · mot de passe provisoire' : ''}{u.photo ? '' : ' · photo manquante'}</div>
            </div>
          </div>
        </div>
        <div className="acts">
          {u.statut !== 'valide'
            ? <button className="btn g" onClick={() => setStatut('valide', u.statut === 'desactive' ? 'réactivé' : 'validé')}><Icon name="check" />{u.statut === 'desactive' ? 'Réactiver' : 'Valider'}</button>
            : <ConfirmButton className="btn r" confirmLabel="Confirmer ?" onConfirm={() => setStatut('desactive', 'désactivé')}>Désactiver</ConfirmButton>}
          <button className="btn b" onClick={() => { setVals(u); setErrors({}); setMode(mode === 'edit' ? null : 'edit'); }}><Icon name="edit" />Modifier la fiche</button>
          <button className="btn y" onClick={() => { setErrors({}); setMode(mode === 'pwd' ? null : 'pwd'); }}><Icon name="lock" />Mot de passe oublié</button>
        </div>
      </div>
      {mode === 'edit' && (
        <div className="form" style={{ marginTop: 14 }}>
          <p className="sub full">Données administratives et personnelles. Les numéros de téléphone <Icon name="lock" className="sm" /> appartiennent au collaborateur ; le matricule {u.matricule} est définitif. Les caisses et transactions ne sont jamais modifiables ici.</p>
          <PhotoField value={vals.photo} onChange={(v) => setVals((x) => ({ ...x, photo: v }))} error={errors.photo} label="Photo de profil" />
          <ProfileForm values={vals} onChange={setVals} errors={errors} idPrefix={`ef-${u.id}`} locked={SELF_EDITABLE_FIELDS} />
          <div className="full acts"><button className="save" onClick={saveEdit}><Icon name="save" />Enregistrer la fiche</button><button className="btn b" onClick={() => setMode(null)}>Annuler</button></div>
        </div>
      )}
      {u.statut === 'valide' && app.pdvs.length > 1 && (
        <div className="aff">
          <span className="sub">Points de vente :</span>
          {app.pdvs.map((p) => <label key={p.id} className="chk"><input type="checkbox" checked={aff.includes(p.id)} onChange={() => toggleAff(p.id)} />{p.id}</label>)}
          <span className="sub">{aff.length ? '' : '(aucune case = tous)'}</span>
        </div>
      )}
      {mode === 'pwd' && (
        <div className="form" style={{ marginTop: 14 }}>
          <Field label="Mot de passe provisoire, à la demande du collaborateur (il devra le remplacer)" error={errors.tmp}>
            <TextInput value={tmp} onChange={setTmp} placeholder="6 caractères minimum" />
          </Field>
          <div className="acts end"><button className="save" onClick={resetPwd}><Icon name="lock" />Enregistrer le mot de passe provisoire</button></div>
        </div>
      )}
      <details>
        <summary>Fiche complète</summary>
        <dl><div><dt>Matricule</dt><dd>{u.matricule || '—'}</dd></div>{PROFILE_FIELDS.map(([k, l]) => <div key={k}><dt>{l}</dt><dd>{u[k] || '—'}</dd></div>)}</dl>
      </details>
    </div>
  );
}

export function DataCard() {
  const app = useApp();
  const auth = useAuth();
  const ui = useUI();
  const [check, setCheck] = useState(null);
  const [est, setEst] = useState(null);
  const [msg, setMsg] = useState('');
  useEffect(() => { storageEstimate().then(setEst); }, [app.ledger.length]);
  const [seals, setSeals] = useState(null);
  useEffect(() => { verifyLedger(app.ledger).then(setCheck); }, [app.ledger]);
  useEffect(() => {
    // Vérifie les journées scellées de TOUS les points de vente.
    Promise.all(Object.keys(app.daysBy).map((p) => verifySeals(app.daysBy[p], app.txBy[p] || {}, app.sealsBy[p] || {}).then((l) => l.map((x) => ({ ...x, date: `${p} ${x.date}` })))))
      .then((ls) => setSeals(ls.flat()));
  }, [app.daysBy, app.txBy, app.sealsBy]);

  const backup = async () => {
    const text = await app.actions.exportBackup();
    if (downloadFile(`RHX_sauvegarde_${today()}.json`, text, 'application/json')) setMsg('Sauvegarde téléchargée. Gardez-la sur une clé USB ou un autre appareil.');
    else setMsg((await copyText(text)) ? 'Téléchargement impossible ici : la sauvegarde a été copiée.' : 'Téléchargement impossible dans ce navigateur.');
  };
  const restore = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      // Accepte la sauvegarde .json ou l'archive .zip exportée (sauvegarde/sauvegarde-complete.json).
      let text;
      if (/\.zip$/i.test(f.name)) {
        const files = await unzip(await f.arrayBuffer());
        const key = Object.keys(files).find((k) => /sauvegarde-complete\.json$/.test(k));
        if (!key) throw new Error('zip sans sauvegarde');
        text = new TextDecoder().decode(await files[key]());
      } else text = await f.text();
      const r = await app.actions.importBackup(text);
      await auth.audit('restore', `Restauration d’une sauvegarde par ${auth.user.nom}`);
      setMsg(`${r.days} journée(s) et ${r.tx} transaction(s) restaurées.${r.note}`);
    } catch {
      setMsg('Ce fichier n’est pas une sauvegarde valide.');
    }
  };
  const mb = (n) => `${(n / 1048576).toFixed(1)} Mo`;
  const [files, setFiles] = useState(null);
  // Chaque pièce jointe est identifiée par son empreinte : on la recalcule pour détecter une altération.
  const checkFiles = async () => {
    const list = await allFiles();
    let bad = 0, size = 0;
    for (const f of list) { size += f.size || 0; if ((await sha256Hex(f.data)) !== f.id) bad++; }
    setFiles({ n: list.length, bad, size });
  };

  return (
    <div className="g3">
      <div className="card">
        <div className="h3 sm">Intégrité du journal</div>
        <p className="sub" style={{ margin: '6px 0 12px' }}>Pointages, messages et actions sont chaînés par empreinte SHA-256 : toute modification après coup est détectée.</p>
        {check && (check.ok
          ? <div className="okline"><Icon name="check" />Journal intact — {check.count} entrée(s) vérifiée(s)</div>
          : <div className="okline bad"><Icon name="lock" />Chaîne rompue à l’entrée n° {check.brokenAt} : des données ont été modifiées hors de l’application.</div>)}
        {seals && (() => {
          const bad = seals.filter((s) => s.status === 'modifiee'), old = seals.filter((s) => s.status === 'non-scellee');
          return (
            <>
              {bad.length
                ? <div className="okline bad" style={{ marginTop: 8 }}><Icon name="lock" />{bad.length} journée(s) clôturée(s) modifiée(s) après scellement : {bad.map((s) => s.date).join(', ')}</div>
                : <div className="okline" style={{ marginTop: 8 }}><Icon name="check" />{seals.length - old.length} journée(s) clôturée(s) intacte(s)</div>}
              {old.length > 0 && <p className="sub">{old.length} journée(s) clôturée(s) avant le scellement (version 1.0) : non vérifiables.</p>}
            </>
          );
        })()}
        <div className="acts" style={{ marginTop: 8 }}><button className="btn b sm" onClick={checkFiles}><Icon name="file" />Vérifier les pièces jointes</button></div>
        {files && (files.bad
          ? <div className="okline bad"><Icon name="lock" />{files.bad} pièce(s) jointe(s) altérée(s) sur {files.n}</div>
          : <div className="okline"><Icon name="check" />{files.n} pièce(s) jointe(s) intacte(s) · {humanSize(files.size)}</div>)}
        <div className="mini"><span>Stockage</span><b>{app.mode === 'server' ? 'Base partagée (serveur local) + copie IndexedDB' : app.mode === 'idb' ? 'IndexedDB + journal anti-coupure' : 'Mode secours (localStorage)'}</b></div>
        <div className="mini"><span>Stockage protégé contre l’effacement</span><b className={est?.persisted ? 'em' : 'am'}>{est?.persisted ? 'Oui' : 'Non accordé par le navigateur'}</b></div>
        {est?.quota > 0 && <div className="mini"><span>Espace utilisé</span><b>{mb(est.usage)} / {mb(est.quota)}</b></div>}
        {app.recovered > 0 && <div className="mini"><span>Dernier démarrage</span><b className="am">{app.recovered} écriture(s) récupérée(s) après coupure</b></div>}
      </div>
      <div className="card">
        <div className="h3 sm">Sauvegarde</div>
        <p className="sub" style={{ margin: '6px 0 12px' }}>Les données restent sur cet appareil. Faites une copie régulière (clé USB) en cas de panne ou de vol.</p>
        <div className="acts"><ExportZipCard compact /><button className="btn b" onClick={backup}><Icon name="down" />Sauvegarde seule (.json)</button></div>
        <p className="sub" style={{ marginTop: 8 }}>L’archive ZIP contient les registres, shifts, états de caisse, grilles et barème en CSV, plus la sauvegarde complète restaurable.</p>
        <label className="fld" style={{ marginTop: 12 }}><span>Restaurer (.zip exporté ou .json) — ajoute seulement ce qui manque, n’écrase jamais une journée existante</span><input type="file" accept=".json,.zip,application/json,application/zip" onChange={restore} /></label>
        <div className="msg">{msg}</div>
      </div>
      <div className="card">
        <div className="h3 sm" style={{ marginBottom: 12 }}>Réglages</div>
        <label className="fld"><span>Nom de l’entreprise</span><TextInput value={app.settings.nom} onChange={(v) => app.actions.saveSettings({ nom: v })} /></label>
        <label className="fld"><span>Écart toléré (±)</span><MoneyInput value={app.settings.tol} onChange={(v) => app.actions.saveSettings({ tol: v })} /></label>
      </div>
    </div>
  );
}

/** Points de vente : création, nom, épargne de départ, activation. Réglage de structure,
 *  sans effet sur les saisies déjà faites (un PDV n'est jamais supprimé, seulement désactivé). */
function PdvCard() {
  const app = useApp();
  const auth = useAuth();
  const ui = useUI();
  const [nom, setNom] = useState('');
  const list = app.pdvs;
  const save = (next, text) => app.actions.savePdvs(next).then(() => text && auth.audit('pdv', text));
  const set = (id, patch) => save(list.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  const add = async () => {
    if (nom.trim().length < 2) return ui.notify('Indiquez le nom du point de vente.', true);
    const n = list.reduce((a, p) => Math.max(a, +String(p.id).replace(/\D/g, '') || 0), 0) + 1;
    const id = `PDV-${String(n).padStart(2, '0')}`;
    await save([...list, { id, nom: nom.trim(), depart: 0, actif: true }], `Point de vente ${id} « ${nom.trim()} » créé par ${auth.user.nom}`);
    setNom(''); ui.notify(`${id} créé`);
  };
  return (
    <div className="card stack">
      <div><div className="h3">Points de vente</div><p className="sub">Chaque PDV a sa caisse, son billetage, ses soldes virtuels et son registre. Un PDV n’est jamais supprimé : désactivez-le pour le masquer.</p></div>
      <div className="scroll">
        <table>
          <thead><tr><th>Identifiant</th><th>Nom</th><th className="n">Épargne de départ</th><th>Actif</th><th className="n">Journées</th></tr></thead>
          <tbody>
            {list.map((p) => (
              <tr key={p.id}>
                <td className="wh strong">{p.id}</td>
                <td><TextInput value={p.nom} onChange={(v) => set(p.id, { nom: v })} aria-label={`Nom du ${p.id}`} /></td>
                <td className="n"><MoneyInput value={p.depart || 0} onChange={(v) => set(p.id, { depart: v })} label={`Épargne de départ ${p.id}`} /></td>
                <td><label className="chk"><input type="checkbox" checked={p.actif !== false} onChange={(e) => save(list.map((x) => (x.id === p.id ? { ...x, actif: e.target.checked } : x)), `${p.id} ${e.target.checked ? 'réactivé' : 'désactivé'} par ${auth.user.nom}`)} />{p.actif !== false ? 'Oui' : 'Non'}</label></td>
                <td className="n">{Object.keys(app.daysBy[p.id] || {}).length}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="acts">
        <div style={{ flex: 1, minWidth: 200 }}><TextInput value={nom} onChange={setNom} placeholder="Nom du nouveau point de vente (ex. Analakely)" aria-label="Nom du nouveau point de vente" /></div>
        <button className="btn g" onClick={add}><Icon name="plus" />Ajouter un point de vente</button>
      </div>
    </div>
  );
}

export default function AdminPage() {
  const app = useApp();
  const ui = useUI();
  const order = { attente: 0, valide: 1, desactive: 2 };
  const staff = Object.values(app.users).filter((u) => u.role === 'collab').sort((a, b) => order[a.statut] - order[b.statut] || a.nom.localeCompare(b.nom));
  const active = staff.filter((u) => u.statut === 'valide');
  const pending = staff.filter((u) => u.statut === 'attente').length;
  const date = ui.date;
  const month = date.slice(0, 7);
  const [y, m] = month.split('-').map(Number);
  const monthDays = Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`).filter((d) => active.some((u) => app.punches[u.id]?.[d]));
  const present = active.filter((u) => app.punches[u.id]?.[date]?.start).length;

  return (
    <>
      <PendingApprovals />
      <div className="card stack">
        <div className="between">
          <div><div className="h3">Pointage en temps réel — {cap1(longDate(date))}</div><p className="sub">Heures START et FINISH de chaque collaborateur. Changez la date de session pour un autre jour.</p></div>
          <Badge tone="ok">{present} / {active.length} présent(s)</Badge>
        </div>
        <div className="scroll">
          <table>
            <thead><tr><th>Agent</th><th>Statut</th><th>Point de vente</th><th>START</th><th>FINISH</th><th className="n">Durée</th></tr></thead>
            <tbody>
              {active.length ? active.map((u) => {
                const p = app.punches[u.id]?.[date] || {};
                return (
                  <tr key={u.id}>
                    <td className="wh strong">{u.nom}</td>
                    <td>{p.finish ? <Badge>Terminé</Badge> : p.start ? <Badge tone="ok">En service</Badge> : <Badge tone="wait">{date === today() ? 'Pas encore arrivé' : 'Absent'}</Badge>}</td>
                    <td>{p.start ? (p.pdv || 'PDV-01') : '—'}</td><td className="num">{hm(p.start)}</td><td className="num">{hm(p.finish)}</td><td className="n">{duration(p.start, p.finish)}</td>
                  </tr>
                );
              }) : <EmptyRow cols={6}>Aucun collaborateur validé.</EmptyRow>}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card stack">
        <div className="between">
          <div><div className="h3">Comptes collaborateurs</div><p className="sub">{staff.length} inscrit(s){pending ? ` · ${pending} en attente de validation` : ''}</p></div>
        </div>
        {staff.length ? staff.map((u) => <StaffCard key={u.id} u={u} />) : <p className="sub">Aucune inscription. Les collaborateurs créent leur compte depuis l’écran de connexion de cet appareil.</p>}
      </div>

      <div className="card">
        <div className="h3 sm" style={{ marginBottom: 10 }}>Pointage du mois — {cap1(monthName(month))}</div>
        <div className="scroll">
          <table>
            <thead><tr><th>Date</th>{active.map((u) => <th key={u.id}>{u.nom}</th>)}</tr></thead>
            <tbody>
              {monthDays.length ? monthDays.map((d) => (
                <tr key={d}>
                  <td className="nowrap">{shortDate(d)}</td>
                  {active.map((u) => { const p = app.punches[u.id]?.[d]; return <td key={u.id} className="num">{p ? `${hm(p.start)} → ${hm(p.finish)}` : <span className="dim">—</span>}</td>; })}
                </tr>
              )) : <EmptyRow cols={active.length + 1}>Aucun pointage ce mois-ci.</EmptyRow>}
            </tbody>
          </table>
        </div>
      </div>

      <ActivityJournal />
      <PdvCard />
      <DataCard />
    </>
  );
}
