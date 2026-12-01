// Mentions légales & Conditions générales d'utilisation (v1.7).
// Accessibles depuis le pied du menu, l'écran de connexion et « Mon profil ».
import { useEffect, useState } from 'react';
import Icon from './Icon.jsx';
import { APP_NAME, APP_VERSION } from '../../constants.js';
import { APP_LOGO } from '../../media.js';

export const LEGAL_UPDATED = '30 novembre 2026';

export function LegalContent() {
  return (
    <div className="legal">
      <h3>1. Éditeur et objet</h3>
      <p>{APP_NAME} est une application interne de gestion de caisse destinée aux points de vente (PDV) de RH Service : caisse en espèces (Ariary, MGA), comptes Mobile Money (MVola, Orange Money, Airtel Money et autres puces), registre des transactions, pointage du personnel, messagerie interne et supervision multi-caisses. Elle n’est pas un service de paiement : elle enregistre et contrôle les opérations réalisées sur les plateformes des opérateurs.</p>

      <h3>2. Cadre d’exploitation multi-caisses</h3>
      <ul>
        <li>Chaque point de vente a sa propre caisse journalière, rattachée à une date et à un PDV.</li>
        <li>Le gérant (Administrateur) prépare et envoie (« dispatch ») le compte du matin, supervise toutes les caisses en lecture seule et accorde les déverrouillages. Il ne modifie jamais les saisies d’un agent (règle de non-ingérence).</li>
        <li>Les frais affichés proviennent de la grille tarifaire officielle des opérateurs importée dans l’application ; le frais à distance prélevé par l’opérateur est isolé et n’est pas un produit de caisse.</li>
      </ul>

      <h3>3. Responsabilités de l’Agent</h3>
      <ul>
        <li><b>Pointage</b> : l’agent pointe START à son arrivée sur le point de vente qu’il déclare, et FINISH à son départ. Ces heures sont définitives.</li>
        <li><b>Vérification</b> : à l’ouverture, l’agent compte réellement les espèces et contrôle chaque solde. Tout écart avec le dispatch doit être <b>SIGNALÉ</b> avant ou lors de la validation.</li>
        <li><b>Validation</b> : en cliquant sur <b>VALIDER</b>, l’agent reconnaît avoir reçu le compte du matin tel qu’il l’a validé ; ce compte est alors verrouillé. Il est responsable de la caisse jusqu’à la clôture du soir.</li>
        <li><b>Registre</b> : chaque opération est inscrite avec sa référence officielle (Trans ID). La clôture du soir scelle la journée et le registre ; elle est irréversible. Les rectifications ultérieures se font par notes de correction.</li>
        <li>Les identifiants de connexion sont personnels ; toute action faite avec un compte est réputée faite par son titulaire.</li>
      </ul>

      <h3>4. Inaltérabilité du journal d’audit</h3>
      <p>Chaque événement (connexion, pointage, dispatch, validation, signalement, contrôle VÉRIFIER, transaction, injection depuis le simulateur, billetage, clôture, message) est inscrit au journal d’audit (<code>audit_trail</code>), horodaté, avec le matricule et le point de vente. Chaque entrée contient l’empreinte SHA-256 de la précédente : toute modification ou suppression après coup casse la chaîne et est détectée. L’application n’offre aucune fonction de modification de ce journal. Les journées clôturées sont scellées par une empreinte SHA-256 de leur contenu.</p>

      <h3>5. Confidentialité et données</h3>
      <ul>
        <li><b>100 % local / offline-first</b> : les données restent sur l’ordinateur du point de vente (serveur local <code>http://localhost:8001</code>, fichier <code>data/db_rh_service.json</code>) et, en copie de secours, dans le navigateur. Aucune donnée n’est envoyée sur Internet ni à un tiers.</li>
        <li>Les mots de passe sont stockés sous forme chiffrée (PBKDF2-SHA256), jamais en clair.</li>
        <li>Les données personnelles des agents (identité, CIN, coordonnées, photo) servent uniquement à la gestion du personnel et ne sont visibles que du gérant et de l’intéressé.</li>
        <li>Les numéros de téléphone des clients sont saisis pour la traçabilité des opérations et ne sont utilisés à aucune autre fin.</li>
        <li>La sauvegarde régulière (export ZIP) et la protection physique de l’ordinateur relèvent du gérant.</li>
      </ul>

      <h3>6. Acceptation</h3>
      <p>L’utilisation de l’application vaut acceptation des présentes conditions par le gérant et par chaque agent.</p>
      <p className="sub">{APP_NAME} v{APP_VERSION} — mentions mises à jour le {LEGAL_UPDATED}.</p>
    </div>
  );
}

export function LegalModal({ onClose }) {
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="modal-back" role="presentation" onClick={onClose}>
      <div className="modal card" role="dialog" aria-modal="true" aria-label="Mentions légales et CGU" onClick={(e) => e.stopPropagation()}>
        <div className="between modal-head">
          <div className="legal-brand"><img src={APP_LOGO} alt="" /><div><div className="h3">Mentions légales & CGU</div><p className="sub">{APP_NAME}</p></div></div>
          <button type="button" className="btn b" onClick={onClose} aria-label="Fermer"><Icon name="check" />Fermer</button>
        </div>
        <div className="modal-body"><LegalContent /></div>
      </div>
    </div>
  );
}

/** Lien qui ouvre la fenêtre des mentions légales. */
export default function LegalLink({ className = 'link sm', children = 'Mentions légales & CGU' }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}><Icon name="shield" className="sm" />{children}</button>
      {open && <LegalModal onClose={() => setOpen(false)} />}
    </>
  );
}
