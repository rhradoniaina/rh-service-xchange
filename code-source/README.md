# RH SERVICE X-CHANGE

Application de gestion d’un point **Cashpoint Mobile Money & caisse espèces** (Ariary – MGA).

Elle couvre :

- plusieurs points de vente, chacun avec sa caisse et son registre, et l’entraide entre eux ;
- la supervision du gérant en lecture seule (non-ingérence) ;
- les comptes collaborateurs ;
- le pointage START / FINISH ;
- la caisse matin / soir ;
- le registre des transactions ;
- la messagerie interne (pièces jointes, captures collées) ;
- le rapport de clôture imprimable ;
- les tarifs Mobile Money, le barème des commissions et les preuves inter-agents ;
- l’historique et le bilan mensuel.

**Version 1.7.0** — React 19.

Deux façons de l’utiliser :

- **seul sur un navigateur** : pages ouvertes en `file://`, données dans le navigateur ;
- **en base partagée** : serveur Python local sur `http://localhost:8001/`, données dans `data/db_rh_service.json`, communes à tous les navigateurs du poste.

Aucune donnée ne quitte l’ordinateur.

> Ce fichier décrit le **code source**. Pour utiliser l’application, ouvrez `index.html` à la racine
> du dossier livré. Le guide d’utilisation est dans `docs/GUIDE-UTILISATEUR.md`, à la racine.

---

## Organisation du dossier livré

Depuis la v1.3, chaque vue est un **fichier HTML indépendant**. Tous chargent le même code partagé, `assets/rhx.js` et `assets/rhx.css`, et communiquent par la session de l’onglet (sessionStorage), Web Storage et IndexedDB.

```text
rh-service-xchange/
├── index.html                    ← ENTRÉE : connexion + inscription des collaborateurs
├── sys-admin-setup-rh789.html    installation du compte gérant (nom masqué, une seule fois)
├── virtuels.html                 Comptes virtuels — arrivée du collaborateur (avec START / FINISH)
├── supervision.html              Supervision multi-PDV — arrivée du gérant
├── tableau-de-bord.html  billetage.html  vola-any-olona.html  fonds-a-deduire.html
├── transactions.html  simulateur.html (agents)  tarifs.html (gérant)  commissions.html  historique.html  bilan.html
├── messagerie.html  preuves.html  entraide.html  admin.html  profil.html
├── assets/                       rhx.js, rhx.css, favicon (à garder à côté des pages)
├── media/                        billets d’Ariary (billets/100AR.jfif … 20000AR.jfif) et logos (logos/)
├── APPLICATION/RH-SERVICE-XCHANGE.html  l’application entière en UN fichier (vues par ancre #transactions…)
├── DEMARRER-SERVEUR.bat          lance le serveur local (base partagée) sur http://localhost:8001/
├── serveur/rhx_server.py         serveur Python (bibliothèque standard uniquement)
├── data/                         base partagée db_rh_service.json + journal (créés au 1er démarrage)
├── LISEZ-MOI.txt  CHANGELOG.md  LICENSE
├── docs/                         guide d’utilisation
├── version-serveur/              mêmes pages, à héberger (installable, hors ligne)
└── code-source/                  ce projet (pour un développeur)
```

Navigation et accès :

- Sans session, toute page renvoie vers `index.html`.
- Après connexion, le gérant arrive sur `supervision.html` et le collaborateur sur `virtuels.html`.
- Une page interdite au rôle de l’utilisateur le renvoie vers sa page d’accueil.
- La page d’installation est désactivée dès qu’un compte Administrateur existe.

## Mise en service

### Poste unique au point de vente (recommandé)

1. Copiez le dossier `rh-service-xchange` **complet** sur l’ordinateur de la caisse, par exemple `C:\RHX\`. Les pages ont besoin du dossier `assets`.
2. **Le gérant**, une seule fois : il ouvre `sys-admin-setup-rh789.html` avec Chrome ou Edge et crée son compte.
3. Tout le monde ouvre ensuite `index.html` (créez un raccourci sur le bureau).

Les données sont enregistrées dans le navigateur de ce poste. Utilisez toujours **le même dossier, au même emplacement, avec le même navigateur**.

### Base partagée — serveur local (recommandé à partir de la 1.6)

1. Installez Python 3 (python.org, case « Add python.exe to PATH ») une seule fois.
2. Double-cliquez **`DEMARRER-SERVEUR.bat`**. Laissez la fenêtre noire ouverte : elle est le serveur. Le navigateur s’ouvre sur `http://localhost:8001/index.html`.
3. **Premier démarrage :** ouvrez d’abord le navigateur qui contient déjà vos données (celui utilisé jusqu’ici). Elles sont importées automatiquement dans `data/db_rh_service.json`. Les autres navigateurs les voient ensuite.

Fonctionnement :

