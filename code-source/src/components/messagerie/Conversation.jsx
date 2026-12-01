// Fil de messages : affichage + envoi, avec pièces jointes (fichiers, captures d'écran,
// images collées avec Ctrl+V ou glissées-déposées). Aucun bouton de modification ou de
// suppression n'existe : un message envoyé est définitif (journal inaltérable), et chaque
// pièce jointe est identifiée par son empreinte SHA-256 (toute altération est détectée).
import { useEffect, useRef, useState } from 'react';
import Icon from '../ui/Icon.jsx';
import { dateTime, localDateTime } from '../../utils/format.js';
import { getFile } from '../../services/persistence.js';
import { sha256Hex } from '../../utils/crypto.js';
import { dataURLBytes, fileToDataURL, humanSize, resizeImage } from '../../utils/image.js';

export const MAX_FILE = 5 * 1024 * 1024; // 5 Mo par pièce jointe
export const MAX_FILES = 6; // par message
const KEEP_IMAGE = 1.5 * 1024 * 1024; // au-delà, les images sont réduites (1920 px, JPEG)

const stamp = () => localDateTime().replace(/[-:]/g, '').replace('T', '-'); // heure locale : capture-20261129-1719

/** Prépare un fichier pour l'envoi : images volumineuses réduites, autres fichiers tels quels. */
export async function prepareFile(file, fallbackName) {
  const name = file.name && file.name !== 'image.png' ? file.name : (fallbackName || `fichier-${stamp()}`);
  if (file.type.startsWith('image/') && file.type !== 'image/gif' && file.type !== 'image/svg+xml' && file.size > KEEP_IMAGE) {
    const data = await resizeImage(file, { max: 1920, quality: 0.85 });
    return { name: name.replace(/\.\w+$/, '') + '.jpg', type: 'image/jpeg', size: dataURLBytes(data), data };
  }
  if (file.size > MAX_FILE) throw new Error(`« ${name} » dépasse ${humanSize(MAX_FILE)}.`);
  return { name, type: file.type || 'application/octet-stream', size: file.size, data: await fileToDataURL(file) };
}

// Cache des pièces jointes déjà lues (partagé par tous les fils de la page).
const cache = new Map();
function useAttachment(id) {
  const [rec, setRec] = useState(() => cache.get(id) || null);
  useEffect(() => {
    if (cache.has(id)) { setRec(cache.get(id)); return undefined; }
    let alive = true;
    getFile(id).then(async (f) => {
      const r = f ? { ...f, intact: (await sha256Hex(f.data)) === id } : { missing: true };
      cache.set(id, r);
      if (alive) setRec(r);
    }).catch(() => alive && setRec({ missing: true }));
    return () => { alive = false; };
  }, [id]);
  return rec;
}

/** Ouvre une data URL dans un nouvel onglet (via un objet Blob, accepté par tous les navigateurs). */
function toBlobUrl(data) {
  const [head, b64] = data.split(',');
  const type = /data:([^;]+)/.exec(head)?.[1] || 'application/octet-stream';
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return URL.createObjectURL(new Blob([arr], { type }));
}

export function Attachment({ a }) {
  const rec = useAttachment(a.id);
  if (!rec) return <div className="att loading">{a.name} · chargement…</div>;
  if (rec.missing) return <div className="att bad"><Icon name="file" />{a.name} — pièce jointe absente de cet appareil</div>;
  const warn = !rec.intact && <span className="badge b-off">altérée</span>;
  if (a.type.startsWith('image/')) {
    return (
      <figure className="att img">
        <button type="button" className="att-open" onClick={() => window.open(toBlobUrl(rec.data), '_blank')} title="Ouvrir en grand">
          <img src={rec.data} alt={a.name} loading="lazy" />
        </button>
        <figcaption>{a.name} · {humanSize(a.size)} {warn}</figcaption>
      </figure>
    );
  }
  return (
    <a className="att file" href={rec.data} download={a.name} onClick={(e) => { e.preventDefault(); const u = toBlobUrl(rec.data); const l = document.createElement('a'); l.href = u; l.download = a.name; document.body.appendChild(l); l.click(); l.remove(); }}>
      <Icon name="file" /><span>{a.name}</span><small>{humanSize(a.size)}</small>{warn}
    </a>
  );
}

