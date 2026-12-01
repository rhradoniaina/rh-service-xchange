# Guide d’utilisation — RH SERVICE X-CHANGE

Ce guide décrit le travail quotidien au point de vente, pour le gérant et pour les collaborateurs.

## 1. Premier lancement (gérant)

1. Ouvrez `rh-service-xchange\sys-admin-setup-rh789.html` avec **Google Chrome** ou **Microsoft Edge**. C’est la page d’installation : elle n’est liée nulle part. Après l’installation, elle devient la **console système**, accessible avec votre compte Administrateur uniquement. Faites-le **avant** de laisser le poste aux collaborateurs, et gardez ce nom de fichier pour vous.
2. Créez le **compte Administrateur** : votre nom, votre numéro de téléphone (il vous servira d’identifiant) et un mot de passe. Vous arrivez sur la **Supervision**. La page d’installation est désormais inutilisable.
3. Ensuite, tout le monde ouvre `index.html` : créez-en un raccourci sur le bureau.
4. Dans **Panneau de Contrôle Admin**, renseignez :
   - le nom de l’entreprise et l’écart toléré (500 Ar par défaut) ;
   - les points de vente et leur épargne de départ.
5. Demandez à chaque collaborateur de créer son compte (voir ci-dessous), puis **validez-le** dans le Panneau Admin.

## 2. Inscription d’un collaborateur

Sur `index.html`, cliquez sur **« Créer mon compte »**. Tous les champs sont obligatoires :

| Champ | Format |
|---|---|
| Photo de profil | « Choisir une photo » (fichier, ou appareil photo du téléphone) ou « Prendre une photo » (webcam) |
| Nom complet | nom et prénom |
| Date de naissance | JJ-MM-AAAA |
| Téléphone principal | 10 chiffres. Ce numéro sert à se connecter. |
| Autre téléphone (secours) | différent du principal |
| Numéro CIN | `XXX XXX XXX XXX` |
| Date de délivrance du CIN | JJ-MM-AAAA, après la date de naissance |
| Nom du père, nom de la mère | — |
| Numéro d’urgence | 10 chiffres |
| Situation familiale | Célibataire, Marié(e), Divorcé(e), Veuf/Veuve |
| Adresse exacte | — |
| Mot de passe | 6 caractères minimum |

À la création, un **matricule** est attribué automatiquement, par exemple `MAT-2026-0007`. Il est unique, définitif, et figure sur la fiche et dans la messagerie. Le compte reste **en attente** jusqu’à son approbation par le gérant. Celui-ci voit la carte « Inscriptions à approuver » en haut de la Supervision, de la Messagerie et du Panneau Admin, et approuve ou refuse en un clic. Les boutons figurent aussi dans la notification.

Après connexion, le collaborateur arrive sur **Comptes Virtuels**, où se trouvent aussi les boutons START et FINISH. Le gérant arrive sur la **Supervision**.

**Qui modifie quoi sur la fiche ?** Le collaborateur ne modifie que ses **numéros de téléphone** (principal, secours, urgence), depuis « Mon profil ». Les autres informations sont cadenassées : nom, CIN, filiation, adresse, naissance, situation familiale et photo. Seul le gérant les corrige, depuis le Panneau Admin → « Modifier la fiche ». Le gérant, lui, ne peut jamais toucher aux caisses, aux soldes ni aux transactions.

## 3. La journée du collaborateur

1. **Connexion** avec le numéro principal et le mot de passe. Le navigateur s’en souvient pendant **15 jours** : inutile de vous reconnecter à chaque ouverture. Sur un ordinateur partagé, cliquez sur **Déconnexion** en partant.
2. **START** : sur le Tableau de bord, cliquez sur le bouton vert. L’heure est enregistrée et ne peut plus être modifiée. La saisie de caisse s’ouvre.
3. **Compte du matin :**
   - Si la journée n’existe pas encore, cliquez sur **« Charger le compte dispatché »** (préparé par le gérant) ou sur **« Reprendre hier soir »**.
   - Sélectionnez **Matin (ouverture)** puis vérifiez ou saisissez chaque page :
     - **Billetage Espèces** : le nombre de billets par coupure.
     - **Comptes Virtuels** : les soldes MVola, Airtel Money, Orange Money, Speed, 2toi et E-Recharge.
     - **Vola Any @ Olona** : l’argent confié à des tiers (il s’ajoute).
     - **Fonds à Déduire** : l’argent de tiers présent en caisse (il se retire).
   - Sur **Comptes Virtuels**, le cadre « Compte du matin » compare le dispatché et le compté. En cas d’écart, cliquez sur **SIGNALER** et indiquez le montant constaté pour chaque poste, puis le motif.
   - Sur le **Tableau de bord**, cliquez sur **VALIDER** (un seul clic) : votre shift démarre officiellement et le compte du matin est **verrouillé**. Pour le corriger ensuite : **« Demander le déverrouillage »** ; le gérant l’accorde, vous corrigez et revalidez.
