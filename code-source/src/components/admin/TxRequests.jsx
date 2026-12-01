// Demandes de modification des transactions VALIDÉES (v1.8).
// L'agent explique pourquoi une transaction validée doit changer ; l'Administrateur accorde une
// autorisation à usage unique ou refuse. L'Admin ne modifie jamais lui-même la transaction :
// l'agent corrige puis re-valide. Tout est tracé dans le journal inaltérable (empreintes SHA-256).
import { useState } from 'react';
import Icon from '../ui/Icon.jsx';
import { Badge, ConfirmButton } from '../ui/Primitives.jsx';
import { useApp } from '../../store/AppStore.jsx';
import { useAuth } from '../../store/AuthStore.jsx';
import { TXREQ_KIND, TX_STATUS, statusOf } from '../../services/txstatus.js';
import { dateTime, fmt } from '../../utils/format.js';
import { showPhone } from '../registres/TransactionTable.jsx';

export default function TxRequests({ scope = 'all' }) {
  const app = useApp();
  const auth = useAuth();
  const [note, setNote] = useState({});
  const list = Object.entries(app.txReq)
    .filter(([, s]) => s.pending)
    .map(([id, s]) => ({ id, req: s.pending, tx: app.tx[id] }))
    .filter((x) => x.tx && (scope === 'all' || x.tx.pointDeVenteId === app.pdv))
    .sort((a, b) => b.req.seq - a.req.seq);
  if (!list.length) return null;
  const decide = async (x, action) => {
    const comment = (note[x.id] || '').trim();
    if (action === 'refuse' && comment.length < 5) return;
    await app.actions.append(TXREQ_KIND, {
      txId: x.id, date: x.tx.date, pdv: x.tx.pointDeVenteId, by: auth.user.id, action, reqSeq: x.req.seq, comment,
      text: `${action === 'grant' ? 'Modification AUTORISÉE' : 'Modification REFUSÉE'} par ${auth.user.nom} pour la transaction ${x.id.slice(-6)} (${x.tx.pointDeVenteId}, ${x.tx.date}), demandée par ${auth.displayName(x.req.payload.by)}${comment ? ` — ${comment}` : ''}`,
    });
  };
  return (
    <div className="card stack tx-requests">
      <div className="h3"><Icon name="shield" /> Demandes de modification d’une transaction validée <Badge tone="wait">{list.length}</Badge></div>
      <p className="sub">Une transaction validée est irréversible. Accordez une autorisation à usage unique : c’est l’agent qui corrige puis re-valide (vous ne modifiez jamais sa saisie).</p>
      <ul className="corrections">
        {list.map((x) => (
          <li key={x.id}>
            <b>{x.tx.pointDeVenteId}</b> · {x.tx.date} · {x.tx.op} {x.tx.type} [{TX_STATUS[statusOf(x.tx)] || '—'}] {fmt(x.tx.m)} · n° {showPhone(x.tx.num)}
            <div className="sub">Demande de <b>{auth.displayName(x.req.payload.by)}</b> le {dateTime(x.req.at)} : « {x.req.payload.text?.split(' : ').slice(1).join(' : ') || x.req.payload.motif} »</div>
            {auth.isAdmin && (
              <div className="acts" style={{ marginTop: 8 }}>
                <input className="inp txt" style={{ maxWidth: 320 }} placeholder="Commentaire (obligatoire pour un refus)" value={note[x.id] || ''} onChange={(e) => setNote((n) => ({ ...n, [x.id]: e.target.value }))} />
                <ConfirmButton className="btn g" confirmLabel="Confirmer l’autorisation" onConfirm={() => decide(x, 'grant')}><Icon name="check" />Autoriser</ConfirmButton>
                <ConfirmButton className="btn r" confirmLabel="Confirmer le refus" disabled={(note[x.id] || '').trim().length < 5} onConfirm={() => decide(x, 'refuse')}>Refuser</ConfirmButton>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
