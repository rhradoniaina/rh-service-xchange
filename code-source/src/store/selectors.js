// Sélecteurs de la messagerie et des notifications.
// Adressage d'un message : to = 'admin' (le gérant), l'identifiant d'un collaborateur,
// ou 'all' (annonce du gérant à tous). Les conversations entre collaborateurs ne sont
// visibles que par leurs deux participants.

/** Le message concerne-t-il cet utilisateur (expéditeur ou destinataire) ? */
export function isMine(m, user) {
  if (!user) return false;
  if (m.from === user.id) return true;
  if (user.role === 'admin') return m.to === 'admin';
  return m.to === user.id || m.to === 'all';
}

export const isForMe = (m, user) => m.from !== user.id && isMine(m, user);

/**
 * Interlocuteur d'un message, vu par cet utilisateur : 'all' (annonces), 'admin'
 * (le gérant, pour un collaborateur) ou l'identifiant de l'autre personne.
 */
export function peerOf(m, user, users = {}) {
  if (m.to === 'all') return 'all';
  if (m.from === user.id) return m.to;
  if (user.role === 'admin') return m.from;
  return users[m.from]?.role === 'admin' ? 'admin' : m.from;
}

/** Fil de discussion entre cet utilisateur et un interlocuteur. */
export const threadWith = (messages, user, peer, users = {}) => messages.filter((m) => isMine(m, user) && peerOf(m, user, users) === peer);

/** Messages non lus, par interlocuteur : { peer: n }. */
export function unreadByPeer(messages, reads, user, users = {}) {
  const r = reads[user?.id] || {};
  const out = {};
  for (const m of messages) if (isForMe(m, user) && !r[m.id]) { const p = peerOf(m, user, users); out[p] = (out[p] || 0) + 1; }
  return out;
}

export function unreadMessages(messages, reads, user) {
  const r = reads[user?.id] || {};
  return messages.filter((m) => isForMe(m, user) && !r[m.id]);
}

/** Notifications du gérant : inscriptions, pointages, validations, clôtures. */
export function notificationsFor(user, audit, meta) {
  if (user?.role !== 'admin') return { list: [], unseen: 0 };
  const seen = meta[`notifSeen:${user.id}`]?.value || '';
  // Ses propres actions (audit, dispatch, déverrouillage) ne lui sont pas notifiées.
  const list = audit.filter((e) => !(['audit', 'dispatch', 'morning'].includes(e.kind) && e.payload?.by === user.id)).slice(-60).reverse();
  return { list, unseen: list.filter((e) => e.at > seen).length };
}