4. **Pendant la journée** : notez chaque opération dans le **Registre des Transactions**. Pour un DÉPÔT ou un Crédit, la case Frais est grisée.
5. **Compte du soir** : sélectionnez **Soir (clôture)** et refaites le comptage. Le bouton « Reprendre … du matin » recopie les valeurs du matin, que vous corrigez ensuite.
6. **Commissions & Dépenses** :
   - Saisissez les dépenses du jour.
   - Contrôlez l’**écart résiduel** : **LE COMPTE EST BON** (vert), **TSY AMPY …** (rouge, il manque de l’argent) ou **Miohatra …** (vert, surplus). Écart résiduel = (caisse du soir − caisse du matin) − Σ (frais PDV + commissions), corrigé des dépenses, bonus et retrait.
   - À tout moment, **VÉRIFIER** affiche le compte du soir théorique, le compte réel saisi et l’écart, **sans clôturer**.
   - Cliquez sur **« Valider le bénéfice »**, puis sur **« Clôturer la journée »** (deux clics). La clôture exige un compte du matin validé ; elle est définitive.
7. **Rapport de clôture** : le bouton **« Rapport de clôture »** imprime la fiche A4 de la journée (ou l’enregistre en PDF). Faites-la signer par le collaborateur et le gérant.
8. **FINISH** : sur le Tableau de bord, cliquez sur FINISH (deux clics). La saisie se ferme.

## 4. Le travail du gérant (superviseur)

**Règle de non-ingérence.** Le gérant supervise, il ne saisit pas. Il ne peut ni modifier une caisse, un billetage, un registre ou une validation, ni modifier la fiche d’un collaborateur. Pour intervenir, il écrit dans la Messagerie, valide ou rejette les preuves et entraides, ou ajoute une **observation** (sans montant) sur une journée clôturée.

- **Compte du matin** (haut de la Supervision) : « Préparer un dispatch » → choisissez le PDV, comptez le fonds de caisse (billets) et les soldes Mobile Money, ajoutez une note, puis « Dispatcher ». Le tableau montre pour chaque PDV le dispatch, la validation de l’agent, ses signalements et ses demandes de déverrouillage. « Déverrouiller » (deux clics) rouvre le compte du matin à l’agent.
- **Supervision multi-PDV** (page d’accueil du gérant) : tous les points de vente du jour sur un seul écran. On y voit les agents en service, l’état de chaque caisse, les comptes, le bénéfice, la commission, l’écart, l’entraide et ce qui reste à superviser. « Voir » ouvre la caisse d’un PDV en lecture seule.
- **Panneau de Contrôle Admin :**
  - le pointage en temps réel (avec le PDV de chacun) et le tableau du mois ;
  - la validation ou la désactivation des comptes (accès à l’application) ;
  - l’affectation des collaborateurs aux points de vente (aucune case cochée = tous) ;
  - « Mot de passe oublié » : un mot de passe provisoire, à la demande du collaborateur, qu’il remplace à sa connexion ;
  - les **points de vente** : ajout, nom, épargne de départ, activation (un PDV n’est jamais supprimé) ;
  - l’intégrité du journal et des journées scellées, la sauvegarde et les réglages.
- **Historique des Clôtures** : toutes les journées, avec leur état (ouverte, validée, clôturée), et l’export CSV.
- **Bilan Mensuel** :
  - le bénéfice, la commission, les dépenses et les écarts du mois ;
  - l’épargne en fin de mois ;
  - le graphique jour par jour.
