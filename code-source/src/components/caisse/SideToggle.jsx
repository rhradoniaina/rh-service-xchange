import { useUI } from '../../store/UIStore.jsx';

export const sideName = (s) => (s === 'o' ? 'matin (ouverture)' : 'soir (clôture)');

/** Bascule Matin / Soir, partagée par toutes les pages de caisse. */
export default function SideToggle() {
  const { side, setSide } = useUI();
  return (
    <div className="seg" role="group" aria-label="Moment de la saisie">
      <button type="button" className={side === 'o' ? 'on' : ''} aria-pressed={side === 'o'} onClick={() => setSide('o')}>Matin (ouverture)</button>
      <button type="button" className={side === 'c' ? 'on' : ''} aria-pressed={side === 'c'} onClick={() => setSide('c')}>Soir (clôture)</button>
    </div>
  );
}
