// Inscriptions en attente : approbation (ou refus) directement là où le gérant les voit
// — Supervision, Messagerie & Notifications, Panneau Admin. L'approbation donne accès à
// l'application ; elle ne touche ni aux caisses ni aux transactions.
import { useState } from 'react';
import Icon from '../ui/Icon.jsx';
import { Badge, ConfirmButton } from '../ui/Primitives.jsx';
import { Avatar } from '../formulaires/PhotoField.jsx';
import { PROFILE_FIELDS } from '../../constants.js';
import { useApp } from '../../store/AppStore.jsx';
import { useAuth } from '../../store/AuthStore.jsx';
import { useUI } from '../../store/UIStore.jsx';
import { dateTime } from '../../utils/format.js';

/** Approuve ou refuse une inscription ; tracé dans le journal inaltérable. */
export function useApproval() {
  const app = useApp();
  const auth = useAuth();
  const ui = useUI();
  return async (u, ok) => {
    const fresh = app.users[u.id];
    if (!fresh || fresh.statut !== 'attente') return;
    const statut = ok ? 'valide' : 'desactive';
    await app.actions.putUser({ ...fresh, statut, statutAt: new Date().toISOString(), statutBy: auth.user.id });
    await auth.audit(statut, `${fresh.nom} (${fresh.matricule || '—'}) : inscription ${ok ? 'approuvée' : 'refusée'} par ${auth.user.nom}`, fresh.id);
    ui.notify(ok ? `${fresh.nom} peut maintenant se connecter` : `Inscription de ${fresh.nom} refusée`);
  };
}

/** Boutons compacts (dans une notification). */
export function ApprovalButtons({ u }) {
  const decide = useApproval();
  if (u?.statut !== 'attente') return u ? <Badge tone={u.statut === 'valide' ? 'ok' : 'off'}>{u.statut === 'valide' ? 'Approuvée' : 'Refusée'}</Badge> : null;
  return (
    <span className="acts nowrap">
      <button type="button" className="btn g sm" onClick={() => decide(u, true)}><Icon name="check" />Approuver</button>
      <ConfirmButton className="btn r sm" confirmLabel="Refuser ?" onConfirm={() => decide(u, false)}>Refuser</ConfirmButton>
    </span>
  );
}

/** Carte des inscriptions en attente (rien si aucune). */
export default function PendingApprovals() {
  const app = useApp();
  const decide = useApproval();
  const [open, setOpen] = useState(null);
  const pending = Object.values(app.users).filter((u) => u.role === 'collab' && u.statut === 'attente').sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  if (!pending.length) return null;
  return (
    <div className="card stack pending-approvals" id="inscriptions">
      <div className="between">
        <div><div className="h3"><Icon name="bell" /> Inscriptions à approuver <Badge tone="wait">{pending.length}</Badge></div>
          <p className="sub">Vérifiez la photo et la fiche, puis approuvez : le collaborateur pourra se connecter. Vous pourrez ensuite l’affecter à un point de vente (Panneau Admin).</p></div>
      </div>
      {pending.map((u) => (
        <div key={u.id} className="approval">
          <Avatar user={u} size="md" />
          <div className="grow">
            <b className="wh">{u.nom}</b> {u.matricule && <span className="badge b-blue">{u.matricule}</span>}
            <div className="sub">{u.tel1} · CIN {u.cin} · inscrit le {dateTime(u.createdAt)}</div>
            <button type="button" className="link sm" onClick={() => setOpen(open === u.id ? null : u.id)}>{open === u.id ? 'Masquer la fiche' : 'Voir la fiche complète'}</button>
            {open === u.id && <dl className="approval-sheet">{PROFILE_FIELDS.map(([k, l]) => <div key={k}><dt>{l}</dt><dd>{u[k] || '—'}</dd></div>)}</dl>}
          </div>
          <div className="acts">
            <button type="button" className="save" onClick={() => decide(u, true)}><Icon name="check" />Approuver</button>
            <ConfirmButton className="btn r" confirmLabel="Confirmer le refus ?" onConfirm={() => decide(u, false)}>Refuser</ConfirmButton>
          </div>
        </div>
      ))}
    </div>
  );
}
