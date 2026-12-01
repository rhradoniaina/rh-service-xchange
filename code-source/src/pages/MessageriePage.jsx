// Messagerie interne collaborative : gérant ⇄ collaborateurs, collaborateurs entre eux,
// annonces du gérant à tous, avec pièces jointes et images collées (Ctrl+V).
// Les messages sont écrits dans le journal inaltérable : ni modification, ni suppression.
import { useEffect, useRef, useState } from 'react';
import Conversation from '../components/messagerie/Conversation.jsx';
import Icon from '../components/ui/Icon.jsx';
import { useApp } from '../store/AppStore.jsx';
import { useAuth } from '../store/AuthStore.jsx';
import { useUI } from '../store/UIStore.jsx';
import { isForMe, notificationsFor, threadWith, unreadByPeer } from '../store/selectors.js';
import { Avatar } from '../components/formulaires/PhotoField.jsx';
import PendingApprovals, { ApprovalButtons } from '../components/admin/PendingApprovals.jsx';
import { saveFile } from '../services/persistence.js';
import { sha256Hex } from '../utils/crypto.js';
import { dateTime, hm, uid } from '../utils/format.js';

/** Marque comme lus les messages affichés (accusé de lecture, lui aussi inaltérable). */
function useMarkRead(list) {
  const app = useApp();
  const auth = useAuth();
  const inflight = useRef(new Set());
  useEffect(() => {
    const mine = app.reads[auth.user.id] || {};
    const ids = list.filter((m) => isForMe(m, auth.user) && !mine[m.id] && !inflight.current.has(m.id)).map((m) => m.id);
    if (!ids.length) return;
    ids.forEach((id) => inflight.current.add(id));
    app.actions.append('read', { uid: auth.user.id, ids }).catch(() => ids.forEach((id) => inflight.current.delete(id)));
  }, [list, app.reads, auth.user, app.actions]);
}

function eventText(e, nameOf) {
  if (e.kind === 'punch') return `${nameOf(e.payload.uid)} : ${e.payload.action === 'start' ? 'START (début de journée)' : 'FINISH (fin de journée)'} à ${hm(e.at)}`;
  return e.payload?.label || e.payload?.text || e.payload?.action;
}

function Notifications() {
  const app = useApp();
  const auth = useAuth();
  const { list, unseen } = notificationsFor(auth.user, app.audit, app.meta);
  const seen = app.meta[`notifSeen:${auth.user.id}`]?.value || '';
  return (
    <div className="card">
      <div className="between" style={{ marginBottom: 10 }}>
        <div className="h3 sm"><Icon name="bell" /> Notifications {unseen > 0 && <span className="badge b-wait">{unseen} nouvelle(s)</span>}</div>
        {unseen > 0 && <button className="btn b" onClick={() => app.actions.setMeta(`notifSeen:${auth.user.id}`, new Date().toISOString())}>Tout marquer comme vu</button>}
      </div>
      <div className="notifs">
        {list.length ? list.slice(0, 25).map((e) => (
          <div key={e.seq} className={`notif${e.at > seen ? ' new' : ''}`}>
            <span>{eventText(e, auth.displayName)}</span>
            {e.kind === 'audit' && e.payload?.action === 'register' && <ApprovalButtons u={app.users[e.payload.target]} />}
            <small>{dateTime(e.at)}</small>
          </div>
        )) : <p className="sub">Aucune notification.</p>}
      </div>
    </div>
  );
}

