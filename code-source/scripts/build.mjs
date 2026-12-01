// Construction multi-pages de RH SERVICE X-CHANGE.
// Chaque vue est un fichier .html indépendant (index.html, virtuels.html, transactions.html…)
// qui charge le même code partagé (assets/rhx.js + assets/rhx.css). Les pages communiquent
// par la session de l'onglet (sessionStorage), Web Storage et IndexedDB.
//
//   node scripts/build.mjs                    → ../           (dossier livré, double-clic, file://)
//   node scripts/build.mjs --server           → ../version-serveur/  (hébergement + hors ligne, PWA)
//   node scripts/build.mjs --dev [--port 5173] → .dev/  reconstruit à chaque modification + serveur local
// La construction locale produit aussi APPLICATION/RH-SERVICE-XCHANGE.html : l'application
// entière dans UN fichier (code, styles, logos et billets intégrés), vues choisies par l'ancre.
import { build, context } from 'esbuild';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { PAGE_FILES as APP_PAGES } from '../src/pages.config.js';
import { SETUP_FILE } from './setup.config.mjs';
import { MEDIA_FILES } from '../src/media.js';

const PAGE_FILES = { ...APP_PAGES, setup: [SETUP_FILE, 'Installation'] };

const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const SERVER = flag('--server');
const DEV = flag('--dev');
const OUT = resolve(opt('--out', DEV ? '.dev' : SERVER ? '../version-serveur' : '..'));
const { APP_VERSION } = await import('../src/constants.js');

// Aucune connexion vers l'extérieur n'est possible (données strictement locales).
const CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:",
  "media-src 'self' blob:", "font-src 'self' data:", "connect-src 'self'", "worker-src 'self'", "manifest-src 'self'",
  "object-src 'none'", "base-uri 'self'", "form-action 'none'",
].join('; ');

const BOOT_CSS = ".boot{min-height:100vh;display:grid;place-items:center;padding:24px;background:#0b0f19;color:#e2e8f0;font:16px/1.5 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;text-align:center}.boot b.t{font-size:20px;letter-spacing:.04em}.boot .t span{color:#34d399}.boot-help{max-width:48ch;margin:14px auto 0;color:#cbd5e1;opacity:0;animation:boot-show 0s 3s forwards}@keyframes boot-show{to{opacity:1}}";

const page = (key, [file, title]) => `<!DOCTYPE html>
<html lang="fr">
  <head>
    <meta charset="UTF-8" />
    <meta http-equiv="Content-Security-Policy" content="${CSP}" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="theme-color" content="#0b0f19" />
    <meta name="description" content="RH SERVICE X-CHANGE — Caisse & Mobile Money" />${key === 'setup' ? '\n    <meta name="robots" content="noindex, nofollow" />' : ''}
    <title>${title} — RH SERVICE X-CHANGE</title>
    <link rel="icon" type="image/svg+xml" href="assets/favicon.svg" />${SERVER ? '\n    <link rel="manifest" href="manifest.webmanifest" />\n    <link rel="apple-touch-icon" href="icons/apple-touch-icon.png" />' : ''}
    <link rel="stylesheet" href="assets/rhx.css?v=${APP_VERSION}" />
    <style>${BOOT_CSS}</style>
  </head>
  <body data-page="${key}">
    <div id="root"><div class="boot"><div><b class="t">RH SERVICE <span>X-CHANGE</span></b><p>Caisse &amp; Mobile Money — démarrage…</p><p class="boot-help">La page reste vide ? Ouvrez ce fichier avec <b>Google Chrome</b> ou <b>Microsoft Edge</b> à jour, depuis le dossier rh-service-xchange complet (le sous-dossier <b>assets</b> doit être à côté). Les aperçus de fichiers (téléphone, WhatsApp, messagerie) ne lancent pas l’application.</p></div></div></div>
    <noscript><div class="boot"><p>JavaScript est désactivé : activez-le pour utiliser RH SERVICE X-CHANGE.</p></div></noscript>
    <script src="assets/rhx.js?v=${APP_VERSION}"></script>
  </body>
</html>
`;

const esopts = {
  entryPoints: { rhx: 'src/main.jsx' },
  bundle: true,
  minify: !DEV,
  format: 'iife',
  jsx: 'automatic',
  legalComments: 'none',
  target: ['es2019', 'chrome80', 'firefox78', 'safari15'],
  define: { 'process.env.NODE_ENV': DEV ? '"development"' : '"production"', 'import.meta.env.PROD': SERVER ? 'true' : 'false' },
  outdir: join(OUT, 'assets'),
  logLevel: 'warning',
};