| Point | Détail |
|---|---|
| Écriture | Chaque modification part aussitôt dans `POST /api/ops`. Elle est aussi gardée dans le navigateur (file d’envoi `rhx_outbox_v1`, journal WAL, IndexedDB) : c’est la copie de secours. |
| Serveur arrêté | L’application continue sur la copie locale. L’en-tête indique « Serveur injoignable — N en attente (copie locale) ». Au retour du serveur, la file est renvoyée dans l’ordre. Une entrée du journal écrite entre-temps par un autre navigateur est re-chaînée automatiquement. |
| Synchronisation | `GET /api/changes?since=rév.` toutes les 2,5 s. Un autre navigateur ouvert se met à jour sans rechargement. |
| Disque | Chaque lot est ajouté au fichier `data/db_rh_service.journal` et forcé sur le disque (`fsync`) avant la réponse. Un instantané atomique (`db_rh_service.json`) est refait toutes les 400 écritures. Au démarrage, une dernière ligne coupée par une panne est ignorée. |
| Intégrité | Le serveur refuse (409) une entrée de journal mal chaînée, ainsi que toute modification d’une journée scellée ou d’une transaction de cette journée. |
| Sessions | Les comptes, la caisse et le registre sont communs. La **connexion**, elle, reste propre à chaque onglet : chacun se connecte avec son numéro et son mot de passe. |
| Réseau | Par défaut le serveur n’écoute que l’ordinateur lui-même (`127.0.0.1`). `--host 0.0.0.0` ouvre l’accès au réseau local : à réserver à un réseau de confiance, sans HTTPS. |

API :

| Méthode | Chemin | Rôle |
|---|---|---|
| GET | `/api/health` | version, identifiant de la base, révision, base vide ? |
| GET | `/api/db` (`?files=1`) | base complète (avec pièces jointes) |
| GET | `/api/changes?since=N&client=ID` | modifications depuis la révision N |
| GET | `/api/audit?date=AAAA-MM-JJ` | journal d’activité (`audit_trail`), en lecture seule |
| GET | `/api/ledger/last` | dernière entrée du journal chaîné |
| POST | `/api/ops` (alias `/api/db`) | lot d’écritures `[{store, value}]` ou `[{store, key, del:true}]` |
| POST | `/api/files` · GET `/api/files/<id>` | pièces jointes (empreinte SHA-256) |
| POST | `/api/import` | import initial des données d’un navigateur (`merge`) |

Options : `py -3 serveur\rhx_server.py --port 8001 --host 127.0.0.1 --data <dossier> --www <dossier> --open`. Les dossiers `data/`, `serveur/` et `code-source/` ne sont jamais servis.

### Hébergement (`version-serveur/`)

Copiez le contenu de `version-serveur/` sur un serveur web statique (Apache, Nginx, IIS, hébergement mutualisé), de préférence en **HTTPS**. Les navigateurs proposent alors d’**installer l’application** (icône sur le bureau ou l’écran d’accueil), et toutes les pages s’ouvrent même sans connexion internet : le service worker les met en cache. Chaque appareil garde ses propres données (voir « Limites »).

## Développement

Prérequis : **Node.js 20+**. Toutes les commandes se lancent dans `code-source/`. La seule dépendance de construction est **esbuild**.

```bash
npm install
npm run dev           # pages + reconstruction automatique : http://localhost:5173/index.html
npm test              # tests automatiques (node:test)
npm run build:local   # pages HTML + assets/ → ../ (dossier livré, double-clic)
npm run build         # version serveur → ../version-serveur/ (PWA, hors ligne)
npm run build:all     # les deux
npm run tarifs        # data/Tarifs_Mobile_Money_Madagascar_RH_Service.xlsx → src/data/tarifs.json
```

| Fichier | Rôle |
|---|---|
| `src/pages.config.js` | Plan des pages : clé → fichier HTML et titre ; page d’arrivée de chaque rôle |
| `scripts/setup.config.mjs` | Nom du fichier d’installation, absent du code de l’application et de tout lien |
| `scripts/build.mjs` | Génère un fichier `.html` par page (`<body data-page="…">`), `assets/rhx.js`, `assets/rhx.css` ; avec `--server`, ajoute le manifeste et le service worker |

Pour publier une nouvelle version :

1. Incrémentez `APP_VERSION` dans `src/constants.js`. Elle sert aussi de clé de cache au service worker et de paramètre `?v=` des fichiers partagés.
2. Incrémentez `version` dans `package.json`.
3. Lancez `npm run build:all`.

## Architecture

