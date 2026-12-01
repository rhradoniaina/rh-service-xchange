// Fiche collaborateur : tous les champs obligatoires, avec masques de saisie.
import { MARITAL_STATUS, PROFILE_FIELDS } from '../../constants.js';
import { mask } from '../../utils/validation.js';
import { Field } from '../ui/Primitives.jsx';
import Icon from '../ui/Icon.jsx';

const PLACEHOLDER = { date: 'JJ-MM-AAAA', tel: '034 12 345 67', cin: '101 234 567 890', text: '' };

export default function ProfileForm({ values, onChange, errors = {}, idPrefix = 'pf', locked = [] }) {
  const set = (k, v) => onChange({ ...values, [k]: v });
  return (
    <>
      {PROFILE_FIELDS.map(([k, label, kind, full]) =>
        kind === 'marital' ? (
          <div key={k} className={full ? 'full' : ''}>
            <span className="fl" id={`${idPrefix}-situ-l`}>{label}</span>
            <div className="radios" role="radiogroup" aria-labelledby={`${idPrefix}-situ-l`}>
              {MARITAL_STATUS.map((s) => (
                <label key={s}>
                  <input type="radio" name={`${idPrefix}-situ`} value={s} checked={values.situation === s} disabled={locked.includes(k)} onChange={() => set('situation', s)} />
                  {s}
                </label>
              ))}
            </div>
            <small className="err">{errors[k] || ''}</small>
          </div>
        ) : (
          <Field key={k} label={locked.includes(k) ? <>{label} <Icon name="lock" className="sm" /></> : label} error={errors[k]} full={full}>
            <input
              className="inp txt"
              name={k}
              data-field={k}
              value={values[k] || ''}
              placeholder={PLACEHOLDER[kind]}
              inputMode={kind === 'text' ? undefined : 'numeric'}
              autoComplete="off"
              disabled={locked.includes(k)}
              onChange={(e) => set(k, kind === 'text' ? e.target.value : mask(kind, e.target.value))}
            />
          </Field>
        ),
      )}
    </>
  );
}

export function PasswordFields({ p1, p2, setP1, setP2, errors = {}, label = 'Mot de passe personnel (6 caractères minimum)' }) {
  return (
    <>
      <Field label={label} error={errors.pw1}>
        <input className="inp txt" type="password" name="pw1" autoComplete="new-password" value={p1} onChange={(e) => setP1(e.target.value)} />
      </Field>
      <Field label="Confirmer le mot de passe" error={errors.pw2}>
        <input className="inp txt" type="password" name="pw2" autoComplete="new-password" value={p2} onChange={(e) => setP2(e.target.value)} />
      </Field>
    </>
  );
}
