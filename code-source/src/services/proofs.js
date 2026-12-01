// Preuves & signaux inter-agents sous supervision de l'Administrateur.
//
// Circuit : l'agent A ÉMET une preuve (remise de fonds, règlement, paiement) vers
// l'agent B → B CONFIRME la réception ou la CONTESTE (connecté avec son propre
// mot de passe) → l'Admin VALIDE ou REJETTE. Vers un tiers hors application, la
// preuve passe directement en supervision. Chaque étape est une entrée du journal
// inaltérable (horodatée, chaînée SHA-256) : rien ne peut être modifié ni effacé.
// L'état d'une preuve est RECALCULÉ à partir du journal ; une action non autorisée
// (mauvais acteur, mauvais statut) est ignorée.

export const PROOF_KINDS = {
  remise: 'Remise de fonds',
  reglement: 'Règlement de créance',
  paiement: 'Paiement',
  signal: 'Signal automatique',
  entraide: 'Entraide inter-PDV',
};

/** Nature d'un mouvement d'entraide entre points de vente. */
export const ENTRAIDE_NATURES = ['Espèces', 'MVola', 'Airtel Money', 'Orange Money', 'Speed', '2toi', 'E-Recharge'];

export const PROOF_MODES = ['Espèces', 'MVola', 'Airtel Money', 'Orange Money', 'Speed', '2toi', 'E-Recharge', 'Autre'];

export const PROOF_STATUS = {
  emis: ['wait', 'En attente du destinataire'],
  a_superviser: ['blue', 'En attente de supervision'],
  confirme: ['blue', 'Réception confirmée — à superviser'],
  conteste: ['off', 'Contestée — à superviser'],
  valide: ['ok', 'Validée par l’admin'],
  rejete: ['off', 'Rejetée par l’admin'],
};

export const FUND_KIND_LABEL = { ded: 'Volan’olona aty amiko (fonds à déduire)', add: 'Volako any amin’olona (vola any @ olona)' };

const FINAL = ['valide', 'rejete'];

/** Référence lisible et unique, dérivée de l'empreinte de l'émission. */
export const proofRef = (date, hash) => `PRV-${String(date).replace(/-/g, '')}-${String(hash).slice(0, 6).toUpperCase()}`;

/**
 * Rejoue les entrées « proof » du journal.
 * @param {Array} entries entrées du journal (kind 'proof'), dans l'ordre
 * @param {Object} users comptes { id: user } — pour vérifier qui est admin
 * @param {Function} [agentOf] (userId, pdv) → bool : l'agent est-il affecté à ce point de vente ?
 * @returns {Object} { id: preuve }
 */
export function reduceProofs(entries, users, agentOf = () => true) {
  const proofs = {};
  const isAdmin = (id) => users[id]?.role === 'admin';
  // Entraide : n'importe quel collaborateur du PDV récepteur (autre que l'émetteur) peut répondre.
  const canAnswer = (pr, uid) => (pr.to ? uid === pr.to : !!pr.toPdv && uid !== pr.from && !isAdmin(uid) && agentOf(uid, pr.toPdv));
  for (const e of entries) {
    const p = e.payload || {};
    const step = { action: p.action, by: p.by, at: e.at, comment: p.comment || '', seq: e.seq };
    if (p.action === 'emit') {
      if (proofs[p.id] || !p.by || !(+p.montant > 0)) continue;
      const entraide = p.kind === 'entraide';
      // Un mouvement d'entraide relie deux PDV distincts, et l'Admin n'en émet pas (non-ingérence).
      if (entraide && (!p.fromPdv || !p.toPdv || p.fromPdv === p.toPdv || isAdmin(p.by))) continue;
      proofs[p.id] = {
        id: p.id,
        ref: proofRef(p.date, e.hash),
        hash: e.hash,
        kind: PROOF_KINDS[p.kind] ? p.kind : 'remise',
        from: p.by,
        to: p.to || null,
        toName: p.toName || '',
        montant: Math.round(+p.montant),
        mode: p.mode || 'Espèces',
        motif: p.motif || '',
        date: p.date,
        link: p.link || null,
        auto: !!p.auto,
        pdv: p.pdv || p.fromPdv || 'PDV-01',
        fromPdv: entraide ? p.fromPdv : null,
        toPdv: entraide ? p.toPdv : null,
        status: p.to || entraide ? 'emis' : 'a_superviser',
        createdAt: e.at,
        history: [step],
      };
      continue;
    }
    const pr = proofs[p.id];
    if (!pr || FINAL.includes(pr.status)) continue;
    let next = null;
    if ((p.action === 'confirm' || p.action === 'dispute') && pr.status === 'emis' && canAnswer(pr, p.by)) {
      next = p.action === 'confirm' ? 'confirme' : 'conteste';
      if (!pr.to) pr.answeredBy = p.by;
    }
    if (p.action === 'validate' && isAdmin(p.by) && ['confirme', 'conteste', 'a_superviser'].includes(pr.status)) next = 'valide';
    if (p.action === 'reject' && isAdmin(p.by)) next = 'rejete';
    if (!next) continue; // action non autorisée : ignorée
    pr.status = next;
    pr.history.push(step);
  }
  return proofs;
}

