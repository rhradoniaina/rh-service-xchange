// Clôture du soir : double validation Agent + Administrateur (v1.8).
// L'agent clôture et scelle sa journée (entrée « seal »). L'Administrateur, après vérification,
// valide à son tour le compte du soir (entrée « adminclose ») : double trace dans le journal
// inaltérable, SANS réécrire les déclarations de l'agent.
export const ADMINCLOSE_KIND = 'adminclose';

/** Index { pdv: { date: entrée } } des validations de clôture par l'Administrateur. */
export function adminCloseIndex(ledger) {
  const out = {};
  for (const e of [...(ledger || [])].filter((x) => x.kind === ADMINCLOSE_KIND).sort((a, b) => a.seq - b.seq)) {
    const p = e.payload || {};
    if (!p.date) continue;
    (out[p.pdv || 'PDV-01'] ||= {})[p.date] = e;
  }
  return out;
}
