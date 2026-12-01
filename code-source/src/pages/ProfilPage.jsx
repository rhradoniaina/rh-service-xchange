import LegalLink from '../components/ui/LegalModal.jsx';
// Espace « Mon profil » : fiche personnelle, mot de passe, pointages, activité.
import { useMemo, useState } from 'react';
import Icon from '../components/ui/Icon.jsx';
import { Badge, EmptyRow, Field, FormBlock } from '../components/ui/Primitives.jsx';
import ProfileForm, { PasswordFields } from '../components/formulaires/ProfileForm.jsx';
import PhotoField, { Avatar } from '../components/formulaires/PhotoField.jsx';
import { PROFILE_FIELDS, SELF_EDITABLE_FIELDS } from '../constants.js';
import { useApp } from '../store/AppStore.jsx';
import { useAuth } from '../store/AuthStore.jsx';
import { useUI } from '../store/UIStore.jsx';
import { cap1, dateTime, duration, hm, monthName, shortDate, today } from '../utils/format.js';
import { mask, validatePassword, validateProfile, isValidPhone } from '../utils/validation.js';

const STATUT = { valide: ['ok', 'Compte validé'], desactive: ['off', 'Compte désactivé'], attente: ['wait', 'En attente'] };

function Identity() {
  const auth = useAuth();
  const u = auth.user;
  const [tone, label] = auth.isAdmin ? ['ok', 'Administrateur'] : STATUT[u.statut] || STATUT.attente;
  return (
    <div className="card profile-head">
      <Avatar user={u} size="xl" />
      <div className="grow">
        <div className="h3 xl">{u.nom}</div>
        <div className="acts" style={{ marginTop: 6 }}>
          <Badge tone={tone}>{label}</Badge>
          {u.matricule && <span className="badge b-blue" data-testid="mon-matricule">{u.matricule}</span>}
          <span className="sub">Identifiant de connexion : <b className="wh">{u.tel1}</b></span>
        </div>
      </div>
      <dl className="facts">
        <div><dt>Compte créé le</dt><dd>{dateTime(u.createdAt)}</dd></div>
        <div><dt>Fiche mise à jour</dt><dd>{dateTime(u.profileUpdatedAt || u.createdAt)}</dd></div>
        <div><dt>Mot de passe changé</dt><dd>{u.pwdChangedAt ? dateTime(u.pwdChangedAt) : 'Jamais'}</dd></div>
      </dl>
    </div>
  );
}

function CollabSheet() {
  const auth = useAuth();
  const ui = useUI();
  const u = auth.user;
  const pick = () => Object.fromEntries(PROFILE_FIELDS.map(([k]) => [k, u[k] || '']));
  const [vals, setVals] = useState(pick);
  const [errors, setErrors] = useState({});
  const locked = PROFILE_FIELDS.map(([k]) => k).filter((k) => !SELF_EDITABLE_FIELDS.includes(k));
  const dirty = SELF_EDITABLE_FIELDS.some((k) => (vals[k] || '') !== (u[k] || ''));

  const save = async () => {
    const er = validateProfile(vals, SELF_EDITABLE_FIELDS);
    setErrors(er);
    if (Object.keys(er).length) return;
    const r = await auth.updateOwnProfile(vals);
    if (r.error) return setErrors(r.error);
    ui.notify(r.changed.length ? 'Fiche enregistrée. Le gérant en est informé.' : 'Aucune modification.');
  };

  return (
    <div className="card stack">
      <div className="between">
        <div><div className="h3">Ma fiche RHSERVICE X-CHANGE</div>
          <p className="sub">Vous pouvez modifier vos <b>numéros de téléphone</b> (principal, secours, urgence). Les champs cadenassés <Icon name="lock" className="sm" /> (identité, CIN, filiation, adresse, naissance, situation, photo) sont gérés par le gérant : écrivez-lui depuis la Messagerie pour une correction.</p></div>
      </div>
      <div className="form">
        <PhotoField value={u.photo} disabled label="Photo de profil" onChange={() => {}} />
        <ProfileForm values={vals} onChange={setVals} errors={errors} idPrefix="me" locked={locked} />
      </div>
      {vals.tel1 !== u.tel1 && isValidPhone(vals.tel1) && (
        <p className="lockbar warn"><Icon name="phone" />Votre numéro principal sert à vous connecter : après l’enregistrement, connectez-vous avec {vals.tel1}.</p>
      )}
      <div className="acts">
        <button className="save" disabled={!dirty} onClick={save}><Icon name="save" />Enregistrer mes numéros</button>
        {dirty && <button className="btn b" onClick={() => { setVals(pick()); setErrors({}); }}>Annuler</button>}
      </div>
    </div>
  );
}