```text
src/
├── main.jsx                 point d’entrée, enregistrement du service worker
├── App.jsx                  redirections entre pages HTML, écrans d’accès, filet d’erreurs
├── pages.config.js          plan des pages HTML (clé → fichier), page d’arrivée par rôle
├── constants.js             version, coupures, opérateurs, types, menu
├── components/
│   ├── ui/                  Icon, MoneyInput, ConfirmButton, FormBlock, ErrorBoundary, Toast
│   ├── layout/              Sidebar, Topbar (indicateur de sauvegarde)
│   ├── formulaires/         ProfileForm (fiche + masques de saisie)
│   ├── billetage/           BilletageGrid
│   ├── caisse/              DayGuard (verrouillage, ClosedBar + notes de correction), SideToggle, FundsTable (colonne Preuve)
│   ├── pointage/            PunchPanel (START / FINISH)
│   ├── registres/           TransactionTable (service de grille, frais/commission auto ou manuels)
│   ├── messagerie/          Conversation (messages définitifs)
│   └── tableaux/            Charts, ClosingReport (rapport A4)
├── data/tarifs.json         grille officielle importée (générée par npm run tarifs)
├── pages/                   Supervision, Auth, Dashboard, Caisse (matin/soir), Transactions, Tarifs,
│                            Messagerie, Preuves, Entraide, Commissions, Historique, Bilan, Admin, Profil
├── store/                   AppStore (état + sauvegarde instantanée), AuthStore, UIStore, selectors
├── services/                db (IndexedDB), persistence (anti-coupure), ledger (journal inaltérable),
│                            calc (règles de caisse), files (CSV / JSON), xlsx (lecteur Excel),
│                            tarifs (grilles par tranche), commissions (barème), proofs (preuves),
│                            seal (scellement SHA-256 des clôtures)
├── utils/                   format (Ariary, dates), validation (CIN, dates, téléphones), crypto
└── styles/app.css           thème sombre, responsive, impression
```

### Application Windows (setup.exe)

```
npm run build:windows      # → ../SETUP/RH-SERVICE-XCHANGE-Setup-<version>.exe
npm run test:server-go     # tests du serveur (tests/server.test.js) sur le serveur Go
```

Prérequis de construction : Node 20+ et Go 1.22+ (aucune dépendance Go externe, compilation croisée depuis Windows, Linux ou macOS).

| Fichier | Rôle |
|---|---|
| `desktop/rhx/db.go`, `http.go` | serveur local et base partagée (portage de `serveur/rhx_server.py`) ; JSON conservé octet pour octet (chaîne SHA-256) |
| `desktop/rhx/install.go`, `winsys_windows.go` | configuration, instance unique, arrêt, raccourcis, registre (HKCU), dialogues Windows |
| `desktop/cmd/app` | `RH-SERVICE-XCHANGE.exe` : lanceur + serveur, sans console (`--stop`, `--uninstall`, `--no-open`) |
| `desktop/cmd/setup` | `setup.exe` : application embarquée, installation par utilisateur, reprise d'une ancienne base |
| `desktop/tools/mkres` | icône `.ico` et ressources Windows (icône, manifeste, version) au format `.syso` |
| `desktop/assets/icon-*.png` | logo rendu aux tailles Windows (16 à 256 px) |

### Nouveautés de la version 1.7 — compte du matin, VÉRIFIER, registre 9 colonnes

| Module | Rôle |
|---|---|
| `src/services/morning.js` | état du compte du matin relu dans le journal (`dispatch`, `morning` : validate / signal / unlock-request / unlock, `check`), comparaison dispatché / compté, instantané VÉRIFIER |
| `src/components/caisse/MorningPanel.jsx` | panneau agent (Reprendre hier soir, SIGNALER, VALIDER, demande de déverrouillage) et bandeau compact |
| `src/components/admin/MorningDispatch.jsx` | dispatch du gérant et suivi par PDV, déverrouillage |
| `src/components/caisse/CheckPanel.jsx` | bouton VÉRIFIER (contrôle intermédiaire sans clôture) |
| `src/store/AppStore.jsx` `updateDay` | refuse toute modification du côté Matin d’un compte validé et verrouillé |
| `src/services/tarifs.js` `cleanLabel` | libellés sans syntaxe USSD (import et grilles déjà enregistrées) |
| `src/services/simulateur.js` `solveEnvelope` | capital tout inclus : solution exacte M + F = capital en priorité |
| `src/services/calc.js` `ecartLabel`, `txTotals` | écart résiduel (LE COMPTE EST BON / TSY AMPY / Miohatra), frais opérateur à distance isolés (`fOp`) |
| `src/services/tarifs.js` `serviceKey`, `resolveKey` | clés canoniques de la grille ; anciennes clés USSD reconnues sans réécrire les transactions scellées |
| `src/brand.js`, `public/media/logos/rhservice-xchange-logo.svg` | logo officiel (exports ZIP, documents) |
| `src/components/ui/LegalModal.jsx` | Mentions légales & CGU |
| `src/services/session.js` | connexion mémorisée 15 jours (localStorage), invalidée par déconnexion, changement de mot de passe ou désactivation |

### Nouveautés de la version 1.6 — base partagée, registre 11 colonnes, audit, fichier unique

| Module | Rôle |
|---|---|
| `serveur/rhx_server.py` | serveur HTTP + API, journal disque, instantané atomique, règles d’intégrité, `/api/audit` |
| `src/services/persistence.js` | mode partagé : détection du serveur, file d’envoi, sondage 2,5 s, import initial, re-chaînage du journal |
| `src/services/registre.js` | cibles par opérateur / type, frais automatiques selon la modalité |
| `src/services/commissions.js` `autofillTx` | frais automatiques, commission du barème (manuelle si modifiée) |
| `src/services/activity.js` | journal d’activité : regroupement des frappes, mise de côté avant fermeture, export CSV |
| `src/components/admin/ActivityJournal.jsx` | vue Admin du journal |
| `scripts/build.mjs` `writeStandalone` | `APPLICATION/RH-SERVICE-XCHANGE.html` (JS, CSS et médias intégrés ; vues par ancre) |