export default function MessageriePage() {
  const app = useApp();
  const auth = useAuth();
  const ui = useUI();
  const me = auth.user;
  const collabs = Object.values(app.users).filter((u) => u.role === 'collab' && u.statut === 'valide' && u.id !== me.id).sort((a, b) => a.nom.localeCompare(b.nom));
  const admin = Object.values(app.users).find((u) => u.role === 'admin');
  // Interlocuteurs : annonces, gérant (pour un collaborateur), collaborateurs.
  const peers = [
    { id: 'all', label: auth.isAdmin ? 'Annonce à tous' : 'Annonces du gérant', icon: 'users' },
    ...(auth.isAdmin ? [] : [{ id: 'admin', label: `${admin?.nom || 'Gérant'} (gérant)`, user: admin }]),
    ...collabs.map((u) => ({ id: u.id, label: u.nom, sub: u.matricule, user: u })),
  ];
  const [peer, setPeer] = useState(() => (auth.isAdmin ? 'all' : 'admin'));
  const nameOf = (id) => (id === me.id ? 'Moi' : auth.displayName(id));
  const readsOf = (m) => {
    if (m.to === 'all') {
      const all = Object.values(app.users).filter((u) => u.role === 'collab' && u.statut === 'valide');
      const n = all.filter((u) => app.reads[u.id]?.[m.id]).length;
      return n ? `Lu par ${n} / ${all.length}` : null;
    }
    const reader = m.to === 'admin' ? admin?.id : m.to;
    const at = app.reads[reader]?.[m.id];
    return at ? `Lu à ${hm(at)}` : null;
  };
  /** Envoi : pièces jointes enregistrées d'abord (empreinte SHA-256), puis le message qui les cite. */
  const send = async (to, body, files = []) => {
    const att = [];
    for (const f of files) {
      const id = await sha256Hex(f.data);
      await saveFile({ id, data: f.data, name: f.name, type: f.type, size: f.size, at: new Date().toISOString(), by: me.id });
      att.push({ id, name: f.name, type: f.type, size: f.size });
    }
    await app.actions.append('msg', { id: uid(), from: me.id, to, body, pdv: app.pdv, ...(att.length ? { att } : {}) });
    ui.notify(att.length ? `Message envoyé avec ${att.length} pièce(s) jointe(s)` : 'Message envoyé');
  };

  const thread = threadWith(app.messages, me, peer, app.users);
  useMarkRead(thread);
  const unread = unreadByPeer(app.messages, app.reads, me, app.users);
  const current = peers.find((p) => p.id === peer) || peers[0];
  const canWrite = peer !== 'all' || auth.isAdmin;
  const title = peer === 'all' ? current.label : `Conversation avec ${current.label}`;
  const note = peer !== 'all' && peer !== 'admin' && !auth.isAdmin ? 'Conversation privée entre vous deux.' : '';

  return (
    <>
      {auth.isAdmin && <PendingApprovals />}
      {auth.isAdmin && <Notifications />}
      <div className="card chat">
        <div className="chat-grid">
          <div className="peers" role="tablist" aria-label="Conversations">
            {peers.map((p) => (
              <button key={p.id} role="tab" aria-selected={peer === p.id} className={`peer${peer === p.id ? ' on' : ''}`} onClick={() => setPeer(p.id)}>
                {p.user ? <Avatar user={p.user} size="sm" /> : <Icon name={p.icon || 'chat'} />}
                <span>{p.label}{p.sub && <small className="dim"> · {p.sub}</small>}</span>
                {unread[p.id] > 0 && <b className="count">{unread[p.id]}</b>}
              </button>
            ))}
            {!collabs.length && <p className="sub">Aucun autre collaborateur validé.</p>}
          </div>
          <div>
            <div className="h3 sm" style={{ marginBottom: 10 }}>{title}</div>
            <Conversation key={peer} messages={thread} me={me.id} nameOf={nameOf} readsOf={readsOf} canWrite={canWrite} note={note}
              onSend={(b, f) => send(peer === 'admin' ? 'admin' : peer, b, f)}
              placeholder={peer === 'all' ? 'Message visible par tous les collaborateurs…' : 'Votre message…'}
              emptyText={peer === 'all' ? 'Aucune annonce pour le moment.' : 'Aucun message pour le moment.'} />
          </div>
        </div>
      </div>
    </>
  );
}
