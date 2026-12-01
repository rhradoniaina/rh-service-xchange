// Moteur tarifaire Mobile Money (MVola, Orange Money, Airtel Money).
// Source : « Tarifs_Mobile_Money_Madagascar_RH_Service.xlsx » — une feuille par opérateur,
// colonnes « Min (Ar) », « Max (Ar) », puis une colonne par service (Dépôt, Retrait…).
// Une case vide ou « - » signifie : opération non disponible pour cette tranche.
// Les colonnes CALCULÉES du fichier (« Transfert à Distance… », « Maka Tsy Banga… ») ne
// sont pas importées : leurs formules sont appliquées par services/simulateur.js à partir
// des colonnes de référence repérées ici (transfert abonné, transfert Appli, retrait).

/** Rattache une feuille à un opérateur du registre, d'après son nom. */
const OPERATOR_OF_SHEET = [
  [/mvola|telma/i, 'MVola'],
  [/orange/i, 'Orange'],
  [/airtel/i, 'Airtel'],
];

/** Déduit le type de transaction du registre à partir de l'intitulé de colonne. */
export function typeOfColumn(header) {
  const h = header.toLowerCase();
  if (/banque\s*-?>\s*(am|airtel)/.test(h)) return 'DÉPÔT'; // Banque → AM : crédit du compte client
  if (/d[ée]p[oô]t/.test(h)) return 'DÉPÔT';
  if (/retrait/.test(h)) return 'Retrait';
  if (/cr[ée]dit|recharge/.test(h)) return 'Crédit';
  if (/transfert|izycash|envoi/.test(h)) return 'Transfert';
  return 'Transfert';
}

/**
 * Libellé propre, sans syntaxe USSD : « Transfert MVola (#144#) » → « Transfert MVola ».
 * Retire les codes entre parenthèses ou isolés (#144#, *111#, #150*1#…).
 */
