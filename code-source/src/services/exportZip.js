// Export de la base sous forme d'archive .zip lisible (CSV pour Excel, séparateur « ; »)
// + sauvegarde complète restaurable (JSON).
//  - Administrateur : TOUT (registres, shifts, états de caisse, billetage, grilles, barème,
//    entraide, preuves, agents, journal) + sauvegarde-complete.json.
//  - Agent : SES données seulement (ses transactions, ses shifts, les états de caisse des
//    journées où il a pointé). Ni grilles, ni barème, ni données des autres agents.
import { ACTIVITY_HEADER, activityRows } from './activity.js';
import { TX_CONTEXTS, TX_OPERATOR_LABELS, TX_TYPE_LABELS } from '../constants.js';
import { cibleOptions, distanceAllowed } from './registre.js';
import { serviceKey } from './tarifs.js';
import { toDisplay } from '../utils/format.js';
import { DENOMINATIONS, VIRTUAL_ACCOUNTS } from '../constants.js';
import { toCSV } from './files.js';
import { LOGO_SVG } from '../brand.js';
import { PROOF_KINDS, PROOF_STATUS } from './proofs.js';
import { describeRule, normRule } from './commissions.js';

const BOM = '﻿'; // Excel ouvre ainsi les accents correctement
const csv = (h, rows) => BOM + toCSV(h, rows);
const hm = (iso) => (iso ? new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '');
const dur = (a, b) => (a && b ? Math.round((new Date(b) - new Date(a)) / 60000) : '');

/**
 * @param {Object} d { users, pdvs, allDays, tx, calcBy, punches, proofs, tarifs, bareme, audit, affect, settings }
 * @param {'admin'|'agent'} scope
 * @param {Object} user utilisateur qui exporte
 * @param {string} [backupJson] sauvegarde complète (admin)
 * @returns {Array<{ name, data }>}
 */
