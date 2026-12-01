// Constantes métier de RH SERVICE X-CHANGE (Ariary - MGA)

export const APP_NAME = 'RH SERVICE X-CHANGE';
export const APP_VERSION = '1.8.0';

export const DENOMINATIONS = [20000, 10000, 5000, 2000, 1000, 500, 200, 100];
export const DENOM_COLORS = ['#3b82f6', '#14b8a6', '#6366f1', '#a855f7', '#f59e0b', '#94a3b8', '#94a3b8', '#94a3b8'];

export const VIRTUAL_ACCOUNTS = [
  { key: 'mvola', label: 'MVola', color: '#22c55e' },
  { key: 'airtel', label: 'Airtel Money', color: '#ef4444' },
  { key: 'orange', label: 'Orange Money', color: '#ff7900' },
  { key: 'speed', label: 'Speed', color: '#22d3ee' },
  { key: 'deuxtoi', label: '2toi', color: '#a3e635' },
  { key: 'erecharge', label: 'E-Recharge', color: '#c084fc' },
];

export const TX_OPERATORS = ['MVola', 'Orange', 'Airtel', 'Speed', '2toi', 'E-Recharge'];
/** Libellés affichés (le registre stocke la clé courte). */
export const TX_OPERATOR_LABELS = { MVola: 'MVola', Orange: 'Orange Money', Airtel: 'Airtel Money', Speed: 'Speed', '2toi': '2toi', 'E-Recharge': 'E-Recharge' };
export const TX_MAIN_OPERATORS = ['MVola', 'Orange', 'Airtel'];
export const TX_TYPES = ['DÉPÔT', 'Retrait', 'Transfert', 'Crédit', 'Fonds à déduire'];
export const TX_TYPE_LABELS = { 'DÉPÔT': 'Dépôt', Retrait: 'Retrait', Transfert: 'Transfert', 'Crédit': 'Crédit', 'Fonds à déduire': 'Fonds à déduire' };
/** Modalité d'exécution d'une opération. */
export const TX_CONTEXTS = { proximite: 'À proximité', distance: 'À distance' };
/** Types pour lesquels la colonne Frais est grisée / désactivée. */
// Sans frais : Crédit, Fonds à déduire, et le DÉPÔT À PROXIMITÉ (un dépôt à distance a les frais
// d'un transfert, règle du fichier tarifaire).
export const NO_FEE_TYPES = ['Crédit', 'Fonds à déduire'];

export const MARITAL_STATUS = ['Célibataire', 'Marié(e)', 'Divorcé(e)', 'Veuf/Veuve'];

/** Champs obligatoires de la fiche collaborateur : [clé, libellé, type, pleine largeur] */
export const PROFILE_FIELDS = [
  ['nom', 'Nom complet (nom et prénom)', 'text', true],
  ['naissance', 'Date de naissance (JJ-MM-AAAA)', 'date'],
  ['situation', 'Situation familiale', 'marital'],
  ['tel1', 'Numéro de téléphone principal', 'tel'],
  ['tel2', 'Autre numéro de téléphone (secours)', 'tel'],
  ['cin', 'Numéro CIN (XXX XXX XXX XXX)', 'cin'],
  ['cinDate', 'Date de délivrance du CIN (JJ-MM-AAAA)', 'date'],
  ['pere', 'Nom du père', 'text'],
  ['mere', 'Nom de la mère', 'text'],
  ['urgence', 'Numéro à contacter en cas d’urgence', 'tel'],
  ['adresse', 'Adresse exacte', 'text', true],
];

/** Menu latéral, dans l'ordre du cahier des charges. roles : a = admin, c = collaborateur */
export const NAV = [
  { key: 'supervision', label: 'Supervision multi-PDV', icon: 'vault', roles: 'a' },
  { key: 'dashboard', label: 'Tableau de Bord / Synthèse', icon: 'pie', roles: 'ac' },
  { key: 'billetage', label: 'Billetage Espèces', icon: 'money', roles: 'ac' },
  { key: 'virtuels', label: 'Comptes Virtuels', icon: 'phone', roles: 'ac' },
  { key: 'vola', label: 'Vola Any @ Olona', icon: 'users', roles: 'ac' },
  { key: 'deduire', label: 'Fonds à Déduire', icon: 'minus', roles: 'ac', sub: true },
  { key: 'transactions', label: 'Registre des Transactions', icon: 'list', roles: 'ac' },
  { key: 'simulateur', label: 'Simulateur au guichet', icon: 'coins', roles: 'c', sub: true }, // agents uniquement
  { key: 'tarifs', label: 'Tarifs & Commissions', icon: 'coins', roles: 'a', sub: true }, // jamais visible ni accessible pour un agent
  { key: 'messagerie', label: 'Messagerie & Notifications', icon: 'chat', roles: 'ac' },
  { key: 'preuves', label: 'Preuves & Signaux', icon: 'shield', roles: 'ac', sub: true },
  { key: 'entraide', label: 'Entraide inter-PDV', icon: 'users', roles: 'ac', sub: true },
  { key: 'commissions', label: 'Commissions & Dépenses', icon: 'coins', roles: 'ac' },
  { key: 'historique', label: 'Historique des Clôtures', icon: 'clock', roles: 'a' },
  { key: 'erreurs', label: 'Historique des erreurs', icon: 'alert', roles: 'ac', sub: true },
  { key: 'bilan', label: 'Bilan Mensuel', icon: 'cal', roles: 'a' },
  { key: 'admin', label: 'Panneau de Contrôle Admin', icon: 'shield', roles: 'a' },
  { key: 'profil', label: 'Mon profil', icon: 'user', roles: 'ac' },
];

/**
 * v1.3 — Fiche collaborateur :
 *  - le collaborateur ne modifie que ses NUMÉROS DE TÉLÉPHONE ;
 *  - les données administratives et personnelles (identité, CIN, filiation, adresse,
 *    naissance, situation familiale, photo) ne sont modifiables que par l'Administrateur.
 * L'Admin ne touche jamais aux caisses, soldes ni transactions (non-ingérence).
 * Le matricule n'est modifiable par personne.
 */
export const SELF_EDITABLE_FIELDS = ['tel1', 'tel2', 'urgence'];
export const ADMIN_EDITABLE_FIELDS = PROFILE_FIELDS.map(([k]) => k).filter((k) => !SELF_EDITABLE_FIELDS.includes(k));

/** Onglets qui portent sur la journée de caisse sélectionnée. */
export const DAY_PAGES = ['dashboard', 'billetage', 'virtuels', 'vola', 'deduire', 'transactions', 'commissions'];
/** Onglets qui portent sur le point de vente suivi (le sélecteur de PDV y est affiché). */
export const PDV_PAGES = [...DAY_PAGES, 'historique', 'bilan', 'entraide', 'preuves'];

export const DEFAULT_SETTINGS = { nom: 'RH SERVICE X-CHANGE', depart: 0, tol: 500 };