Transaction (`normTx`) : nouveaux champs `num` (numéro), `ctx` (`proximite` | `distance`) et `rem` (remarque). `ref` porte désormais la référence de transaction (Trans ID). Le sceau v3 inclut ces champs.

### Nouveautés de la version 1.5 — billets, logos, bilingue, enveloppe fixe

| Fichier | Statut | Rôle |
|---|---|---|
| `public/media/billets/*.jfif`, `public/media/logos/*` | ajoutés | Billets d’Ariary (100 à 20 000 Ar), logos MVola, Orange Money, Airtel Money, logo de l’application |
| `src/media.js` | ajouté | Chemins des médias (copiés dans `media/` par le build, mis en cache hors ligne) |
| `src/components/billetage/BilletageGrid.jsx` | réécrit | Comptage visuel : image du billet, boutons − / +, sous-totaux, total en caisse |
| `src/i18n/index.js`, `src/i18n/mg.js`, `src/components/ui/LangSwitch.jsx` | ajoutés | Interface FR / MG : traducteur à l’affichage, dictionnaire de 600 entrées et modèles variables |
| `src/services/simulateur.js` (`solveEnvelope`), `SimulateurGuichet.jsx` | modifiés | Modes « enveloppe fixe » et « solde disponible à débiter » |

**Billetage.** Chaque coupure s’affiche avec l’image officielle du billet. On saisit le nombre au clavier ou avec les boutons − / +. Le sous-total, le nombre de billets et le total en caisse se calculent à chaque saisie, et chaque saisie est enregistrée aussitôt.

**Bilingue.** Le sélecteur `[ FR | MG ]` est placé dans l’en-tête, sur l’écran de connexion et dans la console. Le choix est gardé dans `localStorage` (`rhx_lang`).

- L’application reste écrite en français. En malagasy, chaque texte affiché est remplacé à la volée par sa traduction, y compris les textes qui apparaissent ensuite : résultats du simulateur, notifications, messages d’état.
- Les dates sont traduites (jours et mois).
- Les contenus saisis ne sont jamais traduits : noms, messages, montants.
- Pour corriger une traduction, modifiez `src/i18n/mg.js`. La clé est le texte français exact, la valeur sa traduction.

**Simulateur — mode de calcul :**

- *Montant exact* (ou capital net visé pour Maka Tsy Banga) : comme auparavant.
- *Enveloppe fixe (tout déduire)* : le client remet une somme fixe. Le simulateur cherche le **plus grand montant** dont le coût total (montant + frais, ou net + retrait + transfert) tient dans cette somme, et affiche la monnaie à rendre. Le calcul est exact : chaque tranche est examinée en son intérieur et à sa borne haute (règle « à distance »). Les tests le vérifient contre une recherche exhaustive.
- *Retrait* : « Espèces nettes souhaitées » donne le montant à débiter, frais compris ; « Solde disponible à débiter » donne les espèces maximales à remettre et le reste sur le compte.

### Nouveautés de la version 1.4 — simulateur au guichet, PDV verrouillé, export ZIP

| Fichier | Statut | Rôle |
|---|---|---|
| `src/services/simulateur.js` | ajouté | Règles du fichier : proximité, distance (× 2 / borne haute), Maka Tsy Banga, Appli −50 % |
| `src/components/simulateur/SimulateurGuichet.jsx`, `src/pages/SimulateurPage.jsx` | ajoutés | Simulateur **réservé aux agents** : page `simulateur.html` (menu agent), tableau de bord, registre ; injection au registre |
| `src/services/zip.js`, `src/services/exportZip.js`, `src/components/export/ExportZipCard.jsx` | ajoutés | Archive .zip (CRC-32, deflate) : export global (admin) ou personnel (agent) |
| `src/pages/SystemConsole.jsx` | ajouté | Console de la page secrète, après authentification Administrateur |
| `src/services/tarifs.js`, `src/services/xlsx.js` | modifiés | Colonnes calculées non importées, formules lues, colonnes de référence repérées |
| `PunchPanel`, `App.jsx`, `constants.js`, `AuthStore`, `AdminPage`, `TarifsPage`, `TransactionTable`, `calc.js` | modifiés | PDV déclaré au START, Tarifs réservé à l’Admin, restauration depuis un .zip, origine « simulateur » des opérations |
| `data/Tarifs_Mobile_Money_Madagascar_RH_Service.xlsx`, `src/data/tarifs.json` | remplacés | Nouvelle grille officielle |

**Grille tarifaire.** `npm run tarifs` importe le fichier `Tarifs_Mobile_Money_Madagascar_RH_Service.xlsx`.

- Ses colonnes « Transfert à Distance… » et « Maka Tsy Banga… » sont des **formules sans valeur enregistrée** (fichier non recalculé par Excel). Elles ne sont donc pas importées : le simulateur les recalcule.
- Les colonnes de référence sont repérées d’après les intitulés et correspondent à celles des formules : MVola C et F, Orange D (ou E pour l’Appli) et C, Airtel E et G.
- Trois minimums « 5 001 » au lieu de « 50 001 » sont corrigés et signalés : MVola ligne 10, Orange ligne 10, Airtel ligne 12.
- La feuille « Bornes Hautes (Simulateur) » sert de référence aux tests.

