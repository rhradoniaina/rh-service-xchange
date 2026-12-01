# Journal des versions

## 1.7.0 — 30 novembre 2026

### Application Windows à installer (setup.exe)

- **`SETUP/RH-SERVICE-XCHANGE-Setup-1.7.0.exe`** : un seul fichier contient toute l’application. Aucun droit administrateur, aucune connexion Internet, aucun logiciel prérequis (ni Python, ni Node). Windows 10 ou 11, 64 bits.
- Installation pour l’utilisateur courant :
  - application dans `%LOCALAPPDATA%\Programs\RH SERVICE X-CHANGE` ;
  - données dans `%LOCALAPPDATA%\RH SERVICE X-CHANGE\data`, jamais effacées ni écrasées (ni par une mise à jour, ni par la désinstallation).
- L’installateur crée l’icône du Bureau et le dossier du menu Démarrer :
  - Ouvrir ;
  - Arrêter le serveur local ;
  - Dossier des données ;
  - Désinstaller.
- Il crée aussi l’entrée dans « Applications installées » de Windows et propose le **démarrage automatique avec Windows** (après une coupure JIRAMA, le serveur repart seul à l’allumage).
- Reprise automatique d’une ancienne base (dossier `rh-service-xchange\data` de la version avec serveur Python), copiée sans modifier l’original.
- **`RH-SERVICE-XCHANGE.exe`** : le serveur local réécrit en Go (même API, mêmes fichiers, mêmes règles anti-coupure et d’intégrité), sans fenêtre console.
  - Double-clic : démarre le serveur si besoin et ouvre l’application dans le navigateur par défaut. Une seule instance à la fois.
  - Journal du serveur dans `data\serveur.log`.
  - Réglages (port, dossier des données) dans `rhx-config.json`.
- Les fichiers de données sont compatibles dans les deux sens avec le serveur Python.
- Installation silencieuse possible : `setup.exe /S`.
- Construction : `npm run build:windows` (Node + Go, depuis Windows, Linux ou macOS).

### Connexion mémorisée 15 jours

- Une fois connecté, le navigateur mémorise la connexion pendant **15 jours** : en rouvrant Chrome, Edge, Firefox ou Brave (n’importe quelle page), l’agent ou le gérant est reconnu sans ressaisir son mot de passe. La date de fin s’affiche en bas du menu.
- Aucun mot de passe ni empreinte n’est gardé dans le navigateur, seulement l’identifiant du compte et la date d’expiration.
- La mémorisation tombe :
  - après 15 jours ;
  - à la **Déconnexion**, qui ferme aussi les autres onglets ouverts ;
  - si le mot de passe est changé ou réinitialisé (les autres navigateurs devront se reconnecter ; celui où le changement est fait reste connecté) ;
  - si le compte est désactivé.
- La connexion automatique est tracée dans le journal d’activité, une fois par jour.

### Identité visuelle et mentions légales

- Nouveau logo officiel RH SERVICE X-CHANGE (SVG original, accents dorés et bleus) : bouclier « RH » sécurisé entouré de deux flèches d’échange. Le reflet du bouclier est animé.
- Logo présent dans l’en-tête de chaque page, l’écran de connexion, le menu, le favicon et les icônes PWA (192, 512, maskable, Apple), les rapports de clôture, les bons de preuve et les exports ZIP (`logo-rh-service-xchange.svg` + page de garde `RAPPORT-EXPORT.html`).
- **Mentions légales & CGU** (fenêtre accessible depuis le pied du menu, l’écran de connexion et « Mon profil ») :
  - cadre d’exploitation multi-caisses ;
  - responsabilités de l’agent (pointage, vérification, validation) ;
  - inaltérabilité du journal d’audit chaîné SHA-256 ;
  - confidentialité et fonctionnement 100 % local.

### Compte du matin : dispatch, VALIDER et SIGNALER en un clic

