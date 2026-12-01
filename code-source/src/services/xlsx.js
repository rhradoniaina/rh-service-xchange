// Lecteur XLSX minimal, sans dépendance : décompresse l'archive (ZIP) avec
// DecompressionStream et lit les feuilles (valeurs uniquement, pas les formules).
// Fonctionne dans le navigateur et dans Node.js ≥ 20 (même code).

const td = new TextDecoder('utf-8');

async function inflateRaw(bytes) {
  if (typeof DecompressionStream === 'undefined') throw new Error('Navigateur trop ancien pour lire un fichier Excel (DecompressionStream absent).');
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Liste les fichiers de l'archive ZIP : { nom: Uint8Array } (décompressés à la demande). */
export async function unzip(buf) {
  const u8 = new Uint8Array(buf);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Ce fichier n’est pas un classeur Excel (.xlsx) valide.');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const files = {};
  for (let n = 0; n < count; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('Archive Excel endommagée.');
    const method = dv.getUint16(p + 10, true);
    const size = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true), extraLen = dv.getUint16(p + 30, true), commentLen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = td.decode(u8.subarray(p + 46, p + 46 + nameLen));
    const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
    const raw = u8.subarray(start, start + size);
    files[name] = method === 0 ? async () => raw : method === 8 ? () => inflateRaw(raw) : async () => { throw new Error(`Compression ${method} non prise en charge.`); };
    p += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

const unescapeXml = (s) => s
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&amp;/g, '&');
const attr = (tag, name) => { const m = new RegExp(`\\b${name}="([^"]*)"`).exec(tag); return m ? unescapeXml(m[1]) : null; };
const texts = (xml) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => unescapeXml(m[1])).join('');
const colIndex = (ref) => { let n = 0; for (const ch of ref.replace(/\d+/g, '')) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };

/**
 * Lit un classeur .xlsx.
 * @param {ArrayBuffer|Uint8Array} buffer
 * @returns {Promise<Array<{ name: string, rows: Array<Array<string|number|null>> }>>}
 */
export async function readXlsx(buffer) {
  const files = await unzip(buffer);
  const read = async (path) => (files[path] ? td.decode(await files[path]()) : '');
  const shared = [...(await read('xl/sharedStrings.xml')).matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => texts(m[1]));
  const rels = {};
  for (const m of (await read('xl/_rels/workbook.xml.rels')).matchAll(/<Relationship\b[^>]*>/g)) rels[attr(m[0], 'Id')] = attr(m[0], 'Target');
  const sheets = [];
  for (const m of (await read('xl/workbook.xml')).matchAll(/<sheet\b[^>]*\/?>/g)) {
    const name = attr(m[0], 'name');
    const target = rels[attr(m[0], 'r:id')] || '';
    const path = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`;
    const xml = await read(path);
    const rows = [];
    const formulas = []; // texte des formules (« C4*2 »), par ligne et colonne
    for (const r of xml.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      const rowIdx = +attr(r[0], 'r') - 1;
      const row = [];
      for (const c of (r[1] || '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const ref = attr(c[1], 'r'), type = attr(c[1], 't'), body = c[2] || '';
        let v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
        const f = /<f\b[^>]*>([\s\S]*?)<\/f>/.exec(body)?.[1];
        if (f != null) (formulas[rowIdx] ||= [])[colIndex(ref)] = unescapeXml(f);
        if (v === '') v = undefined; // formule jamais calculée (fichier généré sans Excel) : pas de valeur
        let val = null;
        if (type === 's') val = shared[+v] ?? null;
        else if (type === 'inlineStr') val = texts(body);
        else if (type === 'str' || type === 'e') val = v != null ? unescapeXml(v) : null;
        else if (type === 'b') val = v === '1';
        else if (v != null) val = Number(v);
        row[colIndex(ref)] = val;
      }
      rows[rowIdx] = Array.from(row, (x) => (x === undefined ? null : x));
    }
    sheets.push({ name, rows: Array.from(rows, (x) => x || []), formulas });
  }
  return sheets;
}