**Simulateur au guichet** (`simulate()`) :

| Opération | À proximité | À distance |
|---|---|---|
| Dépôt | 0 Ar | transfert × 2 ; borne haute : transfert (tranche) + transfert (tranche suivante) |
| Retrait | grille (cash point, DAB, abonné, non-abonné) | — (toujours au guichet) |
| Transfert | grille du service choisi | × 2 ; borne haute : tranche + tranche suivante |
| Maka Tsy Banga | capital envoyé = net + retrait ; frais = transfert + retrait | frais = transfert × 2 (ou tranche + suivante sur borne) + retrait |

Sur la dernière tranche, la borne haute vaut × 2, comme dans le fichier. Pour Airtel, si le retrait n’existe pas pour la tranche, seul le transfert est compté (formule `SI(ESTNUM(G); K+G; K)`).

**Injection au registre.** Le bouton « Injecter dans le registre » ajoute l’opération à la caisse du PDV de l’agent, avec l’origine « Simulateur : … » et les frais conservés tels quels (non recalculés par la grille). Seul l’agent en service peut injecter, et uniquement dans une journée ouverte. Les espèces perçues valent montant + frais. Correspondances dans le registre :

- dépôt à proximité : DÉPÔT, frais 0 ;
- dépôt à distance : Transfert depuis le compte de l’agent, avec ses frais ;
- Maka Tsy Banga : Transfert, montant = capital envoyé, frais = frais de transfert.

**PDV verrouillé.** Au START, l’agent choisit son point de vente, puis confirme. Le choix, écrit dans le journal inaltérable, ne peut plus être modifié pendant le shift. L’agent n’a pas de sélecteur de PDV : toutes ses pages portent sur le PDV de son shift.

**Accès.** « Tarifs & Commissions » (`tarifs.html`) n’apparaît que dans le menu de l’Administrateur. Un agent qui ouvre la page directement est renvoyé vers `tableau-de-bord.html` avec le message « Accès refusé ». Le simulateur des agents ne montre jamais les règles du barème : il affiche seulement la commission calculée.

**Page secrète.** `sys-admin-setup-rh789.html` sert à l’installation tant qu’aucun Administrateur n’existe. Ensuite, elle demande l’**authentification Administrateur**, refuse les agents, puis ouvre la console système : état, intégrité, export ZIP global.

**Export ZIP.**

- **Administrateur** : `registres/transactions.csv`, `shifts/pointages.csv`, `caisse/etats-de-caisse.csv`, `caisse/billetage-et-soldes.csv`, `grilles/tarifs-*.csv`, `grilles/grille-tarifaire.json`, `grilles/bareme-commissions.csv`, `entraide/`, `preuves/`, `structure/`, `journal/` et `sauvegarde/sauvegarde-complete.json`.
- **Agent** : uniquement ses transactions, ses shifts et l’état de caisse de ses journées, sans grilles ni barème.

La restauration (Panneau Admin) accepte directement le `.zip`.

### Nouveautés de la version 1.3 — pages séparées, fiche, messagerie

| Fichier | Statut | Rôle |
|---|---|---|
| `src/pages.config.js`, `scripts/build.mjs`, `scripts/setup.config.mjs` | ajoutés | Pages HTML séparées, build multi-pages, page d’installation masquée |
| `src/store/UIStore.jsx` | réécrit | Page courante lue dans `<body data-page>` ; date, côté et brouillons gardés dans sessionStorage d’une page à l’autre |
| `src/App.jsx` | modifié | Redirections : connexion, accueil selon le rôle, page interdite, installation déjà faite |
| `src/services/matricule.js` | ajouté | Matricule `MAT-AAAA-NNNN` automatique ; attribution aux comptes antérieurs |
| `src/components/formulaires/PhotoField.jsx` | ajouté | Photo obligatoire : fichier ou caméra, recadrée et réduite à 320 px |
| `src/utils/image.js` | ajouté | Réduction d’images, data URL, tailles |
| `src/components/messagerie/Conversation.jsx` | réécrit | Pièces jointes, Ctrl+V, glisser-déposer, contrôle d’intégrité à l’affichage |
| `src/pages/MessageriePage.jsx`, `src/store/selectors.js` | réécrits | Conversations gérant ⇄ collaborateur, collaborateur ⇄ collaborateur (privées), annonces |
| `src/services/db.js`, `persistence.js` | modifiés | IndexedDB v3 : magasin `files` (pièces jointes, lues à la demande) |
| `AuthStore`, `AuthPage`, `ProfilPage`, `AdminPage`, `constants.js` | modifiés | Inscription avec photo et matricule ; identité modifiable par l’Admin seul, téléphones par le collaborateur |

**Pages séparées.** Chaque fichier `.html` déclare sa vue (`<body data-page="transactions">`) et charge `assets/rhx.js`. La session (`rhx_session`), le PDV suivi, la date de session, le côté matin / soir et les brouillons de preuve sont gardés dans `sessionStorage`. Ils passent donc d’une page à l’autre dans le même onglet. Les données restent dans IndexedDB, partagée par toutes les pages.

