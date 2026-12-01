// Sélecteur de langue [ FR | MG ] (en-tête, écran de connexion, console).
import { useEffect, useState } from 'react';
import { getLang, onLang, setLang } from '../../i18n/index.js';

export default function LangSwitch() {
  const [l, setL] = useState(getLang());
  useEffect(() => onLang(setL), []);
  return (
    <div className="lang-switch" role="radiogroup" aria-label="Langue" data-no-i18n>
      <button type="button" role="radio" aria-checked={l === 'fr'} className={l === 'fr' ? 'on' : ''} title="Français" onClick={() => setLang('fr')}>FR</button>
      <button type="button" role="radio" aria-checked={l === 'mg'} className={l === 'mg' ? 'on' : ''} title="Malagasy" onClick={() => setLang('mg')}>MG</button>
    </div>
  );
}
