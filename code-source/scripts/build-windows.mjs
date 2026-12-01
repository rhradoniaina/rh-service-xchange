// Construit l'application Windows : RH-SERVICE-XCHANGE.exe (serveur local + lanceur) et le
// programme d'installation SETUP/RH-SERVICE-XCHANGE-Setup-<version>.exe.
//
//   npm run build:windows
//
// Prérequis : Node 20+ et Go 1.22+ (https://go.dev/dl/). Fonctionne sous Windows, Linux ou macOS
// (compilation croisée : aucun outil Windows n'est nécessaire). Aucune dépendance Go externe.
import { execFileSync } from 'node:child_process';
import { cp, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const ROOT = resolve('..');                       // dossier livré rh-service-xchange
const DESK = resolve('desktop');
const PAYLOAD = join(DESK, 'cmd', 'setup', 'payload');
const OUT = join(ROOT, 'SETUP');
const { APP_VERSION } = await import('../src/constants.js');
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: 'inherit', ...opts });
const goEnv = { ...process.env, GOOS: 'windows', GOARCH: 'amd64', CGO_ENABLED: '0' };
const LD = ['-trimpath', '-ldflags', '-s -w -H windowsgui'];

console.log('1/5 Application web (pages, assets, médias)…');
run(process.execPath, ['scripts/build.mjs']);

console.log('2/5 Icône et ressources Windows…');
run('go', ['run', './tools/mkres', '-assets', 'assets', '-ico', 'assets/rhx.ico', '-syso', 'cmd/app/rsrc_windows_amd64.syso', '-desc', 'RH SERVICE X-CHANGE — caisse & Mobile Money (serveur local)', '-name', 'RH-SERVICE-XCHANGE.exe'], { cwd: DESK });
run('go', ['run', './tools/mkres', '-assets', 'assets', '-syso', 'cmd/setup/rsrc_windows_amd64.syso', '-desc', `Installation de RH SERVICE X-CHANGE ${APP_VERSION}`, '-name', `RH-SERVICE-XCHANGE-Setup-${APP_VERSION}.exe`], { cwd: DESK });

console.log('3/5 Contenu à installer…');
await rm(PAYLOAD, { recursive: true, force: true });
await mkdir(join(PAYLOAD, 'app'), { recursive: true });
for (const f of await readdir(ROOT)) if (f.endsWith('.html')) await cp(join(ROOT, f), join(PAYLOAD, 'app', f));
for (const d of ['assets', 'media', 'APPLICATION']) await cp(join(ROOT, d), join(PAYLOAD, 'app', d), { recursive: true });
await cp(join(DESK, 'assets', 'rhx.ico'), join(PAYLOAD, 'rhx.ico'));
await cp(join(DESK, 'LISEZ-MOI-WINDOWS.txt'), join(PAYLOAD, 'LISEZ-MOI.txt'));
await mkdir(join(PAYLOAD, 'docs'), { recursive: true });
await cp(join(ROOT, 'docs', 'GUIDE-UTILISATEUR.md'), join(PAYLOAD, 'docs', 'GUIDE-UTILISATEUR.md'));
await cp(join(ROOT, 'CHANGELOG.md'), join(PAYLOAD, 'docs', 'CHANGELOG.md'));
await cp(join(ROOT, 'LICENSE'), join(PAYLOAD, 'LICENSE.txt'));

console.log('4/5 RH-SERVICE-XCHANGE.exe (serveur local, Windows 64 bits)…');
run('go', ['build', ...LD, '-o', join(PAYLOAD, 'RH-SERVICE-XCHANGE.exe'), './cmd/app'], { cwd: DESK, env: goEnv });

console.log('5/5 Programme d’installation…');
await mkdir(OUT, { recursive: true });
const setup = join(OUT, `RH-SERVICE-XCHANGE-Setup-${APP_VERSION}.exe`);
run('go', ['build', ...LD, '-o', setup, './cmd/setup'], { cwd: DESK, env: goEnv });
const mb = ((await stat(setup)).size / 1048576).toFixed(1);
const sha = (await import('node:crypto')).createHash('sha256').update(await readFile(setup)).digest('hex');
await writeFile(join(OUT, `RH-SERVICE-XCHANGE-Setup-${APP_VERSION}.sha256.txt`), `${sha}  RH-SERVICE-XCHANGE-Setup-${APP_VERSION}.exe\r\n`);
await rm(PAYLOAD, { recursive: true, force: true });
await mkdir(PAYLOAD, { recursive: true });
await writeFile(join(PAYLOAD, '.keep'), '');
console.log(`\n→ ${setup} (${mb} Mo)\n  SHA-256 ${sha}`);
