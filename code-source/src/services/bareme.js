// Barèmes de commission PAR OPÉRATEUR (MVola, Orange Money, Airtel Money) — v1.8.
//
// Un barème est une grille « tranche de montant → commission » par type d'opération et, si le
// fichier le précise, par modalité (à proximité / à distance). Il est importé par l'Administrateur
// (.xlsx ou .csv), enregistré dans la base partagée (meta « baremeOps » → data/db_rh_service.json,
// miroir localStorage) et relié au Registre des Transactions : la commission est pré-remplie
// d'après l'opérateur, le type, la modalité et le montant saisi.
//
// Présentation du fichier : une feuille (ou un fichier CSV) par opérateur, avec une ligne d'en-tête
//   Min | Max | Dépôt | Retrait | Transfert | Crédit | Transfert à distance …
// Valeur numérique = commission en Ar ; « 1,5 % » = pourcentage du montant ; vide ou « - » = aucune.
// Une colonne dont l'intitulé contient « distance » ne vaut que pour les opérations à distance,
// « proximité » que pour celles à proximité ; sinon elle vaut pour les deux.
// En CSV, l'opérateur se lit dans la colonne « Opérateur » (ou dans le nom du fichier).
import { readXlsx } from './xlsx.js';

const OPERATOR_OF = [
  [/mvola|telma/i, 'MVola'],
  [/orange/i, 'Orange'],
  [/airtel/i, 'Airtel'],
];
export const operatorOfName = (s) => OPERATOR_OF.find(([re]) => re.test(String(s ?? '')))?.[1] || null;

const TYPE_OF = [
  [/d[ée]p[oô]t/i, 'DÉPÔT'],
  [/retrait/i, 'Retrait'],
  [/cr[ée]dit|recharge/i, 'Crédit'],
  [/transfert|envoi/i, 'Transfert'],
];
const normHead = (h) => String(h ?? '').trim();
/** Colonne → { type, ctx: 'proximite' | 'distance' | '*' } ou null. */
export function parseColumn(h) {
  const type = TYPE_OF.find(([re]) => re.test(h))?.[1];
  if (!type) return null;
  const ctx = /distance/i.test(h) ? 'distance' : /proxim/i.test(h) ? 'proximite' : '*';
  return { type, ctx };
}
const colKey = ({ type, ctx }) => `${type}|${ctx}`;

/** Valeur d'une case → { mode: 'fixe'|'pct', v } ou null. */
export function parseCell(c) {
  if (c == null) return null;
  const raw = String(c).trim();
  if (!raw || /^[-–—]$/.test(raw)) return null;
  const pct = /%/.test(raw);
  const n = Number(raw.replace(/%/g, '').replace(/\s/g, '').replace(',', '.'));
  if (!Number.isFinite(n) || n < 0) return null;
  return { mode: pct ? 'pct' : 'fixe', v: n };
}

/** Lecture d'un CSV (séparateur « ; » ou « , »). */
export function parseCSV(text) {
  const lines = String(text).replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return [];
  const sep = (lines[0].match(/;/g) || []).length >= (lines[0].match(/,/g) || []).length ? ';' : ',';
  return lines.map((l) => l.split(sep).map((x) => x.trim().replace(/^"|"$/g, '')));
}