async function writePages() {
  await mkdir(join(OUT, 'assets'), { recursive: true });
  await cp('public/favicon.svg', join(OUT, 'assets/favicon.svg'));
  await cp('public/media', join(OUT, 'media'), { recursive: true }); // billets et logos
  for (const [key, def] of Object.entries(PAGE_FILES)) await writeFile(join(OUT, def[0]), page(key, def));
  if (SERVER) {
    await cp('public/icons', join(OUT, 'icons'), { recursive: true });
    await cp('public/manifest.webmanifest', join(OUT, 'manifest.webmanifest'));
    // Le service worker met en cache toutes les pages (hors page d'installation) pour le hors-ligne.
    const shell = ['./', ...Object.entries(PAGE_FILES).filter(([k]) => k !== 'setup').map(([, d]) => `./${d[0]}`),
      `./assets/rhx.js?v=${APP_VERSION}`, `./assets/rhx.css?v=${APP_VERSION}`, './assets/favicon.svg', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png',
      ...MEDIA_FILES.map((f) => `./${f}`)];
    const sw = (await readFile('public/sw.js', 'utf8')).replace("'__VERSION__'", JSON.stringify(`rhx-${APP_VERSION}`)).replace('__SHELL__', JSON.stringify(shell, null, 2));
    await writeFile(join(OUT, 'sw.js'), sw);
  }
}

/** Fichier unique autonome : tout est intégré, aucune dépendance au dossier assets/ ou media/. */
async function writeStandalone() {
  const js = (await readFile(join(OUT, 'assets/rhx.js'), 'utf8')).replace(/<\/(script)/gi, '<\\/$1');
  const css = (await readFile(join(OUT, 'assets/rhx.css'), 'utf8')).replace(/<\/(style)/gi, '<\\/$1');
  const MIME = { svg: 'image/svg+xml', png: 'image/png', jfif: 'image/jpeg', jpg: 'image/jpeg', jpeg: 'image/jpeg' };
  const media = {};
  for (const f of MEDIA_FILES) media[f] = `data:${MIME[f.split('.').pop().toLowerCase()]};base64,${(await readFile(join('public', f))).toString('base64')}`;
  const fav = `data:image/svg+xml;base64,${(await readFile('public/favicon.svg')).toString('base64')}`;
  const csp = CSP.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'");
  const html = page('standalone', ['', 'Connexion'])
    .replace(/<meta http-equiv="Content-Security-Policy" content="[^"]*" \/>/, `<meta http-equiv="Content-Security-Policy" content="${csp}" />`)
    .replace(/<link rel="icon"[^>]*>/, `<link rel="icon" type="image/svg+xml" href="${fav}" />`)
    .replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${css}</style>`)
    .replace('<body data-page="standalone">', `<body data-page="standalone" data-setup="${SETUP_FILE.replace(/\.html$/, '')}">`)
    .replace(/<p class="boot-help">[\s\S]*?<\/p>/, '<p class="boot-help">La page reste vide ? Ouvrez ce fichier avec <b>Google Chrome</b> ou <b>Microsoft Edge</b> à jour.</p>')
    .replace(/<script src="assets\/rhx\.js[^"]*"><\/script>/, () => `<script>window.__RHX_MEDIA__=${JSON.stringify(media)};</script>\n    <script>${js}</script>`);
  await mkdir(join(OUT, 'APPLICATION'), { recursive: true });
  await writeFile(join(OUT, 'APPLICATION/RH-SERVICE-XCHANGE.html'), html);
}

if (DEV) {
  await rm(OUT, { recursive: true, force: true });
  await writePages();
  const ctx = await context(esopts);
  await ctx.watch();
  const { port } = await ctx.serve({ servedir: OUT, port: +opt('--port', 5173), host: '0.0.0.0' });
  console.log(`RH SERVICE X-CHANGE (développement) : http://localhost:${port}/index.html`);
  console.log(`Installation du gérant : http://localhost:${port}/${PAGE_FILES.setup[0]}`);
} else {
  if (SERVER && existsSync(OUT)) await rm(OUT, { recursive: true, force: true });
  if (!SERVER) await rm(join(OUT, 'assets'), { recursive: true, force: true });
  await writePages();
  await build(esopts);
  if (!SERVER) await writeStandalone();
  console.log(`${Object.keys(PAGE_FILES).length} pages HTML + assets/${SERVER ? "" : " + APPLICATION/RH-SERVICE-XCHANGE.html"} → ${OUT}`);
}