- **Dispatch par le gérant** (Supervision → « Compte du matin — dispatch et suivi ») : fonds de caisse en billets et soldes Mobile Money par point de vente et par date, avec une note. Le dispatch est écrit au journal ; il ne modifie jamais la caisse de l’agent (non-ingérence).
- **Agent**, depuis le Tableau de bord ou Comptes virtuels : tableau Dispatché / Constaté / Écart.
  - « Charger le compte dispatché », « Appliquer le dispatch » ou **Reprendre hier soir** (clôture de la veille).
  - **VALIDER** en un seul clic : le compte du matin est aussitôt verrouillé.
  - **SIGNALER** : formulaire rapide poste par poste (espèces, chaque solde, fonds de tiers). Seules les lignes en écart partent au gérant, avec le motif ; le détail est inscrit au journal d’audit.
  - Un écart validé sans signalement est signalé automatiquement.
- **Verrouillage** du côté Matin (à l’écran et dans le magasin de données). Pour le modifier : demande de déverrouillage → le gérant clique « Déverrouiller » → l’agent corrige et revalide.
- La clôture du soir exige un compte du matin validé. Le rapport de clôture indique la validation, les signalements et les contrôles.

### VÉRIFIER — contrôle intermédiaire

- Bouton **VÉRIFIER** sur Commissions & Dépenses : compte du soir théorique et réel à cet instant, billetage provisoire et écart résiduel. Le contrôle est inscrit au journal ; la journée n’est ni clôturée ni scellée.

### Réconciliation comptable — écart résiduel

- **Frais à distance isolés** : pour une opération à distance, la part prélevée par l’opérateur sur le compte de l’agent (frais de transfert de la tranche) est séparée des frais propres du point de vente. Elle n’est plus comptée comme produit de caisse. Exemple : transfert MVola à distance de 49 000 Ar, frais 1 000 Ar → 500 Ar opérateur (isolés) et 500 Ar PDV.
- **Écart de caisse** = caisse du soir − caisse du matin.
- **Écart résiduel** = écart de caisse − Σ (frais PDV + commissions du registre), corrigé des bonus hors registre, des dépenses et du retrait gérant quand il y en a. Sans ces éléments, c’est exactement la formule stricte.
- Affichage normalisé partout (tableau de bord, Commissions & Dépenses, VÉRIFIER, supervision, historique, bilan, rapport imprimé), sans signe :
  - **LE COMPTE EST BON** (vert) ;
  - **TSY AMPY 20 000 Ar** (rouge, manquant) ;
  - **Miohatra 20 000 Ar** (vert, surplus).
- Les journées clôturées avant la 1.7 gardent leurs montants : leur sceau n’est pas touché.

### Registre des transactions — 11 colonnes

- Ordre strict : Date & heure, Opérateur, Numéro, Type de transaction, Cible / destinataire, Modalité d’exécution, Montant (MGA), Frais (auto), Commission (manuel / barème), Références (Trans ID), Saisi par / remarque.
- La colonne Frais affiche, à distance, « dont opérateur … (isolé) · PDV … ». L’export CSV ajoute les colonnes `Frais_operateur_distance` et `Frais_PDV`.
- Les KPI du registre montrent Σ frais PDV, avec les frais opérateur isolés à part.

### Grille tarifaire officielle et nettoyage USSD

- Nouvelle grille `Tarifs_Mobile_Money_Madagascar_RH_Service.xlsx` importée : intitulés sans USSD (« Transfert MVola », « Transfert OM ») et tranches corrigées. Les montants sont identiques à la grille précédente.
- Les 34 lignes de la feuille « Bornes Hautes (Simulateur) » sont reproduites à l’Ariary près par le simulateur (vérifié par les tests).
- Plus aucune mention `#144#`, `#111#`… dans les grilles, le simulateur, le registre, les reçus, les tests ni les bundles.
- Les transactions et barèmes enregistrés avec les anciennes clés (`transfert-mvola-144`) restent reconnus. Ils ne sont pas réécrits, pour ne pas casser le sceau des journées clôturées.

### Simulateur — capital tout inclus

