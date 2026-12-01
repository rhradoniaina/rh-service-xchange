// Téléchargement de fichiers (CSV, sauvegarde JSON) et copie dans le presse-papiers.

export function downloadFile(filename, text, type = 'text/plain') {
  try {
    const blob = new Blob(['﻿', text], { type: `${type};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return true;
  } catch {
    return false;
  }
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

export const toCSV = (header, rows) => [header.join(';'), ...rows.map((r) => r.map((v) => (typeof v === 'number' ? Math.round(v) : String(v ?? '').replace(/;/g, ','))).join(';'))].join('\n');
