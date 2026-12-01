// Liste détaillée des fonds : Vola any @ olona (+) ou Volan'olona aty amiko (−).
import Icon from '../ui/Icon.jsx';
import { MoneyInput, TextInput, EmptyRow } from '../ui/Primitives.jsx';

export default function FundsTable({ rows, onChange, disabled, placeholder, proofCell }) {
  const set = (i, k, v) => onChange(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  return (
    <div className="scroll">
      <table>
        <thead><tr><th>Nom / intervenant</th><th>Montant (MGA)</th><th>Remarques / motif</th>{proofCell && <th>Preuve</th>}<th className="n">Action</th></tr></thead>
        <tbody>
          {rows.length ? rows.map((r, i) => (
            <tr key={i}>
              <td style={{ minWidth: 130 }}><TextInput value={r.n} placeholder="Nom" disabled={disabled} onChange={(v) => set(i, 'n', v)} /></td>
              <td style={{ minWidth: 130 }}><MoneyInput value={r.m} disabled={disabled} onChange={(v) => set(i, 'm', v)} label="Montant" /></td>
              <td style={{ minWidth: 150 }}><TextInput value={r.r} placeholder={placeholder} disabled={disabled} onChange={(v) => set(i, 'r', v)} /></td>
              {proofCell && <td className="nowrap">{proofCell(r)}</td>}
              <td className="n">{!disabled && <button type="button" className="x" aria-label="Supprimer la ligne" onClick={() => onChange(rows.filter((_, j) => j !== i))}><Icon name="trash" /></button>}</td>
            </tr>
          )) : <EmptyRow cols={proofCell ? 5 : 4}>Aucune ligne pour le moment.</EmptyRow>}
        </tbody>
      </table>
    </div>
  );
}