- Mode **Capital tout inclus (frais déduits)** : le montant net M et les frais F sont calculés pour que M + F = capital total, exactement quand c’est possible. Sinon, le plus grand M possible, avec la monnaie à rendre.
- Affichage : montant net à transférer / retirer, frais exacts prélevés, capital total perçu / déduit.
- « Injecter dans le registre » renseigne MONTANT et FRAIS, y compris la part opérateur à distance.

### Journal d’audit

- Nouvelles actions : dispatch du matin, validation, signalement détaillé poste par poste, demande et accord de déverrouillage, contrôle VÉRIFIER, injection depuis le simulateur, message envoyé.

## 1.6.0 — 30 novembre 2026

### Base partagée sur un serveur local

- Nouveau serveur Python (`serveur/rhx_server.py`, sans aucune installation de module), lancé par `DEMARRER-SERVEUR.bat`. Il sert l’application sur `http://localhost:8001/` et garde la base dans `data/db_rh_service.json`.
- Chrome, Edge, Firefox ou Brave ouverts sur `http://localhost:8001/index.html` voient les mêmes données : compte Administrateur, collaborateurs, journées, caisse, registre, messages et journal.
- Double écriture : chaque action part aussitôt au serveur et reste aussi dans le navigateur (copie de secours). Si le serveur ne répond pas, l’en-tête affiche « Serveur injoignable — N en attente (copie locale) » et tout est renvoyé dès son retour.
- Anti-coupure côté serveur : journal disque écrit et forcé sur le disque avant chaque réponse, instantané atomique, reprise automatique après une coupure JIRAMA (ligne coupée ignorée).
- Deux navigateurs ouverts en même temps se mettent à jour tout seuls (environ toutes les 2,5 s).
- Au premier démarrage du serveur, les données déjà saisies dans le navigateur sont importées automatiquement. Un second compte Administrateur n’est jamais créé.
- Le serveur refuse ce qui casserait l’intégrité : journal non chaîné, journée scellée ou transaction d’une journée scellée modifiée.
- API : `GET /api/health`, `GET /api/db`, `GET /api/changes`, `GET /api/audit`, `POST /api/ops` (alias `POST /api/db`), `POST /api/files`, `POST /api/import`.

### Registre des transactions — 11 colonnes

- Ordre des colonnes : Date & heure (JJ/MM/AAAA HH:mm), Opérateur, Numéro, Type de transaction, Cible / destinataire, Modalité d’exécution, Montant (MGA), Frais (automatique), Commission (manuel), Références (Trans ID), Saisi par / remarque.
- Opérateurs affichés « MVola », « Orange Money », « Airtel Money » en premier. Speed, 2toi et E-Recharge restent disponibles.
- Nouveau type « Fonds à déduire » (sans frais).
- Les frais sont calculés automatiquement à chaque frappe, d’après l’opérateur, le type, la cible, la modalité et le montant :
  - dépôt à proximité : 0 Ar ;
  - dépôt à distance : frais de transfert à distance (milieu × 2, borne haute = tranche actuelle + suivante) ;
  - le retrait est toujours à proximité.
- Les frais restent saisissables pour un opérateur sans grille.
- La commission est pré-remplie d’après le barème et modifiable.
- Les totaux de l’en-tête (transactions, volume, Σ frais, Σ commissions, commission du jour) se mettent à jour à chaque frappe.
- Le sceau des clôtures (v3) inclut le numéro, la modalité et la remarque. Les clôtures antérieures restent vérifiées selon leur version.
- L’export CSV du registre suit les nouvelles colonnes.

### Journal d’activité (audit)

- Entrées horodatées et inaltérables (journal chaîné, dans la base partagée) avec matricule, nom et point de vente.
- Actions suivies :
  - connexion et déconnexion ;
  - START et FINISH ;
  - ouverture et clôture de caisse ;
  - transaction créée, modifiée ou supprimée ;
  - saisie du billetage.
