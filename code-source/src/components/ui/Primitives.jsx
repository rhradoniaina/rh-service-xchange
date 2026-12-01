import { APP_LOGO } from '../../media.js';
import { APP_NAME } from '../../constants.js';
import { ecartLabel } from '../../services/calc.js';
// Petits composants réutilisables : champs montant, boutons à confirmation, badges…
import { useEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { formatNumber, parseAmount } from '../../utils/format.js';

/**
 * Champ montant : affiche « 1 250 000 », accepte « 22637+3775 ».
 * onChange est appelé à CHAQUE frappe (sauvegarde instantanée).
 */
export function MoneyInput({ value, onChange, disabled, integer = false, className = '', placeholder = '0', label, ...rest }) {
  const [focus, setFocus] = useState(false);
  const [text, setText] = useState('');
  const shown = focus ? text : value ? (integer ? String(value) : formatNumber(value)) : '';
  return (
    <input
      className={`inp n ${className}`}
      inputMode="numeric"
      autoComplete="off"
      aria-label={label}
      placeholder={placeholder}
      value={shown}
      disabled={disabled}
      // Au focus on garde exactement le texte affiché : la sélection n'est pas perdue,
      // et la première frappe remplace bien l'ancien montant.
      onFocus={(e) => { setText(e.target.value); setFocus(true); e.target.select(); }}
      onBlur={() => setFocus(false)}
      onChange={(e) => {
        setText(e.target.value);
        const n = parseAmount(e.target.value);
        onChange(integer ? Math.max(0, Math.floor(n)) : Math.max(0, n));
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        const all = [...document.querySelectorAll('.content input.inp:not(:disabled)')];
        all[all.indexOf(e.target) + 1]?.focus();
      }}
      {...rest}
    />
  );
}

export function TextInput({ value, onChange, className = '', ...rest }) {
  return <input className={`inp txt ${className}`} autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} {...rest} />;
}

/**
 * Bloc de formulaire SANS envoi natif : dans certains cadres isolés le navigateur bloque
 * l'envoi des <form>. La touche Entrée et les boutons appellent directement onSubmit.
 */
export function FormBlock({ onSubmit, className = '', children, as: Tag = 'div' }) {
  return (
    <Tag
      className={className}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'radio') { e.preventDefault(); onSubmit(); }
      }}
    >
      {children}
    </Tag>
  );
}

/** Bouton qui demande un second clic pour confirmer (pas de fenêtre système). */
export function ConfirmButton({ onConfirm, children, confirmLabel = 'Cliquez encore pour confirmer', className = 'btn r', disabled, title, ariaLabel }) {
  const [armed, setArmed] = useState(false);
  const t = useRef(null);
  useEffect(() => () => clearTimeout(t.current), []);
  return (
    <button
      type="button"
      className={`${className}${armed ? ' arm' : ''}`}
      disabled={disabled}
      title={title}
      aria-label={ariaLabel}
      onClick={() => {
        if (armed) { setArmed(false); clearTimeout(t.current); onConfirm(); return; }
        setArmed(true);
        t.current = setTimeout(() => setArmed(false), 4000);
      }}
    >
      {armed ? confirmLabel : children}
    </button>
  );
}

/**
 * Écart résiduel normalisé (v1.7), sans signe : « LE COMPTE EST BON » (vert),
 * « TSY AMPY 20 000 Ar » (rouge, manquant), « Miohatra 20 000 Ar » (vert, surplus).
 */
export function Ecart({ value, className = '' }) {
  const l = ecartLabel(value);
  return <b className={`ecart ecart-${l.tone} ${className}`}>{l.text}</b>;
}
/** Classe de couleur d'un écart résiduel : vert si 0 ou surplus, rouge si manquant. */
export const ecartTone = (v) => (Math.round(+v || 0) < 0 ? 'bad' : 'ok');

/** En-tête imprimé (rapports, reçus) : logo + nom. */
export const PrintBrand = ({ sub }) => (
  <div className="pr-brandbox"><img className="pr-logo" src={APP_LOGO} alt="" /><div><div className="pr-brand">{APP_NAME}</div>{sub && <div className="pr-sub">{sub}</div>}</div></div>
);

export const Badge = ({ tone = 'mute', children }) => <span className={`badge b-${tone}`}>{children}</span>;

export function Stat({ label, value, sub, tone = 'wh', icon, glow }) {
  return (
    <div className={`card stat${glow ? ' glow' : ''}`}>
      <div className="cap">{label}</div>
      <div className={`v num ${tone}`}>{value}</div>
      {sub && <div className="s">{sub}</div>}
      {icon && <Icon name={icon} className={`wm ${tone}`} />}
    </div>
  );
}

export const EmptyRow = ({ cols, children }) => (
  <tr><td colSpan={cols} className="empty-row">{children}</td></tr>
);

export function Toast({ toast }) {
  return (
    <div className={`toast${toast ? ' on' : ''}${toast?.error ? ' err' : ''}`} role="status" aria-live="polite">
      <Icon name="check" />
      <span>{toast?.msg}</span>
    </div>
  );
}

export function Field({ label, children, error, full }) {
  return (
    <label className={full ? 'full' : ''}>
      <span className="fl">{label}</span>
      {children}
      <small className="err">{error || ''}</small>
    </label>
  );
}
