// Interrupteur Mode sombre / Mode clair (v1.8) : appliqué à tout l'écran, mémorisé sur cet
// ordinateur et dans la base partagée (data/db_rh_service.json).
import { useEffect, useState } from 'react';
import Icon from './Icon.jsx';
import { useApp } from '../../store/AppStore.jsx';
import { readTheme } from '../../services/theme.js';

export default function ThemeSwitch() {
  const app = useApp();
  const [mode, setMode] = useState(readTheme());
  const shared = app.meta?.theme?.value;
  useEffect(() => { if (shared) setMode(shared); }, [shared]);
  const dark = mode !== 'light';
  const toggle = () => { const next = dark ? 'light' : 'dark'; setMode(next); app.actions.setTheme(next); };
  return (
    <button type="button" className="theme-switch" role="switch" aria-checked={dark} aria-label="Mode sombre" title={dark ? 'Passer en mode clair' : 'Passer en mode sombre'} onClick={toggle} data-no-i18n>
      <Icon name={dark ? 'moon' : 'sun'} className="sm" />
      <span className="ts-track"><span className="ts-knob" /></span>
      <span className="ts-label">{dark ? 'Sombre' : 'Clair'}</span>
    </button>
  );
}