export const cleanLabel = (s) => String(s ?? '')
  .replace(/\s*\(\s*[*#][\d*#\s]*#?\s*\)/g, '')
  .replace(/(^|\s)[*#][\d*]+#(?=\s|$)/g, '$1')
  .replace(/\s{2,}/g, ' ')
  .trim();

/**
 * Clé canonique d'une colonne de service. Les grilles d'avant la v1.7 avaient des clés tirées
 * d'intitulés USSD (« transfert-mvola-144 ») ; la grille officielle les a retirés
 * (« transfert-mvola »). Les transactions déjà enregistrées gardent leur clé d'origine (elle fait
 * partie de l'empreinte des journées scellées) : la correspondance est faite à la lecture.
 */
export const serviceKey = (k) => String(k ?? '').replace(/-(?:144|111|150|155|222|333)$/, '');

export const slug = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const fmtN = (n) => new Intl.NumberFormat('fr-FR').format(n).replace(/ /g, ' ');

/** Colonne calculée par le fichier (formule), à ne pas importer comme service. */
export const isComputedColumn = (h) => /distance|maka\s*tsy\s*banga/i.test(h) && !/^d[ée]p[oô]t/i.test(h.trim());

/**
 * Colonnes de référence des règles du simulateur :
 *  - transfer : transfert abonné standard (« Transfert Abonnés », « Transfert MVola », « Transfert OM »)
 *  - appli : transfert par application (Orange « Appli -50% »), facultatif
 *  - retrait : retrait cash point / abonné
 */
export function detectRoles(services) {
  const T = services.filter((s) => s.type === 'Transfert');
  const R = services.filter((s) => s.type === 'Retrait');
  const other = /autre|non|banque|micro|appli|izy|distance|->/i;
  const transfer = T.find((s) => /(#?144|abonn|mvola|\bom\b|airtel money)/i.test(s.label) && !other.test(s.label)) || T.find((s) => !other.test(s.label)) || T[0];
  const appli = T.find((s) => /appli/i.test(s.label));
  const retrait = R.find((s) => /(cash ?point|abonn)/i.test(s.label) && !/non/i.test(s.label)) || R.find((s) => !/non|dab/i.test(s.label)) || R[0];
  return { transfer: transfer?.key || null, appli: appli?.key || null, retrait: retrait?.key || null };
}

/**
 * Construit les grilles à partir des feuilles lues (readXlsx).
 * Contrôle la continuité des tranches et corrige les fautes de frappe évidentes.
 * @returns {{ operators: Object, warnings: string[], sheets: number }}
 */
export function buildTarifs(sheets, source = 'Tarifs_Mobile_Money_Madagascar_RH_Service.xlsx') {
  const operators = {};
  const warnings = [];
  const notes = [];
  for (const sh of sheets) {
    const op = OPERATOR_OF_SHEET.find(([re]) => re.test(sh.name))?.[1];
    if (!op) {
      if (/borne|simul|synth/i.test(sh.name)) notes.push(`Feuille « ${sh.name} » : synthèse de contrôle, non importée — ses calculs sont refaits par le simulateur.`);
      else warnings.push(`Feuille « ${sh.name} » ignorée : opérateur non reconnu.`);
      continue;
    }
    const head = sh.rows.findIndex((r) => r.some((c) => /min/i.test(String(c ?? ''))) && r.some((c) => /max/i.test(String(c ?? ''))));
    if (head < 0) { warnings.push(`Feuille « ${sh.name} » ignorée : colonnes Min / Max introuvables.`); continue; }
    const header = sh.rows[head].map((c) => String(c ?? '').trim());
    const iMin = header.findIndex((h) => /^min/i.test(h)), iMax = header.findIndex((h) => /^max/i.test(h));
    const all = header.map((h, i) => ({ h, i })).filter(({ h, i }) => h && i !== iMin && i !== iMax);
    const cols = all.filter(({ h }) => !isComputedColumn(h));
    // Formules du fichier, gardées pour information (ex. « Transfert à Distance (Normal) = C4*2 »).
    const computed = all.filter(({ h }) => isComputedColumn(h)).map(({ h, i }) => ({ label: cleanLabel(h), formula: sh.formulas?.[head + 1]?.[i] || null }));
    // Clé tirée de l'intitulé d'origine (stable), libellé affiché sans code USSD.
    const raw = cols.map(({ h }) => ({ key: serviceKey(slug(cleanLabel(h))), label: h, type: typeOfColumn(h) }));
    const roles = detectRoles(raw);
    const services = raw.map((x) => ({ ...x, label: cleanLabel(x.label) }));
    const rows = [];
    for (let r = head + 1; r < sh.rows.length; r++) {
      const row = sh.rows[r] || [];
      const min = Number(row[iMin]), max = Number(row[iMax]);
      if (!Number.isFinite(min) || !Number.isFinite(max)) continue;
      const values = {};
      cols.forEach(({ i }, k) => {
        const v = row[i];
        values[services[k].key] = v === '-' || v === '–' || v === null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v);
      });
      rows.push({ line: r + 1, min, max, values });
    }
    // Contrôle des tranches : chaque minimum doit suivre le maximum précédent.
    for (let k = 1; k < rows.length; k++) {
      const prev = rows[k - 1], cur = rows[k], expected = prev.max + 1;
      if (cur.min !== expected) {
        const fixable = cur.min < expected && cur.max > prev.max;
        warnings.push(`${sh.name}, ligne ${cur.line} : minimum ${fmtN(cur.min)} Ar incohérent (attendu ${fmtN(expected)} Ar)${fixable ? ' — corrigé automatiquement.' : '.'}`);
        if (fixable) cur.min = expected;
      }
      if (cur.max < cur.min) warnings.push(`${sh.name}, ligne ${cur.line} : maximum inférieur au minimum.`);
    }
    operators[op] = { sheet: sh.name, services, roles, computed, rows: rows.map(({ min, max, values }) => ({ min, max, values })) };
  }
  return { source, importedAt: new Date().toISOString(), operators, warnings, notes, sheets: sheets.length };
}

/** Services connus pour un opérateur et un type de transaction. */
export function servicesFor(tarifs, op, type) {
  return (tarifs?.operators?.[op]?.services || []).filter((s) => s.type === type);
}

/**
 * Frais de la grille pour un montant.
 * @returns {{ status: 'ok'|'indisponible'|'hors-grille'|'sans-grille', fee: number|null, min?: number, max?: number }}
 */
export function feeFor(tarifs, op, key, amount) {
  const grid = tarifs?.operators?.[op];
  const serviceKey = resolveKey(grid, key);
  if (!grid || !serviceKey || !grid.services.some((s) => s.key === serviceKey)) return { status: 'sans-grille', fee: null };
  const m = Math.round(+amount || 0);
  if (m <= 0) return { status: 'hors-grille', fee: null };
  const row = grid.rows.find((r) => m >= r.min && m <= r.max);
  if (!row) return { status: 'hors-grille', fee: null, min: grid.rows[0]?.min, max: grid.rows[grid.rows.length - 1]?.max };
  const fee = row.values[serviceKey];
  return fee == null ? { status: 'indisponible', fee: null, min: row.min, max: row.max } : { status: 'ok', fee, min: row.min, max: row.max };
}

/** Plafond au-delà duquel un service n'est plus disponible (pour l'affichage). */
export function serviceCeiling(tarifs, op, key) {
  const rows = tarifs?.operators?.[op]?.rows || [];
  const serviceKey = resolveKey(tarifs?.operators?.[op], key);
  let last = null;
  for (const r of rows) if (r.values[serviceKey] != null) last = r.max;
  return last;
}

/** Clé de la grille correspondant à une clé enregistrée (ancienne clé USSD comprise). */
export function resolveKey(grid, key) {
  if (!key) return key;
  if (!grid?.services || grid.services.some((s) => s.key === key)) return key;
  const k = serviceKey(key);
  return grid.services.some((s) => s.key === k) ? k : key;
}

/**
 * Grille enregistrée par une version précédente : colonnes de référence complétées,
 * libellés nettoyés des codes USSD, clés rendues canoniques (« transfert-mvola-144 » →
 * « transfert-mvola »). Les anciennes clés restent reconnues par resolveKey.
 */
export function normTarifs(t) {
  if (!t?.operators) return t;
  let changed = false;
  const operators = {};
  for (const [op, g] of Object.entries(t.operators)) {
    const services = g.services || [];
    const dirty = services.some((x) => cleanLabel(x.label) !== x.label || serviceKey(x.key) !== x.key) || (g.computed || []).some((c) => cleanLabel(c.label) !== c.label);
    if (g.roles && !dirty) { operators[op] = g; continue; }
    changed = true;
    const roles = g.roles || detectRoles(services);
    operators[op] = {
      ...g,
      roles: Object.fromEntries(Object.entries(roles).map(([r, k]) => [r, k ? serviceKey(k) : k])),
      services: services.map((x) => ({ ...x, key: serviceKey(x.key), label: cleanLabel(x.label) })),
      computed: (g.computed || []).map((c) => ({ ...c, label: cleanLabel(c.label) })),
      rows: (g.rows || []).map((r) => ({ ...r, values: Object.fromEntries(Object.entries(r.values || {}).map(([k, v]) => [serviceKey(k), v])) })),
    };
  }
  return changed ? { ...t, operators } : t;
}
