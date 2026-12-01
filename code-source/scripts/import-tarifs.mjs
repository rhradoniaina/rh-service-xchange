// Convertit data/Tarifs_Mobile_Money_Madagascar_RH_Service.xlsx en src/data/tarifs.json,
// la grille embarquée par défaut dans l'application.
// Usage : npm run tarifs [chemin/vers/fichier.xlsx]
import { readFile, writeFile } from 'node:fs/promises';
import { readXlsx } from '../src/services/xlsx.js';
import { buildTarifs } from '../src/services/tarifs.js';

const src = process.argv[2] || 'data/Tarifs_Mobile_Money_Madagascar_RH_Service.xlsx';
const tarifs = buildTarifs(await readXlsx(await readFile(src)), src.split(/[\\/]/).pop());
await writeFile('src/data/tarifs.json', `${JSON.stringify(tarifs, null, 1)}\n`);
for (const [op, g] of Object.entries(tarifs.operators)) console.log(`${op.padEnd(7)} ${g.rows.length} tranches · ${g.services.map((s) => `${s.label} [${s.type}]`).join(' · ')}`);
for (const [op, g] of Object.entries(tarifs.operators)) console.log(`${op.padEnd(7)} références : transfert « ${g.roles.transfer} »${g.roles.appli ? `, appli « ${g.roles.appli} »` : ''}, retrait « ${g.roles.retrait} » · calculées : ${g.computed.map((c) => `${c.label} = ${c.formula}`).join(' · ')}`);
tarifs.notes.forEach((w) => console.log(`ℹ ${w}`));
tarifs.warnings.forEach((w) => console.log(`⚠ ${w}`));
