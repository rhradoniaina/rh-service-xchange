// Accès verrouillé : installation du compte Admin, connexion, inscription,
// changement de mot de passe obligatoire.
import { useState } from 'react';
import Icon from '../components/ui/Icon.jsx';
import { Field, FormBlock } from '../components/ui/Primitives.jsx';
import ProfileForm, { PasswordFields } from '../components/formulaires/ProfileForm.jsx';
import PhotoField from '../components/formulaires/PhotoField.jsx';
import { pageHref } from '../pages.config.js';
import { useAuth } from '../store/AuthStore.jsx';
import { mask, validateProfile, validatePassword, isValidPhone } from '../utils/validation.js';
import { APP_LOGO } from '../media.js';
import LegalLink from '../components/ui/LegalModal.jsx';
import ThemeSwitch from '../components/ui/ThemeSwitch.jsx';
import LangSwitch from '../components/ui/LangSwitch.jsx';

const Shell = ({ children, wide }) => (
  <div className="gate">
    <div className={`gcard card${wide ? ' wide' : ''}`}>
      <div className="ghead">
        <img className="logo-img gate-logo" src={APP_LOGO} alt="RH SERVICE X-CHANGE" />
        <div style={{ flex: 1 }}><div className="h3">RH SERVICE <span className="gold">X-CHANGE</span> — Caisse & Mobile Money</div><p className="sub">Espèces et Mobile Money — Ariary (MGA)</p></div>
        <ThemeSwitch /><LangSwitch />
      </div>
      {children}
      <div className="gfoot"><LegalLink /><span className="sub">100 % local · journal d’audit inaltérable</span></div>
    </div>
  </div>
);

function focusFirstError(errors) {
  const k = Object.keys(errors)[0];
  if (!k) return;
  requestAnimationFrame(() => document.querySelector(`[data-field="${k}"], [name="${k}"], input[name$="-situ"]`)?.focus());
}

export function SetupAdmin() {
  const auth = useAuth();
  const [nom, setNom] = useState('');
  const [tel, setTel] = useState('');
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e?.preventDefault?.();
    const er = { ...validatePassword(p1, p2) };
    if (nom.trim().length < 2) er.nom = 'Champ obligatoire.';
    if (!isValidPhone(tel)) er.tel = 'Numéro à 10 chiffres, ex. 034 12 345 67.';
    setErrors(er);
    if (Object.keys(er).length) return focusFirstError(er);
    setBusy(true);
    try {
      await auth.setupAdmin({ nom: nom.trim(), tel1: tel, password: p1 });
      window.location.replace(pageHref('supervision')); // installation terminée : vers la Supervision
    } catch (err) {
      setErrors({ pw2: `Enregistrement impossible : ${err?.message || err}` });
      setBusy(false);
    }
  };
  return (
    <Shell>
      <div className="h3">Installation — compte Administrateur</div>
      <p className="sub" style={{ margin: '6px 0 18px' }}>Page réservée au gérant, utilisable une seule fois par appareil : créez le compte Administrateur. Il valide ensuite les inscriptions des collaborateurs. Après la création, cette page est désactivée.</p>
      <FormBlock className="form" onSubmit={submit}>
        <Field label="Nom complet du gérant" error={errors.nom} full><input className="inp txt" name="nom" value={nom} onChange={(e) => setNom(e.target.value)} /></Field>
        <Field label="Téléphone (identifiant de connexion)" error={errors.tel} full><input className="inp txt" name="tel" inputMode="numeric" placeholder="034 12 345 67" value={tel} onChange={(e) => setTel(mask('tel', e.target.value))} /></Field>
        <PasswordFields p1={p1} p2={p2} setP1={setP1} setP2={setP2} errors={errors} />
        <div className="full"><button type="button" className="save" disabled={busy} onClick={submit}><Icon name="shield" />Créer le compte Administrateur</button></div>
      </FormBlock>
    </Shell>
  );
}

/** Page secrète, après installation : authentification Administrateur obligatoire. */
export function SetupLogin() {
  const auth = useAuth();
  const [tel, setTel] = useState('');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (busy) return;
    setBusy(true);
    const r = await auth.login(tel, pw, { adminOnly: true });
    setBusy(false);
    if (r.error) setErr(r.error);
  };
  return (
    <Shell>
      <div className="h3">Console système — accès Administrateur</div>
      <p className="sub" style={{ margin: '6px 0 18px' }}>Page réservée au gérant. Identifiez-vous avec votre compte Administrateur.</p>
      <FormBlock className="form" onSubmit={submit}>
        <Field label="Téléphone (identifiant)" htmlFor="adm-tel"><input id="adm-tel" name="adm-tel" className="inp txt" inputMode="tel" autoComplete="username" value={tel} onChange={(e) => setTel(e.target.value)} /></Field>
        <Field label="Mot de passe" htmlFor="adm-pw"><input id="adm-pw" name="adm-pw" type="password" className="inp txt" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
        {err && <p className="err full">{err}</p>}
        <div className="full acts"><button type="button" className="save" disabled={busy} onClick={submit}><Icon name="lock" />Accéder à la console</button></div>
      </FormBlock>
    </Shell>
  );
}

/** Page d'installation ouverte alors qu'un Administrateur existe déjà : rien n'est possible. */
export function SetupDone() {
  return (
    <Shell>
      <div className="h3">Installation déjà effectuée</div>
      <p className="sub" style={{ margin: '8px 0 18px' }}>Un compte Administrateur existe déjà sur cet appareil. Cette page ne permet plus aucune action.</p>
      <a className="save" href={pageHref('login')}><Icon name="lock" />Aller à la connexion</a>
    </Shell>
  );
}