**Page d’installation masquée.** La création du compte gérant n’est plus sur `index.html`. Elle se trouve sur `sys-admin-setup-rh789.html`, dont le nom n’apparaît ni dans le code de l’application ni dans aucun lien. Dès qu’un Administrateur existe, la page n’autorise plus rien. Le nom se change dans `scripts/setup.config.mjs`. **Limite :** un nom difficile à deviner n’est pas une protection forte, puisque quiconque parcourt le dossier voit le fichier. La vraie garantie, c’est que la page est inutilisable une fois le gérant installé. Le gérant doit donc l’utiliser avant de laisser le poste aux collaborateurs.

**Fiche collaborateur.** À l’inscription, la photo est obligatoire et le matricule est attribué automatiquement : `MAT-2026-0001`, `MAT-2026-0002`… Il est unique, définitif et non modifiable. Ensuite, le collaborateur ne modifie plus que ses **numéros de téléphone** : principal, secours et urgence. Les autres champs, cadenassés, sont modifiés par l’Administrateur seul : identité, CIN, filiation, adresse, naissance, situation familiale et photo. La non-ingérence demeure : l’Administrateur ne touche jamais aux caisses, soldes ou transactions.

**Messagerie.** Trois types de conversations :

- gérant ⇄ collaborateur ;
- collaborateur ⇄ collaborateur, privées : le gérant ne les voit pas ;
- annonces du gérant à tous.

Un message peut porter jusqu’à 6 pièces jointes de 5 Mo maximum chacune : fichiers, captures collées avec Ctrl+V, glisser-déposer. Une image de plus de 1,5 Mo est réduite à 1920 px. Chaque pièce jointe est enregistrée dans le magasin `files` sous son empreinte SHA-256, **avant** le message qui la cite. Le message, lui, est une entrée du journal chaîné : il n’est ni modifiable ni supprimable. À l’affichage, l’empreinte de chaque fichier est recalculée et une pièce altérée est signalée. Le Panneau Admin vérifie toutes les pièces jointes en un clic.

### Nouveautés de la version 1.2 — multi-points de vente

| Fichier | Statut | Rôle |
|---|---|---|
| `src/pages/SupervisionPage.jsx` | ajouté | Vue globale de tous les PDV pour l’Admin, en lecture seule |
| `src/pages/EntraidePage.jsx` | ajouté | Entraide inter-PDV : émission, confirmation, registre entrées / sorties, soldes nets, CSV |
| `src/services/db.js` | modifié | Base IndexedDB v2 : journées clées `PDV|date`, migration automatique |
| `src/services/persistence.js` | modifié | Miroir localStorage et WAL compatibles avec les versions précédentes |
| `src/services/calc.js` | modifié | `pointDeVenteId`, `dayId()`, entraide dans le compte du soir (figée à la clôture) |
| `src/services/proofs.js` | modifié | Preuve `entraide` entre deux PDV, droits par affectation, `entraideByDate()`, `entraideBalances()` |
| `src/services/seal.js` | modifié | Sceau v2 (PDV + entraide), les sceaux v1.1 restent vérifiables |
| `src/store/AppStore.jsx` | modifié | Toutes les données rangées par PDV, vue du PDV suivi, liste des PDV, affectations |
| `src/store/AuthStore.jsx` | modifié | Admin en lecture seule, saisie liée au PDV du START |
| `Topbar`, `PunchPanel`, `DayGuard`, `CommissionsPage`, `ClosingReport`, `AdminPage`, `HistoriquePage`, `PreuvesPage`, `Sidebar` | modifiés | Sélecteur de PDV, START par PDV, observations Admin, gestion des PDV, plus de suppression ni de modification par l’Admin |

**Multi-PDV.** Chaque journée, transaction, pointage (START), message, preuve, sceau et note porte un `pointDeVenteId`. La clé d’une journée devient `PDV-02|2026-11-29`. `AppStore` range tout par PDV (`daysBy`, `txBy`, `calcBy`, `sealsBy`). Il expose aux pages la vue du PDV suivi sous les mêmes noms qu’avant (`days`, `calc`, `txByDate`…), ce qui laisse les écrans de caisse inchangés. Le PDV suivi est propre à chaque onglet. À l’ouverture, une base 1.0 / 1.1 est migrée : toutes ses journées passent au PDV-01, sans autre changement.

**Non-ingérence.** `AuthStore.canEditDay()` renvoie toujours `false` pour l’Admin. Un collaborateur ne modifie que la journée du jour, sur le PDV où il a pointé START et auquel il est affecté. L’Admin :

- ne crée, ne valide et ne clôture aucune caisse ;
- ne modifie aucune fiche et ne supprime aucune journée ;
- ne peut pas émettre d’entraide (refusée par le moteur, pas seulement masquée dans l’écran) ;
- ne passe pas par la restauration pour écraser une saisie : elle n’ajoute que ce qui manque.

Il garde la supervision : vue globale, validation ou rejet des preuves et entraides, observations sans montant, messagerie, comptes d’accès, tarifs et structure des PDV.

