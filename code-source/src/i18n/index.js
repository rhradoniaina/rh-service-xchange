// Interface bilingue FRANÇAIS / MALAGASY.
// L'application est écrite en français ; en malagasy, chaque texte affiché est remplacé à la
// volée par sa traduction (dictionnaire mg.js), y compris ce qui apparaît plus tard (messages
// d'état, résultats du simulateur, notifications). Le choix est instantané et gardé dans
// localStorage (« rhx_lang »). Les contenus saisis (noms, messages, montants, références) ne
// sont jamais traduits : zones marquées data-no-i18n, champs de saisie.
import { MG, MG_PATTERNS, MG_WORDS } from './mg.js';

const KEY = 'rhx_lang';
export const LANGS = { fr: 'Français', mg: 'Malagasy' };
let lang = (() => { try { return localStorage.getItem(KEY) === 'mg' ? 'mg' : 'fr'; } catch { return 'fr'; } })();
const listeners = new Set();
export const getLang = () => lang;
export const onLang = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

/** Traduction d'une chaîne française (espaces de début / fin conservés). */
export function tr(src, to = lang) {
  if (to === 'fr' || !src) return src;
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(src);
  const core = m[2];
  if (!core || !/[A-Za-zÀ-ÿ]/.test(core)) return src;
  let out = MG[core];
  if (out == null) {
    for (const [re, rep] of MG_PATTERNS) {
      re.lastIndex = 0;
      if (re.test(core)) { re.lastIndex = 0; out = core.replace(re, rep); break; }
    }
  }
  if (out == null && /\d/.test(core)) { MG_WORDS.re.lastIndex = 0; const d = core.replace(MG_WORDS.re, (w) => MG_WORDS.map[w] || w); if (d !== core) out = d; }
  return out == null ? src : m[1] + out + m[3];
}

// ---------- traduction du DOM ----------
const SKIP = 'script,style,textarea,input,select option[data-no-i18n],[data-no-i18n],.no-i18n';
const ATTRS = ['placeholder', 'title']; // les aria-label restent en français (repères stables)
const texts = new WeakMap(); // nœud texte → { src, out }
const attrs = new WeakMap(); // élément → { attr: { src, out } }

function doText(node) {
  const p = node.parentElement;
  if (!p || p.closest(SKIP)) return;
  const cur = node.nodeValue;
  let rec = texts.get(node);
  if (!rec || (cur !== rec.out && cur !== rec.src)) rec = { src: cur };
  const out = tr(rec.src);
  rec.out = out;
  texts.set(node, rec);
  if (cur !== out) node.nodeValue = out;
}
function doAttrs(el) {
  if (el.closest('[data-no-i18n]')) return;
  let map = attrs.get(el);
  for (const a of ATTRS) {
    const cur = el.getAttribute(a);
    if (cur == null) continue;
    map ||= {};
    let rec = map[a];
    if (!rec || (cur !== rec.out && cur !== rec.src)) rec = { src: cur };
    const out = tr(rec.src);
    rec.out = out;
    map[a] = rec;
    if (cur !== out) el.setAttribute(a, out);
  }
  if (map) attrs.set(el, map);
}
function walk(root) {
  if (root.nodeType === 3) return doText(root);
  if (root.nodeType !== 1) return;
  if (root.matches?.('[placeholder],[title]')) doAttrs(root);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    if (n.nodeType === 3) doText(n);
    else if (n.hasAttribute('placeholder') || n.hasAttribute('title')) doAttrs(n);
  }
}

let titleSrc = null;
function doTitle() {
  if (titleSrc == null || (document.title !== tr(titleSrc) && document.title !== titleSrc)) titleSrc = document.title;
  const parts = titleSrc.split(' — ');
  const t = [tr(parts[0]), ...parts.slice(1)].join(' — ');
  if (document.title !== t) document.title = t;
}

let started = false;
export function startTranslator() {
  if (started || typeof document === 'undefined') return;
  started = true;
  document.documentElement.lang = lang;
  walk(document.body);
  new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'characterData') doText(m.target);
      else if (m.type === 'attributes') doAttrs(m.target);
      else m.addedNodes.forEach(walk);
    }
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['placeholder', 'title'] });
  const t = document.querySelector('title');
  if (t) new MutationObserver(doTitle).observe(t, { childList: true, characterData: true, subtree: true });
  doTitle();
}

/** Change de langue : immédiat, mémorisé. */
export function setLang(l) {
  lang = l === 'mg' ? 'mg' : 'fr';
  try { localStorage.setItem(KEY, lang); } catch { /* stockage bloqué */ }
  document.documentElement.lang = lang;
  if (started) { walk(document.body); doTitle(); }
  listeners.forEach((fn) => fn(lang));
}