- Les frappes sur une même ligne sont regroupées en une entrée. Ce qui n’était pas encore écrit au moment d’une fermeture ou d’une coupure est repris au démarrage suivant.
- Panneau de Contrôle Admin → « Journal d’activité (audit) » : filtres par jour / mois / tout, agent et action, export CSV. Le fichier `journal/journal-activite.csv` est aussi ajouté à l’export ZIP global.

### Fichier unique

- `APPLICATION/RH-SERVICE-XCHANGE.html` contient toute l’application (code, styles, logos et billets) dans un seul fichier.
- Les vues se choisissent par ancre (`#transactions`, `#admin`…). La page d’installation se trouve à `#sys-admin-setup-rh789`.
- Servi par le serveur local (`http://localhost:8001/APPLICATION/RH-SERVICE-XCHANGE.html`), il utilise la base partagée.


## 1.5.0 — 29 novembre 2026

### Billetage espèces

- Comptage visuel avec l’image officielle de chaque billet d’Ariary (100, 200, 500, 1 000, 2 000, 5 000, 10 000 et 20 000 Ar).
- Boutons − / +, sous-total par coupure, nombre de billets et total en caisse calculés automatiquement.

### Identité visuelle

- Logos MVola, Orange Money et Airtel Money dans les comptes virtuels et le simulateur.
- Logo de l’application (`rhservice-xchange-logo.svg`, dessin original, remplaçable).
- MVola s’affiche en vert, couleur de sa marque.

### Français / Malagasy

- Sélecteur `[ FR | MG ]` instantané dans l’en-tête, sur l’écran de connexion et dans la console, avec choix mémorisé (`localStorage`).
- Traduction malagasy de toute l’interface : menus, tableau de bord, billetage, simulateur, administration, export ZIP, connexion et inscription, messages d’état et dates.

### Simulateur au guichet

- Mode « Enveloppe fixe (tout déduire) » : montant maximal possible et monnaie à rendre.
- Retrait : « espèces nettes souhaitées » ou « solde disponible à débiter », avec le reste sur le compte.
- L’injection au registre indique l’enveloppe ou le solde utilisé.

## 1.4.1 — 29 novembre 2026

- Le simulateur au guichet est réservé aux agents. Il a sa page `simulateur.html` et une entrée « Simulateur au guichet » dans le menu agent, sous le Registre.
- Le simulateur est retiré de la page Tarifs & Commissions du gérant, qui garde les grilles et le barème. Si le gérant ouvre `simulateur.html`, il revient à la Supervision avec un message.
- La page simulateur affiche le pointage START tant que le shift n’a pas commencé, pour pouvoir injecter dans le registre.

## 1.4.0 — 29 novembre 2026

### Simulateur au guichet

- Nouvelle grille officielle « Tarifs_Mobile_Money_Madagascar_RH_Service.xlsx » : MVola, Orange Money (mise à jour 01/02/2025, avec option Appli −50 %) et Airtel Money.
- Trois minimums de tranche erronés (5 001 au lieu de 50 001) sont corrigés et signalés.
- Simulateur pour les agents, sur le tableau de bord et dans le registre, couvrant :
  - le dépôt, le retrait (cash point, DAB, abonné, non-abonné) et le transfert (abonné, non-abonné, autres réseaux, banque / microfinance, IzyCash) ;
  - les contextes à proximité et à distance : milieu de tranche × 2, borne haute = tranche actuelle + tranche suivante ;
  - Maka Tsy Banga tout frais inclus (capital envoyé = net + frais de retrait), à proximité ou à distance.
- Le simulateur reproduit toutes les formules du fichier : il est vérifié ligne par ligne par les tests.
- Bouton « Injecter dans le registre ». Les opérations injectées portent l’origine « Simulateur ».

### Sécurité et rôles

- Au START, l’agent choisit et confirme son point de vente. Ce choix est verrouillé pour le shift, et le sélecteur de PDV disparaît pour l’agent.
- « Tarifs & Commissions » est réservé à l’Administrateur : absent du menu agent, et un accès direct renvoie au tableau de bord avec « Accès refusé ».
- Après l’installation, la page secrète exige l’authentification Administrateur et ouvre une console système.
- Le rôle « Collaborateur » est affiché « Agent », avec le matricule.