- **Journée clôturée** : la clôture est définitive. Le collaborateur du PDV ajoute une note de correction ; le gérant peut y ajouter une observation.
- **Messagerie** : échanges avec chaque collaborateur, annonces à tous, notifications. Un message envoyé ne peut être ni modifié ni effacé.

## 4 bis. Tarifs, commissions et preuves

**Registre assisté.** Choisissez l’opérateur, le type puis le montant : le service, les frais et la commission se remplissent seuls. La mention « auto · tranche … » indique la tranche appliquée. Si le montant réel diffère, tapez-le : la case passe en « manuel » et n’est plus recalculée. Le bouton ↺ revient au calcul automatique. Pour DÉPÔT et Crédit, les frais restent grisés. Speed, 2toi et E-Recharge n’ont pas de grille : la saisie est libre.

**Barème des commissions (gérant).** Ouvrez Tarifs & Commissions, puis cliquez « Ajouter une règle ». Choisissez l’opérateur, le type et le service (« Tous » est possible). Indiquez ensuite le mode (montant fixe, % du montant ou % des frais), puis la valeur, le minimum et le maximum. Le simulateur montre aussitôt le résultat. Tant qu’aucune règle n’existe, la commission vaut 0. Pour une nouvelle grille d’opérateur, utilisez « Importer un fichier .xlsx » au même format.

**Preuves.** Pour toute remise ou tout paiement entre agents, ouvrez Preuves & Signaux, puis cliquez « Émettre une preuve ». Vous pouvez aussi cliquer « Émettre la preuve » sur une ligne de fonds du soir. Le destinataire confirme ou conteste. Le gérant valide ou rejette. Rien ne peut être modifié ni supprimé, et chaque étape est horodatée. Le bouton « Bon » imprime le justificatif. À la validation du bénéfice, les fonds de tiers sans preuve sont signalés automatiquement au gérant.

**Clôture définitive.** Une journée clôturée est scellée : plus aucune modification, réouverture ou suppression n’est possible. En cas d’erreur constatée après coup, un agent du point de vente ajoute une « Note de correction » (texte et montant éventuel) ; le gérant peut ajouter une « Observation » (texte seul). Elle figure dans l’historique et dans le rapport de clôture.

## 4 sexies. Billetage et langue

**Billetage.** Chaque coupure s’affiche avec l’image du billet. Tapez le nombre de billets, ou utilisez les boutons − et +. Le sous-total de la coupure et le total en caisse se mettent à jour aussitôt.

**Langue.** En haut de chaque page, `FR | MG` fait passer immédiatement toute l’interface en malagasy ou en français. Le choix est gardé pour les prochaines ouvertures. Les noms, messages et montants saisis ne sont jamais traduits.

## 4 quinquies. Simulateur au guichet (agents)

**Mode de calcul.** « Montant exact » : vous saisissez le montant de l’opération (ou le capital net pour Maka Tsy Banga). « Enveloppe fixe (tout déduire) » : le client vous remet une somme fixe et veut que tout soit déduit dessus ; le simulateur trouve le montant le plus élevé possible et la monnaie à rendre. Pour un retrait, choisissez « Espèces nettes souhaitées » (le simulateur calcule ce qui sera débité) ou « Solde disponible à débiter » (il calcule les espèces maximales à remettre).

Le simulateur est réservé aux agents. Il a son entrée **« Simulateur au guichet »** dans le menu, sous le Registre. Il figure aussi sur le Tableau de bord, et le bouton « Simulateur au guichet » l’ouvre dans le Registre. Le gérant n’y a pas accès.

1. Choisissez l’**opérateur** (MVola, Orange Money, Airtel Money), puis l’**opération** : Dépôt, Retrait, Transfert ou Maka Tsy Banga.
2. Choisissez le **contexte** :
   - **À proximité** : frais de la grille ; le dépôt est gratuit.
   - **À distance** : les frais de transfert sont doublés. Sur une **borne haute** (1 000, 5 000, 10 000, 20 000, 25 000, 50 000, 100 000 Ar…), on additionne les frais de la tranche et ceux de la tranche suivante. Les boutons « Bornes hautes » saisissent ces montants en un clic.