export function buildExportFiles(d, scope, user, backupJson) {
  const files = [];
  const admin = scope === 'admin';
  const name = (id) => d.users[id]?.nom || id || '';
  const mat = (id) => d.users[id]?.matricule || '';
  const pdvName = (id) => d.pdvs.find((p) => p.id === id)?.nom || id;

  // Shifts (START / FINISH avec le PDV déclaré)
  const shifts = [];
  for (const [uid, byDate] of Object.entries(d.punches || {})) {
    if (!admin && uid !== user.id) continue;
    for (const [date, p] of Object.entries(byDate)) shifts.push([date, name(uid), mat(uid), p.pdv || (p.start ? 'PDV-01' : ''), hm(p.start), hm(p.finish), dur(p.start, p.finish), p.start || '', p.finish || '']);
  }
  shifts.sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
  const myDays = new Set(shifts.map((s) => `${s[3]}|${s[0]}`));

  // Registres
  const tx = Object.values(d.tx || {}).filter((t) => admin || t.by === user.id).sort((a, b) => a.t.localeCompare(b.t));
  files.push({ name: admin ? 'registres/transactions.csv' : 'registres/mes-transactions.csv', data: csv(
    // v1.7 : les 11 colonnes du registre dans l'ordre, puis le détail des frais et les métadonnées.
    ['Date_heure', 'Operateur', 'Numero', 'Type', 'Cible_destinataire', 'Modalite', 'Montant', 'Frais', 'Commission', 'Reference_TransID', 'Saisi_par', 'Remarque', 'Frais_operateur_distance', 'Frais_PDV', 'Matricule', 'PDV', 'Origine'],
    tx.map((t) => [toDisplay(t.t), TX_OPERATOR_LABELS[t.op] || t.op, t.num || '', TX_TYPE_LABELS[t.type] || t.type, cibleOptions(d.tarifs, t.op, t.type).find((o) => o.value === serviceKey(t.service || ''))?.label || t.service, TX_CONTEXTS[distanceAllowed(t.type) ? t.ctx : 'proximite'], t.m, t.f, t.c, t.ref, name(t.by), t.rem || '', +t.fOp || 0, t.f - (+t.fOp || 0), mat(t.by), t.pointDeVenteId, t.sim ? `Simulateur : ${t.sim}` : 'Saisie']),
  ) });
  files.push({ name: admin ? 'shifts/pointages.csv' : 'shifts/mes-pointages.csv', data: csv(['Date', 'Agent', 'Matricule', 'PDV', 'START', 'FINISH', 'Duree_min', 'START_iso', 'FINISH_iso'], shifts) });

  // États de caisse (et billetage / soldes virtuels détaillés)
  const days = Object.values(d.allDays || {}).filter((x) => admin || myDays.has(`${x.pointDeVenteId}|${x.date}`)).sort((a, b) => a.id.localeCompare(b.id));
  files.push({ name: 'caisse/etats-de-caisse.csv', data: csv(
    ['PDV', 'Nom_PDV', 'Date', 'Compte_matin', 'Compte_soir', 'Benefice', 'Commission_jour', 'Depenses', 'Retrait_gerant', 'Ecart', 'Entraide_envoyee', 'Entraide_recue', 'Etat', 'Sceau_SHA256'],
    days.map((x) => {
      const r = d.calcBy?.[x.pointDeVenteId]?.[x.date];
      return [x.pointDeVenteId, pdvName(x.pointDeVenteId), x.date, r?.o.total ?? '', r?.c.total ?? '', r?.benef ?? '', r?.comm ?? '', r ? r.dep : '', x.retrait, r?.ecart ?? '', r?.c.entOut ?? '', r?.c.entIn ?? '', x.closed ? 'Clôturée' : x.validation ? 'Validée' : 'Ouverte', x.closed?.hash || ''];
    }),
  ) });
  const sideRows = [];
  for (const x of days) for (const [k, lab] of [['o', 'Matin'], ['c', 'Soir']]) {
    const s = x[k];
    sideRows.push([x.pointDeVenteId, x.date, lab, ...DENOMINATIONS.map((n) => s.b[n] || 0), ...VIRTUAL_ACCOUNTS.map((v) => s.v[v.key] || 0), s.ded.reduce((a, l) => a + (+l.m || 0), 0), s.add.reduce((a, l) => a + (+l.m || 0), 0)]);
  }
  files.push({ name: 'caisse/billetage-et-soldes.csv', data: csv(['PDV', 'Date', 'Moment', ...DENOMINATIONS.map((n) => `Billets_${n}`), ...VIRTUAL_ACCOUNTS.map((v) => `Solde_${v.label.replace(/\s+/g, '_')}`), 'Fonds_a_deduire', 'Vola_any_olona'], sideRows) });

  if (admin) {
    // Grilles configurées et barème
    for (const [op, g] of Object.entries(d.tarifs?.operators || {})) {
      files.push({ name: `grilles/tarifs-${op}.csv`, data: csv(['Min', 'Max', ...g.services.map((s) => s.label)], g.rows.map((r) => [r.min, r.max, ...g.services.map((s) => (r.values[s.key] == null ? '-' : r.values[s.key]))])) });
    }
    files.push({ name: 'grilles/grille-tarifaire.json', data: JSON.stringify(d.tarifs, null, 1) });
    files.push({ name: 'grilles/bareme-commissions.csv', data: csv(['Operateur', 'Type', 'Service', 'Mode', 'Valeur', 'Minimum', 'Maximum', 'Active', 'Description'], (d.bareme || []).map(normRule).map((r) => [r.op, r.type, r.service, r.mode, r.value, r.min, r.max, r.active ? 'oui' : 'non', describeRule(r)])) });
    // Entraide, preuves
    const proofs = Object.values(d.proofs || {}).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    files.push({ name: 'entraide/mouvements-inter-pdv.csv', data: csv(['Reference', 'Horodatage', 'Journee', 'PDV_emetteur', 'PDV_recepteur', 'Nature', 'Montant', 'Emis_par', 'Statut', 'Motif'],
      proofs.filter((p) => p.kind === 'entraide').map((p) => [p.ref, p.createdAt, p.date, p.fromPdv, p.toPdv, p.mode, p.montant, name(p.from), PROOF_STATUS[p.status]?.[1], p.motif])) });
    files.push({ name: 'preuves/preuves-et-signaux.csv', data: csv(['Reference', 'Horodatage', 'Journee', 'PDV', 'Nature', 'De', 'Vers', 'Montant', 'Mode', 'Statut', 'Motif'],
      proofs.filter((p) => p.kind !== 'entraide').map((p) => [p.ref, p.createdAt, p.date, p.pdv, PROOF_KINDS[p.kind] || p.kind, name(p.from), p.to ? name(p.to) : p.toName, p.montant, p.mode, PROOF_STATUS[p.status]?.[1], p.motif])) });
    // Structure
    files.push({ name: 'structure/points-de-vente.csv', data: csv(['PDV', 'Nom', 'Epargne_depart', 'Actif'], d.pdvs.map((p) => [p.id, p.nom, p.depart || 0, p.actif === false ? 'non' : 'oui'])) });
    files.push({ name: 'structure/agents.csv', data: csv(['Matricule', 'Nom', 'Role', 'Statut', 'Telephone', 'Secours', 'Urgence', 'CIN', 'PDV_affectes', 'Inscrit_le'],
      Object.values(d.users).map((u) => [u.matricule || '', u.nom, u.role === 'admin' ? 'Administrateur' : 'Agent', u.statut || '', u.tel1, u.tel2 || '', u.urgence || '', u.cin || '', (d.affect?.[u.id] || []).join(' ') || (u.role === 'admin' ? '' : 'tous'), u.createdAt || ''])) });
    files.push({ name: 'journal/journal-activite.csv', data: csv(ACTIVITY_HEADER, activityRows(d.activity || [])) });
    files.push({ name: 'journal/journal-audit.csv', data: csv(['N', 'Horodatage', 'Nature', 'Detail', 'Empreinte'], (d.audit || []).map((e) => [e.seq, e.at, e.kind, e.payload?.label || e.payload?.text || e.payload?.action || '', e.hash])) });
    if (backupJson) files.push({ name: 'sauvegarde/sauvegarde-complete.json', data: backupJson });
  }

  const when = new Date().toLocaleString('fr-FR');
  // En-tête de marque : logo officiel et page de garde de l'export.
  const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const list = files.map((f) => `<li>${esc(f.name)}</li>`).join('');
  files.unshift({ name: 'logo-rh-service-xchange.svg', data: LOGO_SVG });
  files.unshift({ name: 'RAPPORT-EXPORT.html', data: `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>Export RH SERVICE X-CHANGE</title><style>body{font:14px/1.5 system-ui,Segoe UI,Arial,sans-serif;margin:32px;color:#0f172a}header{display:flex;gap:18px;align-items:center;border-bottom:3px solid #f5b942;padding-bottom:12px}header svg{width:72px;height:72px}h1{margin:0;font-size:22px}small{color:#475569}ul{columns:2}</style></head><body><header>${LOGO_SVG}<div><h1>RH SERVICE X-CHANGE</h1><small>Export ${admin ? 'global de la base' : `personnel de ${esc(user.nom)}${user.matricule ? ` (${esc(user.matricule)})` : ''}`} — ${esc(when)} par ${esc(user.nom)}</small></div></header><h2>Contenu de l’archive</h2><ul>${list}</ul><p><small>Données strictement locales. Journal d’audit chaîné SHA-256 (journal/). Ouvrir les CSV avec Excel ou LibreOffice (séparateur « ; »).</small></p></body></html>` });
  files.unshift({ name: 'LISEZ-MOI.txt', data: [
    `RH SERVICE X-CHANGE — export ${admin ? 'global de la base' : `personnel de ${user.nom}${user.matricule ? ` (${user.matricule})` : ''}`}`,
    `Exporté le ${when} par ${user.nom}.`, '',
    'Fichiers CSV : séparateur « ; », montants en Ariary (MGA), à ouvrir avec Excel ou LibreOffice.',
    '- registres/ : registre des transactions (origine « Simulateur » quand l\'opération vient du simulateur au guichet).',
    '- shifts/ : pointages START / FINISH avec le point de vente déclaré.',
    '- caisse/ : états de caisse par journée et détail du billetage et des soldes virtuels (matin / soir).',
    ...(admin ? [
      '- grilles/ : grilles tarifaires configurées (une par opérateur), grille complète (JSON) et barème de commissions.',
      '- entraide/, preuves/ : mouvements inter-PDV, preuves et signaux.',
      '- structure/ : points de vente et agents (sans mots de passe). journal/ : journal d\'audit.',
      '- sauvegarde/sauvegarde-complete.json : restaurable dans Panneau Admin > Sauvegarde (le .zip entier est aussi accepté).',
    ] : ['', 'Cet export ne contient que vos propres données.']),
  ].join('\r\n') });
  return files;
}
