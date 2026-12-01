// Billetage espèces : comptage visuel des coupures d'Ariary, avec l'image de chaque billet.
// Saisie au clavier ou par boutons − / + ; sous-total par coupure et total en caisse calculés
// automatiquement (chaque changement est enregistré aussitôt : anti-coupure).
import { DENOMINATIONS, DENOM_COLORS } from '../../constants.js';
import { MoneyInput } from '../ui/Primitives.jsx';
import { fmt, formatNumber } from '../../utils/format.js';
import { billImage } from '../../media.js';

export default function BilletageGrid({ counts, onChange, disabled }) {
  const total = DENOMINATIONS.reduce((a, v) => a + v * (counts[v] || 0), 0);
  const pieces = DENOMINATIONS.reduce((a, v) => a + (counts[v] || 0), 0);
  return (
    <div className="stack">
      <div className="bills">
        {DENOMINATIONS.map((v, i) => {
          const n = counts[v] || 0;
          return (
            <div key={v} className={`bill-card${n ? ' has' : ''}`} style={{ '--c': DENOM_COLORS[i] }}>
              <img className="bill-img" src={billImage(v)} alt={`Billet de ${formatNumber(v)} Ariary`} loading="lazy" draggable="false" />
              <div className="bill-body">
                <div className="bill-head"><b>{formatNumber(v)} Ar</b><span className="num">{fmt(v * n)}</span></div>
                <div className="stepper">
                  <button type="button" className="step" disabled={disabled || n <= 0} aria-label={`Un billet de ${v} Ar en moins`} onClick={() => onChange(v, Math.max(0, n - 1))}>−</button>
                  <MoneyInput integer className="cnt" value={counts[v]} disabled={disabled} label={`Nombre de billets de ${v} Ar`} onChange={(x) => onChange(v, x)} />
                  <button type="button" className="step" disabled={disabled} aria-label={`Un billet de ${v} Ar en plus`} onClick={() => onChange(v, n + 1)}>+</button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <div className="bill-total" aria-live="polite">
        <span>{formatNumber(pieces)} billet(s)</span>
        <b className="num">{fmt(total)}</b>
      </div>
    </div>
  );
}