export function LoginRegister() {
  const auth = useAuth();
  const [mode, setMode] = useState('login');
  const [tel, setTel] = useState('');
  const [pw, setPw] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [profile, setProfile] = useState({});
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [errors, setErrors] = useState({});
  const [done, setDone] = useState(null); // { matricule } après inscription
  const [photo, setPhoto] = useState('');

  const login = async (e) => {
    e?.preventDefault?.();
    setBusy(true); setMsg('');
    try {
      const r = await auth.login(tel, pw);
      if (r.error) setMsg(r.error);
    } catch (err) {
      setMsg(`Connexion impossible : ${err?.message || err}`);
    } finally {
      setBusy(false);
    }
  };
  const register = async (e) => {
    e?.preventDefault?.();
    const er = { ...validateProfile(profile), ...validatePassword(p1, p2) };
    if (!photo) er.photo = 'La photo de profil est obligatoire : choisissez un fichier ou prenez une photo.';
    setErrors(er);
    if (Object.keys(er).length) return focusFirstError(er);
    setBusy(true);
    try {
      const r = await auth.register(Object.fromEntries(Object.entries(profile).map(([k, v]) => [k, String(v).trim()])), p1, photo);
      setDone(r);
    } catch (err) {
      setErrors({ tel1: err.message });
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <Shell>
        <div className="h3">Compte créé — en attente de validation</div>
        <div className="matricule-box"><span>Votre matricule</span><b data-testid="matricule">{done.matricule}</b><small>Unique et définitif — notez-le.</small></div>
        <p className="sub" style={{ marginTop: 8 }}>Merci {profile.nom}. Votre fiche a été transmise au gérant. Vous pourrez vous connecter avec votre numéro principal dès qu’il aura validé votre compte.</p>
        <button className="btn g" style={{ marginTop: 18 }} onClick={() => { setDone(null); setMode('login'); setTel(profile.tel1); }}>Retour à la connexion</button>
      </Shell>
    );
  }

  return (
    <Shell wide={mode === 'register'}>
      <div className="seg" role="tablist" style={{ marginBottom: 18 }}>
        <button type="button" className={mode === 'login' ? 'on' : ''} onClick={() => setMode('login')}>Connexion</button>
        <button type="button" className={mode === 'register' ? 'on' : ''} onClick={() => setMode('register')}>Créer mon compte</button>
      </div>
      {mode === 'login' ? (
        <FormBlock className="form one" onSubmit={login}>
          <Field label="Numéro de téléphone principal" full><input className="inp txt" name="login-tel" inputMode="numeric" placeholder="034 12 345 67" value={tel} onChange={(e) => setTel(mask('tel', e.target.value))} autoComplete="username" /></Field>
          <Field label="Mot de passe" error={msg} full><input className="inp txt" name="login-pw" type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" /></Field>
          <div className="full"><button type="button" className="save" disabled={busy} onClick={login}><Icon name="lock" />Se connecter</button></div>
          <p className="hint full">Une fois connecté, ce navigateur mémorise votre connexion pendant 15 jours. Sur un ordinateur partagé, pensez à « Déconnexion ».</p>
          <p className="sub full">Mot de passe oublié ? Demandez au gérant un mot de passe provisoire : vous le remplacerez par le vôtre à la connexion.</p>
          {!auth.hasAdmin && <p className="sub full warn-text">L’application n’est pas encore installée sur cet appareil : le gérant doit d’abord créer son compte. Vous pouvez déjà créer le vôtre.</p>}
        </FormBlock>
      ) : (
        <FormBlock className="form" onSubmit={register}>
          <p className="sub full" style={{ marginTop: -6 }}>Tous les champs sont obligatoires. Un matricule unique vous sera attribué automatiquement. Après la création, seuls vos numéros de téléphone resteront modifiables par vous ; le reste de la fiche est géré par le gérant.</p>
          <PhotoField value={photo} onChange={(v) => { setPhoto(v); setErrors((e) => ({ ...e, photo: undefined })); }} error={errors.photo} />
          <ProfileForm values={profile} onChange={setProfile} errors={errors} />
          <PasswordFields p1={p1} p2={p2} setP1={setP1} setP2={setP2} errors={errors} />
          <div className="full"><button type="button" className="save" disabled={busy} onClick={register}><Icon name="check" />Créer mon compte RHSERVICE X-CHANGE</button></div>
        </FormBlock>
      )}
    </Shell>
  );
}

export function ChangePassword() {
  const auth = useAuth();
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [errors, setErrors] = useState({});
  const submit = async (e) => {
    e?.preventDefault?.();
    const er = validatePassword(p1, p2);
    setErrors(er);
    if (!Object.keys(er).length) await auth.changePassword(p1);
  };
  return (
    <Shell>
      <div className="h3">Choisissez un nouveau mot de passe</div>
      <p className="sub" style={{ margin: '6px 0 18px' }}>Le gérant vous a donné un mot de passe provisoire. Remplacez-le par un mot de passe personnel.</p>
      <FormBlock className="form" onSubmit={submit}>
        <PasswordFields p1={p1} p2={p2} setP1={setP1} setP2={setP2} errors={errors} label="Nouveau mot de passe (6 caractères minimum)" />
        <div className="full"><button type="button" className="save" onClick={submit}><Icon name="lock" />Enregistrer</button> <button type="button" className="btn b" onClick={auth.logout}>Déconnexion</button></div>
      </FormBlock>
    </Shell>
  );
}