/** Construit les barèmes à partir de feuilles { name, rows } (readXlsx ou CSV). */
export function buildBareme(sheets, source = 'bareme.xlsx') {
  const operators = {};
  const warnings = [];
  for (const sh of sheets) {
    const rows = sh.rows || [];
    const head = rows.findIndex((r) => r.some((c) => /^min/i.test(normHead(c))) && r.some((c) => /^max/i.test(normHead(c))));
    if (head < 0) { warnings.push(`« ${sh.name} » ignorée : colonnes Min / Max introuvables.`); continue; }
    const header = rows[head].map(normHead);
    const iMin = header.findIndex((h) => /^min/i.test(h)), iMax = header.findIndex((h) => /^max/i.test(h));
    const iOp = header.findIndex((h) => /^op[ée]rateur/i.test(h));
    const cols = header.map((h, i) => ({ h, i, p: parseColumn(h) })).filter((x) => x.p && x.i !== iMin && x.i !== iMax);
    if (!cols.length) { warnings.push(`« ${sh.name} » ignorée : aucune colonne Dépôt / Retrait / Transfert / Crédit.`); continue; }
    for (let r = head + 1; r < rows.length; r++) {
      const row = rows[r] || [];
      const min = Number(String(row[iMin] ?? '').replace(/\s/g, '')), max = Number(String(row[iMax] ?? '').replace(/\s/g, ''));
      if (!Number.isFinite(min) || !Number.isFinite(max) || row[iMin] === '' || row[iMax] === '') continue;
      const op = operatorOfName(iOp >= 0 ? row[iOp] : '') || operatorOfName(sh.name) || operatorOfName(source);
      if (!op) { warnings.push(`${sh.name}, ligne ${r + 1} : opérateur non reconnu (MVola, Orange Money, Airtel Money).`); continue; }
      const g = (operators[op] ||= { cols: [], rows: [], sheet: sh.name });
      const values = {};
      for (const { i, p, h } of cols) {
        const k = colKey(p);
        if (!g.cols.some((c) => c.key === k)) g.cols.push({ key: k, type: p.type, ctx: p.ctx, label: h });
        const cell = parseCell(row[i]);
        if (cell) values[k] = cell;
      }
      if (max < min) { warnings.push(`${op}, ligne ${r + 1} : maximum inférieur au minimum.`); continue; }
      g.rows.push({ min, max, values });
    }
  }
  for (const [op, g] of Object.entries(operators)) {
    g.rows.sort((a, b) => a.min - b.min);
    for (let k = 1; k < g.rows.length; k++) if (g.rows[k].min <= g.rows[k - 1].max) warnings.push(`${op} : les tranches ${g.rows[k - 1].min}–${g.rows[k - 1].max} et ${g.rows[k].min}–${g.rows[k].max} se chevauchent (la première trouvée s'applique).`);
  }
  return { source, importedAt: new Date().toISOString(), operators, warnings };
}

/** Importe un fichier .xlsx ou .csv (File → barème). */
export async function importBaremeFile(name, buffer) {
  if (/\.csv$/i.test(name)) return buildBareme([{ name, rows: parseCSV(new TextDecoder('utf-8').decode(buffer)) }], name);
  return buildBareme(await readXlsx(buffer), name);
}

/** Fusionne un nouvel import dans les barèmes en place : l'opérateur importé remplace le sien. */
export function mergeBareme(current, imported) {
  const operators = { ...(current?.operators || {}) };
  const files = [...(current?.files || [])];
  for (const [op, g] of Object.entries(imported.operators)) operators[op] = { ...g, source: imported.source, importedAt: imported.importedAt };
  files.push({ source: imported.source, importedAt: imported.importedAt, operators: Object.keys(imported.operators) });
  return { operators, files: files.slice(-20) };
}

/**
 * Commission du barème par tranche pour une opération du registre, ou null (pas de barème).
 * La colonne la plus précise l'emporte (modalité exacte avant « les deux »).
 * @returns {{ value:number, label:string }|null}
 */
export function scheduleCommission(schedule, tx) {
  const g = schedule?.operators?.[tx.op];
  const m = Math.round(+tx.m || 0);
  if (!g || !(m > 0)) return g && tx.type !== 'Fonds à déduire' ? (hasColumn(g, tx) ? { value: 0, label: `barème ${tx.op}` } : null) : null;
  const ctx = tx.ctx === 'distance' && (tx.type === 'DÉPÔT' || tx.type === 'Transfert') ? 'distance' : 'proximite';
  const cands = [g.cols.find((c) => c.type === tx.type && c.ctx === ctx), g.cols.find((c) => c.type === tx.type && c.ctx === '*')].filter(Boolean);
  if (!cands.length) return null;
  const row = g.rows.find((r) => m >= r.min && m <= r.max);
  if (!row) return { value: 0, label: `barème ${tx.op} (hors tranche)` };
  // Colonne de la modalité d'abord ; si sa case est vide pour cette tranche, colonne « les deux ».
  const cell = cands.map((c) => row.values[c.key]).find(Boolean);
  if (!cell) return { value: 0, label: `barème ${tx.op}` };
  const value = cell.mode === 'pct' ? Math.round((m * cell.v) / 100) : Math.round(cell.v);
  return { value, label: `barème ${tx.op} ${row.min}–${row.max}` };
}
const hasColumn = (g, tx) => g.cols.some((c) => c.type === tx.type);

/** Modèle CSV à remplir (téléchargeable depuis Tarifs & Commissions). */
export const BAREME_TEMPLATE = [
  ['Opérateur', 'Min', 'Max', 'Dépôt', 'Retrait', 'Transfert', 'Crédit'],
  ['MVola', '100', '10000', '0', '100', '50', '0'],
  ['MVola', '10001', '50000', '0', '300', '150', '0'],
  ['Orange Money', '100', '10000', '0', '100', '50', '0'],
  ['Airtel Money', '100', '10000', '0', '100', '50', '0'],
].map((r) => r.join(';')).join('\r\n');