### Export ZIP

- Export global (Administrateur) en archive .zip : registres, shifts, états de caisse, billetage, grilles et barème configurés, entraide, preuves, structure, journal, et sauvegarde restaurable.
- Export personnel pour l’agent, limité à ses propres données.
- La restauration accepte l’archive .zip.

### Corrections

- Les paragraphes d’aide longs passent à la ligne sur mobile (page Tarifs).

## 1.3.1 — 29 novembre 2026

- Correction : côté Admin, les inscriptions en attente s’approuvent là où elles apparaissent. Une carte « Inscriptions à approuver » (photo, matricule, fiche, Approuver / Refuser) figure en haut de la Supervision, de la Messagerie et du Panneau Admin.
- Boutons Approuver / Refuser directement dans la notification « Nouvelle inscription en attente ».
- Compteur des inscriptions à approuver sur le menu Supervision.

## 1.3.0 — 29 novembre 2026

### Pages HTML séparées

- Chaque vue est un fichier HTML indépendant : `index.html`, `virtuels.html`, `transactions.html`, `messagerie.html`, `profil.html`, `supervision.html`… La navigation se fait par liens et non plus par ancres `#`.
- Les pages partagent `assets/rhx.js` et `assets/rhx.css`, et communiquent par la session de l’onglet, Web Storage et IndexedDB.
- `index.html` sert à la connexion et à l’inscription des collaborateurs. Après connexion, le collaborateur arrive sur `virtuels.html`, le gérant sur `supervision.html`.
- L’installation du compte gérant passe sur `sys-admin-setup-rh789.html`, absente des liens et du code de l’application, et désactivée dès qu’un gérant existe.
- La version serveur met toutes les pages en cache pour le hors-ligne.
- Le build utilise uniquement esbuild (`npm run dev`, `build:local`, `build`, `build:all`). Vite est retiré.

### Fiche collaborateur

- Photo de profil obligatoire à l’inscription, par fichier ou caméra.
- Matricule automatique `MAT-AAAA-NNNN`, unique et définitif, attribué aussi aux comptes existants.
- Le collaborateur ne modifie plus que ses numéros de téléphone. Identité, CIN, filiation, adresse, naissance, situation et photo sont modifiables par l’Administrateur seul.
- La non-ingérence sur les caisses, soldes et transactions est inchangée.

### Messagerie

- Conversations privées entre collaborateurs, en plus des échanges avec le gérant et des annonces.
- Pièces jointes : fichiers, captures d’écran, collage d’images avec Ctrl+V, glisser-déposer.
- Messages et pièces jointes définitifs. Chaque fichier est identifié par son empreinte SHA-256 et contrôlé à l’affichage ; le Panneau Admin vérifie toutes les pièces jointes.

## 1.2.0 — 29 novembre 2026

### Points de vente multiples

- Plusieurs points de vente (PDV-01, PDV-02…) dans la même application, créés et nommés par le gérant, chacun avec son épargne de départ.
- Chaque journée, transaction, pointage, message, preuve et sceau porte son `pointDeVenteId`. La caisse, le billetage, les soldes virtuels et le registre sont propres à chaque PDV.
- Sélecteur de point de vente dans l’en-tête. Affectation des collaborateurs aux PDV.
- START enregistre le PDV : un collaborateur ne saisit que dans la caisse où il est en service.
- Migration automatique : les données 1.0 / 1.1 sont rattachées au PDV-01, et les sceaux 1.1 restent vérifiables.

### Non-ingérence de l’Administrateur

- L’Admin supervise en lecture seule : il ne peut ni ouvrir, ni saisir, ni valider, ni clôturer une caisse.
- Il ne modifie plus les fiches collaborateurs, et ne supprime plus de journée.
- Nouvelle page Supervision multi-PDV : toutes les caisses du jour, les agents en service, les écarts, les entraides et l’activité récente.
- Sur une journée clôturée, l’Admin ajoute des observations sans montant. Les notes de correction appartiennent aux agents du PDV.
- La restauration d’une sauvegarde n’écrase plus aucune journée ni transaction existante.
- Mot de passe oublié : un mot de passe provisoire, à remplacer à la connexion, et le collaborateur en est averti par message.