/** Cet utilisateur peut-il confirmer / contester cette preuve ? */
export const canAnswerProof = (p, user, agentOf = () => true) => !!user && p.status === 'emis' && user.role !== 'admin' &&
  (p.to ? p.to === user.id : !!p.toPdv && p.from !== user.id && agentOf(user.id, p.toPdv));

/** Preuves qui attendent une action de cet utilisateur. */
export function pendingFor(proofs, user, agentOf = () => true) {
  if (!user) return [];
  return Object.values(proofs).filter((p) =>
    canAnswerProof(p, user, agentOf) || (user.role === 'admin' && ['confirme', 'conteste', 'a_superviser'].includes(p.status)));
}

/** Un mouvement d'entraide compte-t-il dans la caisse ? Émetteur : sauf rejet. Récepteur : sauf contestation ou rejet. */
export const entraideCounts = (p, side) => (side === 'out' ? p.status !== 'rejete' : !['conteste', 'rejete'].includes(p.status));

/**
 * Entraide d'un point de vente, par date : { date: { out, in, ids } }.
 * out = fonds envoyés à d'autres PDV (+ au compte total), in = fonds reçus (−).
 */
export function entraideByDate(proofs, pdv) {
  const out = {};
  for (const p of Object.values(proofs)) {
    if (p.kind !== 'entraide') continue;
    const side = p.fromPdv === pdv ? 'out' : p.toPdv === pdv ? 'in' : null;
    if (!side || !entraideCounts(p, side)) continue;
    const d = (out[p.date] ||= { out: 0, in: 0, ids: [] });
    d[side] += p.montant;
    d.ids.push(p.id);
  }
  return out;
}

/** Soldes nets entre points de vente : positif = le PDV « a » a avancé des fonds au PDV « b ». */
export function entraideBalances(proofs) {
  const net = {};
  for (const p of Object.values(proofs)) {
    if (p.kind !== 'entraide' || !['confirme', 'valide'].includes(p.status)) continue;
    const [a, b] = [p.fromPdv, p.toPdv].sort();
    const k = `${a}→${b}`;
    net[k] = (net[k] || 0) + (p.fromPdv === a ? p.montant : -p.montant);
  }
  return Object.entries(net).filter(([, v]) => v).map(([k, v]) => { const [a, b] = k.split('→'); return v > 0 ? { creditor: a, debtor: b, amount: v } : { creditor: b, debtor: a, amount: -v }; });
}

/** Preuve rattachée à une ligne de fonds, s'il en existe une. */
export const proofForLine = (proofs, date, kind, lineId, pdv = 'PDV-01') =>
  Object.values(proofs).filter((p) => p.link && (p.link.pdv || p.pdv || 'PDV-01') === pdv && p.link.date === date && p.link.kind === kind && p.link.lineId === lineId).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] || null;

/** Lignes de fonds du soir sans preuve : elles recevront un signal automatique. */
export function linesWithoutProof(day, proofs) {
  const out = [];
  for (const kind of ['ded', 'add']) {
    for (const line of day.c[kind] || []) {
      if (+line.m > 0 && !proofForLine(proofs, day.date, kind, line.id, day.pointDeVenteId || 'PDV-01')) out.push({ kind, line });
    }
  }
  return out;
}

export const ACTION_LABEL = { emit: 'Émise', confirm: 'Réception confirmée', dispute: 'Contestée', validate: 'Validée', reject: 'Rejetée' };
