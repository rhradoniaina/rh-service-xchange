// Plan des pages HTML de l'application (une vue = un fichier .html indépendant).
// Utilisé à la fois par l'application (liens, redirections) et par le script de
// construction (scripts/build.mjs), qui génère un fichier par entrée.

// La page d'installation du compte Administrateur (data-page="setup") n'est PAS listée ici :
// son nom de fichier, difficile à deviner, n'existe que dans scripts/setup.config.mjs, pour
// ne figurer ni dans le code de l'application ni dans aucun lien.

/** clé de page → [fichier, titre de l'onglet du navigateur] */
export const PAGE_FILES = {
  login: ['index.html', 'Connexion'],
  supervision: ['supervision.html', 'Supervision multi-PDV'],
  dashboard: ['tableau-de-bord.html', 'Tableau de bord'],
  billetage: ['billetage.html', 'Billetage espèces'],
  virtuels: ['virtuels.html', 'Comptes virtuels'],
  vola: ['vola-any-olona.html', 'Vola any @ olona'],
  deduire: ['fonds-a-deduire.html', 'Fonds à déduire'],
  transactions: ['transactions.html', 'Registre des transactions'],
  tarifs: ['tarifs.html', 'Tarifs & commissions'],
  simulateur: ['simulateur.html', 'Simulateur au guichet'],
  messagerie: ['messagerie.html', 'Messagerie'],
  preuves: ['preuves.html', 'Preuves & signaux'],
  entraide: ['entraide.html', 'Entraide inter-PDV'],
  commissions: ['commissions.html', 'Commissions & dépenses'],
  historique: ['historique.html', 'Historique des clôtures'],
  erreurs: ['erreurs.html', 'Historique des erreurs'],
  bilan: ['bilan.html', 'Bilan mensuel'],
  admin: ['admin.html', 'Panneau Admin'],
  profil: ['profil.html', 'Mon profil'],
};

/**
 * Version « fichier unique » (APPLICATION/RH-SERVICE-XCHANGE.html, <body data-page="standalone">) :
 * toutes les vues sont dans le même fichier et la page est choisie par l'ancre (#transactions…).
 */
export const isStandalone = () => typeof document !== 'undefined' && document.body?.dataset.page === 'standalone';

/** Fichier d'une page (lien relatif : toutes les pages sont dans le même dossier). */
export const pageHref = (key) => (isStandalone() ? `#${PAGE_FILES[key] ? key : 'login'}` : (PAGE_FILES[key] || PAGE_FILES.login)[0]);

/** Page demandée par l'ancre en version fichier unique (la page d'installation a son ancre secrète). */
export function standalonePage() {
  const h = decodeURIComponent((typeof location !== 'undefined' && location.hash) || '').replace(/^#\/?/, '');
  const setup = document.body.dataset.setup;
  if (setup && h === setup) return 'setup';
  return PAGE_FILES[h] ? h : 'login';
}

/** Page d'arrivée après connexion. */
export const homeOf = (user) => (user?.role === 'admin' ? 'supervision' : 'virtuels');