### Entraide inter-PDV

- Avance d’espèces ou de solde entre PDV : l’agent émetteur déclare, un agent du PDV récepteur confirme ou conteste, l’Admin valide ou rejette.
- Registre des entrées et sorties : PDV émetteur, PDV récepteur, nature, montant, agents, horodatage, statut, avec export CSV et bon imprimable.
- Effet sur le compte du soir : + chez l’émetteur, − chez le récepteur. Les montants sont figés et scellés à la clôture.
- Soldes nets entre PDV, et alerte avant clôture si une entraide reçue n’est pas encore confirmée.

## 1.1.0 — 29 novembre 2026

### Tarifs et commissions

- Grille officielle MVola, Orange Money et Airtel Money intégrée : 29, 19 et 24 tranches.
- Deux anomalies du fichier Excel corrigées et signalées : Orange ligne 9, Airtel ligne 21.
- Registre assisté : service, frais et commission pré-remplis selon l’opérateur, le type et le montant.
- Saisie manuelle toujours possible et conservée, avec retour au calcul par ↺. Indication de la tranche, de « non disponible » ou de « hors grille ».
- Page Tarifs & Commissions : simulateur, grilles consultables, import d’un nouveau fichier .xlsx.
- Barème de commissions par opérateur × type × service : fixe, % du montant ou % des frais, avec plancher et plafond.

### Preuves et signaux inter-agents

- Remises de fonds, règlements, paiements et signaux entre agents, supervisés par le gérant.
- Circuit : émise, confirmée ou contestée par le destinataire, puis validée ou rejetée par l’Admin. Historique horodaté, référence PRV, bon imprimable.
- Preuve émise directement depuis une ligne de Fonds à déduire ou de Vola any @ olona.
- Signal automatique au gérant pour les fonds de tiers sans preuve, à la validation du bénéfice.

### Irréversibilité

- Une journée clôturée est scellée (SHA-256) et ne peut plus être rouverte, modifiée ni supprimée.
- Corrections a posteriori par notes de l’Admin, ajoutées au rapport de clôture.
- Contrôle d’intégrité des journées scellées dans le Panneau Admin.

## 1.0.0 — 29 novembre 2026

Première version de production.

### Accès et rôles

- Comptes collaborateurs, avec fiche complète et contrôle des formats : CIN `XXX XXX XXX XXX`, dates JJ-MM-AAAA, téléphones, +261.
- Validation des comptes par le gérant.
- Rôles Administrateur et Collaborateur strictement séparés.
- Page « Mon profil » : fiche, mot de passe, pointages, historique du compte.

### Pointage

- Pointage START / FINISH verrouillé, scellé dans un journal inaltérable et visible en temps réel par le gérant.

### Caisse

- Caisse matin / soir :
  - billetage ;
  - six comptes virtuels ;
  - Vola any @ olona ;
  - Fonds à déduire.
- Calcul du bénéfice, avec écart de contrôle.
- Registre des transactions : frais grisés pour DÉPÔT et Crédit, commission du jour automatique.
- Validation du bénéfice puis clôture officielle, avec réouverture réservée au gérant.
- Rapport de clôture A4 imprimable ou en PDF, avec zones de signature.

### Suivi

- Messagerie interne bidirectionnelle aux messages définitifs, avec accusés de lecture et notifications.
- Historique des clôtures et bilan mensuel, avec export CSV.

### Données et sécurité

- Sauvegarde instantanée anti-coupure (journal de reprise + IndexedDB), avec reprise automatique.
- Sauvegarde et restauration JSON, compatibles avec l’ancienne application.
- Version en un seul fichier (`index.html` à la racine) et version serveur installable et hors ligne (`version-serveur/`).
- Aucune sortie réseau, grâce à une politique de sécurité de contenu (CSP).