export default function Conversation({ messages, me, nameOf, readsOf, canWrite, onSend, placeholder, emptyText, note }) {
  const [text, setText] = useState('');
  const [files, setFiles] = useState([]); // [{ name, type, size, data }]
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [drag, setDrag] = useState(false);
  const endRef = useRef(null);
  const pickRef = useRef(null);
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'nearest' }); }, [messages.length]);

  const addFiles = async (list, fallback) => {
    setErr('');
    const out = [];
    for (const f of list) {
      if (files.length + out.length >= MAX_FILES) { setErr(`${MAX_FILES} pièces jointes maximum par message.`); break; }
      try { out.push(await prepareFile(f, fallback)); } catch (e) { setErr(e.message); }
    }
    if (out.length) setFiles((x) => [...x, ...out]);
  };
  // Ctrl+V : images (captures d'écran) et fichiers copiés depuis le presse-papier.
  const onPaste = (e) => {
    const items = [...(e.clipboardData?.items || [])].filter((i) => i.kind === 'file').map((i) => i.getAsFile()).filter(Boolean);
    if (!items.length) return;
    e.preventDefault();
    addFiles(items, `capture-${stamp()}.png`);
  };
  const onDrop = (e) => { e.preventDefault(); setDrag(false); if (e.dataTransfer?.files?.length) addFiles([...e.dataTransfer.files]); };

  const send = async (e) => {
    e?.preventDefault?.();
    const body = text.trim();
    if ((!body && !files.length) || busy) return;
    setBusy(true);
    try { await onSend(body, files); setText(''); setFiles([]); setErr(''); } catch (x) { setErr(`Envoi impossible : ${x?.message || x}`); } finally { setBusy(false); }
  };

  return (
    <div className="convo">
      <div className="msgs" role="log" aria-live="polite">
        {messages.length ? messages.map((m) => {
          const mine = m.from === me;
          const readLabel = mine ? readsOf(m) : null;
          return (
            <div key={m.id} className={`msg${mine ? ' mine' : ''}`}>
              <div className="mh"><b>{mine ? 'Moi' : nameOf(m.from)}</b>{m.to === 'all' && <span className="badge b-blue">Annonce à tous</span>}<span>{dateTime(m.at)}</span></div>
              {m.body && <div className="mb" data-no-i18n>{m.body}</div>}
              {m.att?.length > 0 && <div className="atts">{m.att.map((a) => <Attachment key={a.id} a={a} />)}</div>}
              {mine && <div className="mr">{readLabel || 'Envoyé'} · <Icon name="lock" className="sm" /> définitif</div>}
            </div>
          );
        }) : <p className="sub" style={{ textAlign: 'center', padding: 24 }}>{emptyText}</p>}
        <div ref={endRef} />
      </div>
      {canWrite && (
        <div className={`composer${drag ? ' drag' : ''}`} onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={onDrop}>
          {files.length > 0 && (
            <div className="pending full">
              {files.map((f, i) => (
                <div key={i} className="chip">
                  {f.type.startsWith('image/') ? <img src={f.data} alt="" /> : <Icon name="file" />}
                  <span>{f.name}</span><small>{humanSize(f.size)}</small>
                  <button type="button" className="x" aria-label={`Retirer ${f.name}`} onClick={() => setFiles((x) => x.filter((_, j) => j !== i))}><Icon name="trash" /></button>
                </div>
              ))}
            </div>
          )}
          <textarea className="inp txt" rows={2} value={text} placeholder={placeholder} maxLength={2000} aria-label="Message"
            onChange={(e) => setText(e.target.value)} onPaste={onPaste}
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send(e); }} />
          <div className="composer-acts">
            <button type="button" className="btn b" onClick={() => pickRef.current?.click()} title="Joindre des fichiers ou des captures"><Icon name="up" />Joindre</button>
            <input ref={pickRef} type="file" multiple hidden name="attach" onChange={(e) => { addFiles([...e.target.files]); e.target.value = ''; }} />
            <button type="button" className="save" disabled={(!text.trim() && !files.length) || busy} onClick={send}><Icon name="send" />Envoyer</button>
          </div>
          {err && <p className="msg-err full">{err}</p>}
          <p className="sub full">{note ? `${note} ` : ''}Collez une capture d’écran avec <b>Ctrl + V</b>, glissez un fichier ou utilisez « Joindre » ({humanSize(MAX_FILE)} max). Un message envoyé est définitif : ni modification ni suppression. Ctrl + Entrée pour envoyer.</p>
        </div>
      )}
    </div>
  );
}
