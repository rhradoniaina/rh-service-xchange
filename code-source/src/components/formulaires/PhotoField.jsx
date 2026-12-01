// Photo de profil : téléversement d'un fichier ou prise de vue avec la caméra
// (webcam du poste ou appareil photo du téléphone). L'image est recadrée en carré,
// réduite à 320 px et gardée sur l'appareil (environ 20 à 40 Ko).
import { useEffect, useRef, useState } from 'react';
import Icon from '../ui/Icon.jsx';
import { resizeImage } from '../../utils/image.js';

export const initials = (n) => String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');

/** Avatar : photo si elle existe, sinon initiales. */
export function Avatar({ user, size = 'md' }) {
  return user?.photo
    ? <img className={`avatar ${size}`} src={user.photo} alt={`Photo de ${user.nom || ''}`} />
    : <div className={`avatar ${size}`} aria-hidden="true">{initials(user?.nom)}</div>;
}

export default function PhotoField({ value, onChange, error, disabled, label = 'Photo de profil (obligatoire)' }) {
  const fileRef = useRef(null);
  const videoRef = useRef(null);
  const [cam, setCam] = useState(null); // flux caméra actif
  const [msg, setMsg] = useState('');
  const canCamera = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;

  useEffect(() => () => cam?.getTracks().forEach((t) => t.stop()), [cam]);
  useEffect(() => { if (cam && videoRef.current) { videoRef.current.srcObject = cam; videoRef.current.play().catch(() => {}); } }, [cam]);

  const fromFile = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (!f.type.startsWith('image/')) return setMsg('Choisissez une image (JPG, PNG…).');
    try { onChange(await resizeImage(f, { max: 320, square: true, quality: 0.82 })); setMsg(''); } catch { setMsg('Image illisible, essayez une autre photo.'); }
  };
  const openCamera = async () => {
    setMsg('');
    try {
      setCam(await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 } }, audio: false }));
    } catch {
      setMsg('Caméra indisponible ou refusée : choisissez un fichier photo.');
      fileRef.current?.click();
    }
  };
  const capture = async () => {
    const v = videoRef.current;
    if (!v?.videoWidth) return;
    onChange(await resizeImage(v, { max: 320, square: true, quality: 0.82 }));
    cam.getTracks().forEach((t) => t.stop());
    setCam(null);
  };
  const stop = () => { cam?.getTracks().forEach((t) => t.stop()); setCam(null); };

  return (
    <div className="full photo-field">
      <span className="fl">{label}{disabled && <> <Icon name="lock" className="sm" /></>}</span>
      <div className="photo-row">
        {cam
          ? <video ref={videoRef} className="avatar lg" muted playsInline aria-label="Aperçu de la caméra" />
          : value ? <img className="avatar lg" src={value} alt="Photo de profil" /> : <div className="avatar lg empty" aria-hidden="true"><Icon name="user" /></div>}
        {!disabled && (
          <div className="acts">
            {cam ? (
              <>
                <button type="button" className="save" onClick={capture}><Icon name="check" />Prendre la photo</button>
                <button type="button" className="btn b" onClick={stop}>Annuler</button>
              </>
            ) : (
              <>
                <button type="button" className="btn g" onClick={() => fileRef.current?.click()}><Icon name="up" />{value ? 'Changer la photo' : 'Choisir une photo'}</button>
                {canCamera && <button type="button" className="btn b" onClick={openCamera}><Icon name="user" />Prendre une photo</button>}
              </>
            )}
            <input ref={fileRef} type="file" accept="image/*" capture="user" hidden name="photo-file" onChange={fromFile} />
          </div>
        )}
      </div>
      <small className="err">{error || msg}</small>
    </div>
  );
}