**Entraide inter-PDV.** Un mouvement est une preuve `entraide` du journal chaîné (`fromPdv`, `toPdv`, nature, montant, agents, horodatage). Son cycle de vie :

```text
agent du PDV émetteur ──émet──► en attente ──(agent du PDV récepteur)──► confirmée / contestée ──(Admin)──► validée / rejetée
```

Compte du soir : émetteur + montant, sauf en cas de rejet ; récepteur − montant, sauf en cas de contestation ou de rejet. Le bénéfice de chaque PDV reste juste : l’argent prêté reste une créance, et l’argent reçu ne compte pas comme un gain. À la clôture, les montants sont figés dans la journée et couverts par le sceau.

### Nouveautés de la version 1.1

| Fichier | Statut | Rôle |
|---|---|---|
| `src/services/xlsx.js` | ajouté | Lecteur .xlsx sans dépendance (zip + `DecompressionStream`), navigateur et Node |
| `src/services/tarifs.js` | ajouté | Construction des grilles, contrôle de continuité des tranches, `feeFor()` |
| `src/services/commissions.js` | ajouté | Barème modulaire, règle la plus précise, `autofillTx()` |
| `src/services/proofs.js` | ajouté | Circuit des preuves, états, droits, `reduceProofs()` |
| `src/services/seal.js` | ajouté | Empreinte SHA-256 d’une journée clôturée et vérification |
| `src/data/tarifs.json` | ajouté | Grille officielle intégrée à l’application |
| `scripts/import-tarifs.mjs` | ajouté | Conversion du fichier Excel en `tarifs.json` |
| `src/pages/TarifsPage.jsx` | ajouté | Simulateur, barème, grilles, import d’un nouveau fichier |
| `src/pages/PreuvesPage.jsx` | ajouté | Émission, confirmation, supervision, bon imprimable |
| `TransactionTable`, `TransactionsPage` | modifiés | Pré-remplissage frais / commission, saisie manuelle conservée, bouton ↺ |
| `AppStore`, `CommissionsPage`, `DayGuard`, `HistoriquePage`, `AdminPage`, `ClosingReport`, `CaissePages`, `FundsTable`, `calc.js` | modifiés | Scellement, irréversibilité, corrections, preuves sur les lignes de fonds |

**Moteur tarifaire.** `npm run tarifs` lit `data/tarifs_mobile_money_madagascar.xlsx`. Chaque feuille donne un opérateur, chaque colonne un service, rattaché à un type (DÉPÔT, Retrait, Transfert, Crédit). Chaque ligne donne une tranche Min–Max ; « - » signifie service non disponible. Les tranches doivent se suivre : un minimum incohérent est corrigé et signalé. Le fichier livré en contient deux, à Orange ligne 9 et à Airtel ligne 21. Dans le registre, le choix de l’opérateur, du type et du montant renseigne le service et les frais. Les frais restent à 0 et grisés pour DÉPÔT et Crédit. Une valeur saisie à la main est conservée (« manuel ») et le bouton ↺ revient au calcul automatique. Le gérant peut importer une nouvelle grille depuis la page Tarifs, sans recompiler.

**Commissions.** Le fichier ne contient que les frais payés par le client, pas les commissions versées à l’agent. Elles se règlent donc dans un barème, par opérateur × type × service (« * » = tous). Trois modes sont proposés : montant fixe, % du montant ou % des frais, avec plancher et plafond. La règle la plus précise s’applique. Sans règle, la commission vaut 0. Commission du jour = Σ Frais + Σ Commissions, détaillée par opérateur.

**Preuves.** Les preuves sont des entrées `proof` du journal chaîné, ajoutées sans jamais être modifiées ni supprimées. Leur état est recalculé à partir de ces entrées :

```text
émise ──(destinataire)──► confirmée ──┐
  │  └─(destinataire)──► contestée ───┼──(Admin)──► validée / rejetée
  └─ vers un tiers ─► à superviser ───┘
```

Une action non autorisée (mauvais acteur ou mauvais état) est ignorée. Une preuve peut être émise depuis une ligne de fonds (Fonds à déduire, Vola any @ olona) ou depuis la page Preuves. À la validation du bénéfice, chaque ligne de fonds du soir encore sans preuve déclenche un signal automatique vers le gérant.

**Irréversibilité.** À la clôture, l’empreinte SHA-256 de la journée et de ses transactions est enregistrée dans le journal (`seal`). La journée ne peut plus être rouverte, modifiée ni supprimée : le magasin refuse toute écriture et l’import d’une sauvegarde l’ignore. Une erreur constatée après coup fait l’objet d’une note de correction de l’Admin (`correction`), qui s’ajoute à la journée et figure dans le rapport de clôture. Le Panneau Admin recalcule les empreintes et signale toute journée modifiée en base. Les journées clôturées en 1.0, sans empreinte, sont signalées « non vérifiables ».

### Règles de calcul (`src/services/calc.js`)