function AdminSheet() {
  const auth = useAuth();
  const ui = useUI();
  const u = auth.user;
  const [nom, setNom] = useState(u.nom);
  const [tel, setTel] = useState(u.tel1);
  const [errors, setErrors] = useState({});
  const dirty = nom.trim() !== u.nom || tel !== u.tel1;
  const save = async () => {
    const er = {};
    if (nom.trim().length < 2) er.nom = 'Champ obligatoire.';
    if (!isValidPhone(tel)) er.tel1 = 'Numéro à 10 chiffres, ex. 034 12 345 67.';
    setErrors(er);
    if (Object.keys(er).length) return;
    const r = await auth.updateOwnProfile({ nom, tel1: tel });
    if (r.error) return setErrors(r.error);
    ui.notify('Profil administrateur enregistré');
  };
  return (
    <div className="card stack">
      <div><div className="h3">Mon compte administrateur</div><p className="sub">Nom affiché aux collaborateurs et numéro de connexion.</p></div>
      <div className="form">
        <Field label="Nom complet" error={errors.nom}><input className="inp txt" name="nom" value={nom} onChange={(e) => setNom(e.target.value)} /></Field>
        <Field label="Téléphone (identifiant de connexion)" error={errors.tel1}><input className="inp txt" name="tel1" inputMode="numeric" value={tel} onChange={(e) => setTel(mask('tel', e.target.value))} /></Field>
      </div>
      <div className="acts"><button className="save" disabled={!dirty} onClick={save}><Icon name="save" />Enregistrer</button></div>
    </div>
  );
}

function PasswordCard() {
  const auth = useAuth();
  const ui = useUI();
  const [cur, setCur] = useState('');
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e?.preventDefault?.();
    const er = validatePassword(p1, p2);
    if (!cur) er.cur = 'Saisissez votre mot de passe actuel.';
    else if (p1 && p1 === cur) er.pw1 = 'Choisissez un mot de passe différent de l’actuel.';
    setErrors(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    const r = await auth.changePasswordChecked(cur, p1);
    setBusy(false);
    if (r.error) return setErrors({ cur: r.error });
    setCur(''); setP1(''); setP2('');
    ui.notify('Mot de passe modifié');
  };
  return (
    <FormBlock className="card stack" onSubmit={submit}>
      <div><div className="h3">Mot de passe</div><p className="sub">Haché sur l’appareil (PBKDF2) : personne, pas même le gérant, ne peut le lire.</p></div>
      <div className="form">
        <Field label="Mot de passe actuel" error={errors.cur} full><input className="inp txt" type="password" name="cur" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} /></Field>
        <PasswordFields p1={p1} p2={p2} setP1={setP1} setP2={setP2} errors={errors} label="Nouveau mot de passe (6 caractères minimum)" />
      </div>
      <div className="acts"><button type="button" className="save" disabled={busy} onClick={submit}><Icon name="lock" />Changer le mot de passe</button></div>
    </FormBlock>
  );
}

function MyPunches() {
  const app = useApp();
  const auth = useAuth();
  const mine = app.punches[auth.user.id] || {};
  const month = today().slice(0, 7);
  const rows = Object.entries(mine).sort((a, b) => b[0].localeCompare(a[0])).slice(0, 31);
  const minutes = Object.entries(mine).filter(([d, p]) => d.startsWith(month) && p.start && p.finish)
    .reduce((a, [, p]) => a + Math.max(0, (Date.parse(p.finish) - Date.parse(p.start)) / 60000), 0);
  const daysWorked = Object.keys(mine).filter((d) => d.startsWith(month)).length;
  return (
    <div className="card stack">
      <div className="between">
        <div><div className="h3">Mes pointages</div><p className="sub">Heures enregistrées par START / FINISH, telles que le gérant les voit.</p></div>
        <div className="acts"><Badge tone="ok">{cap1(monthName(month))} : {daysWorked} jour(s)</Badge><Badge tone="blue">{Math.floor(minutes / 60)} h {String(Math.round(minutes % 60)).padStart(2, '0')} travaillées</Badge></div>
      </div>
      <div className="scroll">
        <table>
          <thead><tr><th>Date</th><th>START</th><th>FINISH</th><th className="n">Durée</th></tr></thead>
          <tbody>
            {rows.length ? rows.map(([d, p]) => (
              <tr key={d}><td>{shortDate(d)}</td><td className="num">{hm(p.start)}</td><td className="num">{p.finish ? hm(p.finish) : d === today() ? <Badge tone="ok">En service</Badge> : <Badge tone="off">Non pointé</Badge>}</td><td className="n">{duration(p.start, p.finish)}</td></tr>
            )) : <EmptyRow cols={4}>Aucun pointage pour le moment.</EmptyRow>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function MyActivity() {
  const app = useApp();
  const auth = useAuth();
  const list = useMemo(() => app.audit.filter((e) => e.kind === 'audit' && (e.payload?.by === auth.user.id || e.payload?.target === auth.user.id)).slice(-12).reverse(), [app.audit, auth.user.id]);
  return (
    <div className="card">
      <div className="h3 sm" style={{ marginBottom: 10 }}>Historique de mon compte</div>
      <div className="notifs">
        {list.length ? list.map((e) => <div key={e.seq} className="notif"><span>{e.payload.text}</span><small>{dateTime(e.at)}</small></div>) : <p className="sub">Aucune action enregistrée.</p>}
      </div>
    </div>
  );
}

export default function ProfilPage() {
  const auth = useAuth();
  return (
    <>
      <Identity />
      {auth.isAdmin ? (
        <div className="g2 top"><AdminSheet /><PasswordCard /></div>
      ) : (
        <>
          <CollabSheet />
          <div className="g2 top"><PasswordCard /><MyActivity /></div>
          <MyPunches />
        </>
      )}
      <div className="card between legal-card">
        <div><div className="h3 sm">Mentions légales & CGU</div><p className="sub">Cadre d’exploitation, responsabilités de l’agent, journal d’audit inaltérable, confidentialité et fonctionnement 100 % local.</p></div>
        <LegalLink className="btn b">Lire les mentions légales & CGU</LegalLink>
      </div>
      {auth.isAdmin && <MyActivity />}
    </>
  );
}
