// Mode sombre / clair (v1.8). Appliqué sur <html data-theme="…"> ; mémorisé dans localStorage
// (application instantanée au chargement) et dans la base partagée (meta « theme »,
// data/db_rh_service.json via /api/ops) pour que le choix soit global.
const KEY = 'rhx_theme';
export const THEMES = ['dark', 'light'];
export function readTheme() {
  try { const t = localStorage.getItem(KEY); return THEMES.includes(t) ? t : 'dark'; } catch { return 'dark'; }
}
export function applyTheme(theme) {
  const t = THEMES.includes(theme) ? theme : 'dark';
  try { localStorage.setItem(KEY, t); } catch { /* stockage bloqué */ }
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = t;
    document.documentElement.style.colorScheme = t;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'light' ? '#f1f5f9' : '#0b0f19');
  }
  return t;
}
/** Mémorise le choix sur cet ordinateur (appliqué avant le premier affichage au prochain chargement). */
export function rememberTheme(theme) {
  try { localStorage.setItem(KEY, THEMES.includes(theme) ? theme : 'dark'); } catch { /* stockage bloqué */ }
}