3. **Maka Tsy Banga (tout frais inclus)** : saisissez le **capital net** que le destinataire doit toucher. Le simulateur calcule :
   - le capital à envoyer (net + frais de retrait) ;
   - les frais totaux ;
   - le total à percevoir.
4. Orange Money : cochez « Appli −50 % » si le transfert se fait par l’application.
5. Vérifiez le détail, puis cliquez sur **« Injecter dans le registre »**. L’opération s’ajoute à votre caisse avec la mention « Simulateur ».

Le bouton d’injection n’est actif que pendant votre shift, la journée ouverte.

**Point de vente du shift.** Avant START, choisissez votre point de vente dans la liste, puis confirmez. Ce choix est définitif pour la journée : vous ne pouvez plus en changer, et vous travaillez uniquement dans cette caisse.

**Export.** En bas du tableau de bord, « Exporter mes données (ZIP) » télécharge vos transactions, vos shifts et l’état de caisse de vos journées en fichiers Excel (CSV). Le gérant exporte toute la base depuis le Panneau Admin, ou depuis la console de la page secrète.

**Tarifs & Commissions** est réservé au gérant : grilles, barème et import d’une nouvelle grille.

## 4 quater. Messagerie

- **Conversations :** avec le gérant, avec chaque collègue (conversation privée entre vous deux), et les annonces du gérant à tous.
- **Pièces jointes :** bouton « Joindre », glisser-déposer d’un fichier, ou **Ctrl + V** pour coller une capture d’écran copiée. Jusqu’à 6 fichiers de 5 Mo chacun par message. Les grandes images sont réduites automatiquement.
- **Messages définitifs :** un message envoyé, avec ses pièces jointes, ne peut être ni modifié ni effacé. Chaque fichier est contrôlé à l’affichage : une pièce modifiée hors de l’application est marquée « altérée ».

## 4 ter. Plusieurs points de vente et entraide

**Choisir son point de vente.** Le sélecteur en haut des pages de caisse affiche le PDV suivi, par exemple « PDV-02 · Analakely ». Chaque PDV a sa caisse, son billetage, ses soldes virtuels et son registre : rien ne se mélange. Le collaborateur pointe **START sur son PDV** et ne saisit que dans cette caisse-là. Il ne voit que les PDV auxquels il est affecté.

**Entraide entre points de vente.** Quand un PDV manque d’espèces ou de solde, un autre PDV peut l’aider :

1. L’agent du PDV qui aide ouvre **Entraide inter-PDV**. Il choisit le PDV récepteur, la nature (espèces, MVola, Airtel…) et le montant, indique le motif, puis clique « Envoyer l’entraide ».
2. Un agent du PDV qui reçoit clique **« Confirmer la réception »**, ou « Contester » si les fonds ne sont pas arrivés.
3. Le gérant **valide** ou **rejette** le mouvement.

Au compte du soir, l’entraide envoyée s’ajoute au compte total du PDV qui aide : c’est une créance. L’entraide reçue est déduite chez le PDV qui reçoit, car cet argent ne lui appartient pas. Aucun des deux ne fait de faux bénéfice ni de faux manquant. Le registre liste toutes les entrées et sorties, avec export CSV. Les soldes nets indiquent qui doit combien à qui. Pour rembourser, on fait une entraide en sens inverse.

## 5. Mon profil

Chacun y retrouve :

- sa fiche ;
- ses pointages et heures du mois ;
- l’historique de son compte ;
- le changement de son mot de passe (l’ancien est demandé).

Le collaborateur peut corriger ses téléphones, son numéro d’urgence, sa situation familiale et son adresse. Pour corriger son nom, sa date de naissance, son CIN ou les noms de ses parents, il écrit au gérant.

## 5 bis. Base partagée (serveur local)

1. Double-cliquez **DEMARRER-SERVEUR.bat** et laissez la fenêtre noire ouverte.
2. Ouvrez **http://localhost:8001/index.html** dans Chrome, Edge, Firefox ou Brave. Tous ces navigateurs voient les mêmes comptes et la même caisse.
3. La première fois, ouvrez d’abord le navigateur qui contient vos données actuelles : elles sont reprises automatiquement.
4. En haut à droite :
   - « … · base partagée » : tout est enregistré sur le serveur ;
   - « Serveur injoignable — N en attente (copie locale) » : continuez à travailler, rien n’est perdu ; relancez DEMARRER-SERVEUR.bat.