```text
Total 1            = Σ soldes virtuels (MVola, Airtel Money, Orange Money, Speed, 2toi, E-Recharge)
                     + Σ billetage (20 000 … 100 Ar)
Compte total       = Total 1 − Fonds à déduire (Volan’olona aty amiko)
                             + Vola any @ olona (Volako any amin’olona)
BÉNÉFICE           = Compte total soir − Compte total matin
Commission du jour = Σ frais + Σ commissions du registre (+ bonus hors registre)
Écart de contrôle  = Bénéfice + retrait gérant − (Commission du jour − Dépenses)
```

Les frais sont forcés à 0 pour les types **DÉPÔT** et **Crédit**.

### Sauvegarde anti-coupure (`src/services/persistence.js`)

À chaque frappe ou clic :

1. La modification est écrite de façon **synchrone** dans un journal de reprise (`localStorage`).
2. Elle est validée dans **IndexedDB**, en transaction `durability: "strict"`.
3. Elle est retirée du journal de reprise.

Après une coupure, le journal de reprise est rejoué au démarrage suivant.

Autres protections :

- **Délais de sécurité :** si IndexedDB ne répond pas, l’application bascule sur un stockage de secours au lieu de rester bloquée.
- **Stockage persistant :** l’application le demande au navigateur, pour éviter un nettoyage automatique des données.
- **Plusieurs onglets :** les onglets ouverts se synchronisent entre eux (`BroadcastChannel`).

### Sécurité

- **Aucune sortie réseau :** une politique de sécurité de contenu (CSP) interdit toute connexion vers l’extérieur.
- **Mots de passe :** hachés en **PBKDF2-SHA256** (150 000 itérations, sel aléatoire).
- **Connexion :** bloquée 30 s après 5 échecs.
- **Journal inaltérable (`src/services/ledger.js`) :** pointages, messages, accusés de lecture et actions d’administration sont chaînés par **SHA-256**. Toute altération hors de l’application est signalée dans le Panneau Admin.
- **Rôles :** contrôlés à chaque action.
  - Un collaborateur ne saisit que la journée du jour, entre son START et son FINISH.
  - Il ne modifie que ses propres transactions.
  - Les champs d’identité de sa fiche lui sont fermés.

### Limites

- **Un appareil = une base de données.** Le gérant et les collaborateurs doivent travailler sur le même poste pour partager les données, y compris entre points de vente. Le partage entre plusieurs appareils demande un serveur de synchronisation. Toutes les écritures passent par `persistence.js`, qui est le point d’ancrage prévu pour cela.
- **Horloge :** les heures de pointage proviennent de l’horloge de l’appareil.
- **Protection :** le journal détecte une falsification, il ne l’empêche pas.
- **Sauvegardes :** à faire régulièrement (Panneau Admin → Sauvegarde) sur un support externe.

## Tests

`npm test` lance 70 tests sur :

- les calculs de caisse, les frais selon le type, le retrait gérant et l’épargne ;
- la reprise des données de l’ancienne application ;
- les formats de la fiche, le hachage des mots de passe, le journal inaltérable ;
- la lecture du vrai fichier Excel et la correction de ses deux anomalies ;
- les frais par tranche, « non disponible », hors grille ;
- le barème (précision des règles, plancher, plafond) et le pré-remplissage du registre ;
- le circuit des preuves et le refus des actions non autorisées ;
- la détection d’une journée clôturée modifiée après scellement ;
- la migration des données 1.0 / 1.1 vers le PDV-01 ;
- l’entraide inter-PDV : droits de chaque agent, refus d’une émission par l’Admin, effet sur les caisses, gel à la clôture, soldes nets ;
- la compatibilité des sceaux 1.1 et 1.2 ;
- les matricules (format, continuité, attribution aux comptes antérieurs) ;
- la répartition des champs de la fiche entre gérant et collaborateur ;
- la confidentialité des conversations entre collaborateurs ;
- le plan des pages et la construction multi-pages : nom d’installation absent du code et des liens ;
- le simulateur, comparé ligne par ligne à **toutes** les formules du fichier tarifaire (à distance, borne haute, Maka Tsy Banga, Airtel « SI retrait ») et à la feuille « Bornes Hautes » ;
- l’archive ZIP (format standard relu par Python) et l’isolation de l’export d’un agent ;
- le mode « enveloppe fixe », comparé à une recherche exhaustive ;
- la traduction malagasy (menus, titres, actions clés, modèles variables, dates) et la présence des médias ;
- le serveur local : lecture / écriture partagées, chaînage du journal, journées scellées, chemins privés, reprise après coupure (arrêt brutal + ligne tronquée), import et fusion (tests ignorés si Python est absent) ;
- le registre 11 colonnes (frais automatiques selon la modalité, commission manuelle conservée, date JJ/MM/AAAA HH:mm) et le journal d’activité.

## Empaqueter en ZIP

```bash
cd code-source
npm install && npm test
npm run tarifs                 # si le fichier Excel a changé
npm run build:all              # pages HTML + assets/ à la racine, et version-serveur/
cd ../.. && zip -r RH-SERVICE-XCHANGE-v1.7.0.zip rh-service-xchange -x '*/node_modules/*' '*/.dev/*' 'rh-service-xchange/data/db_*'
```

## Licence

Logiciel propriétaire — voir [`LICENSE`](LICENSE).