Chacun se connecte dans son propre navigateur avec son numéro et son mot de passe.

## 5 ter. Registre des transactions

Pour chaque opération, remplissez de gauche à droite les 11 colonnes :

1. la date et l’heure (JJ/MM/AAAA HH:mm, remplies automatiquement) ;
2. l’opérateur (MVola, Orange Money, Airtel Money…) ;
3. le numéro du client ou du destinataire ;
4. le type de transaction ;
5. la cible (Abonné, Autre opérateur, Non-Abonné, Microfinance, Banque…) ;
6. la modalité (À proximité / À distance) ;
7. le montant ;
8. les **frais**, calculés tout seuls. À distance, ils indiquent la part prélevée par l’opérateur (isolée, hors produit de caisse) et la part du point de vente ;
9. la **commission**, pré-remplie d’après le barème : corrigez-la si besoin ;
10. la **référence (Trans ID)** ;
11. votre nom apparaît dans « Saisi par » : ajoutez une remarque si besoin.

Les totaux en haut du registre suivent chaque frappe.

Le gérant retrouve toutes les actions (connexions, START/FINISH, caisse, transactions, billetage) dans **Panneau Admin → Journal d’activité (audit)**, exportable en CSV.

Les **Mentions légales & CGU** s’ouvrent depuis le pied du menu, l’écran de connexion ou « Mon profil ».

## 6. Sauvegarde (à faire chaque semaine)

1. Ouvrez **Panneau de Contrôle Admin → Sauvegarde → Télécharger la sauvegarde**.
2. Copiez le fichier `.json` sur une **clé USB** ou un autre ordinateur.
3. Pour restaurer : **Restaurer un fichier .json**.

Les sauvegardes de l’ancienne application CashPoint Manager Pro sont acceptées.

Les données sont enregistrées dans le navigateur du poste. Si celui-ci est réinstallé, ses données effacées ou l’ordinateur remplacé, seule une sauvegarde permet de tout récupérer.

## 7. Coupure de courant

Chaque saisie est enregistrée **au moment même où elle est tapée**. Après une coupure :

1. Rallumez l’ordinateur.
2. Rouvrez l’application et reconnectez-vous : la saisie en cours a été conservée.

Si une écriture avait été interrompue, elle est rejouée automatiquement, et le Panneau Admin l’indique.

## 8. Dépannage

| Situation | Solution |
|---|---|
| Page vide, ou message « La page reste vide ? » | Le fichier est ouvert dans un aperçu (téléphone, WhatsApp, messagerie) ou un navigateur trop ancien. Ouvrez-le avec Chrome ou Edge à jour. |
| Bandeau rouge « Le navigateur bloque le stockage » | Navigation privée ou fenêtre intégrée : rien ne sera conservé. Ouvrez le fichier normalement. |
| « Cette page n’a pas pu s’afficher » | Les données sont intactes. Changez de page ou cliquez sur « Recharger l’application ». |
| La page reste vide | Le dossier `assets` doit être à côté des pages : copiez le dossier `rh-service-xchange` complet. |
| Mot de passe oublié | Le gérant remet un mot de passe provisoire (Panneau Admin → « Mot de passe oublié »). |
| « Votre compte attend la validation » | Le gérant doit valider le compte. |
| Saisie verrouillée | Cliquez sur START. Vérifiez en haut de page que vous êtes sur le PDV où vous avez pointé START. Si la journée est clôturée, ajoutez une note de correction. |
| Je ne vois pas mon point de vente | Le gérant ne vous y a pas affecté (Panneau Admin → affectations). |
| « Serveur injoignable » en haut à droite | La fenêtre noire de DEMARRER-SERVEUR.bat a été fermée ou l’ordinateur redémarré : relancez-la. Les saisies en attente partent toutes seules. |
| « Python est introuvable » au lancement du serveur | Installez Python 3 depuis python.org (cochez « Add python.exe to PATH »), puis relancez DEMARRER-SERVEUR.bat. |
| « Chaîne rompue » dans le Panneau Admin | Les données ont été modifiées hors de l’application : vérifiez qui a eu accès au poste. |
