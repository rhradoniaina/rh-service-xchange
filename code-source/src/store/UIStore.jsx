// État d'interface partagé entre les pages HTML : page courante (attribut data-page du
// fichier .html ouvert), date de session, côté matin / soir, notifications « toast ».
// Ce qui doit survivre au passage d'une page à l'autre est gardé dans sessionStorage
// (propre à l'onglet, effacé à sa fermeture).
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { today } from '../utils/format.js';
import { isStandalone, pageHref, standalonePage } from '../pages.config.js';

const UICtx = createContext(null);

const ss = {
  get(k, d) { try { const v = sessionStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { v == null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* stockage bloqué */ } },
};
/** Message affiché à l'arrivée sur la page suivante (après une redirection). */
export const flash = (msg, error = false) => ss.set('rhx_toast', { msg, error, id: Date.now() });

/** Page affichée : déclarée par le fichier HTML (<body data-page="virtuels">). */
export const currentPage = () => (isStandalone() ? standalonePage() : (typeof document !== 'undefined' && document.body?.dataset.page) || 'login');

export function UIProvider({ children }) {
  const [page, setPage] = useState(currentPage);
  // Version fichier unique : changement de vue par l'ancre, sans recharger la page.
  useEffect(() => {
    if (!isStandalone()) return undefined;
    const on = () => {
      setPage(standalonePage());
      const t = ss.get('rhx_toast', null);
      if (t) { ss.set('rhx_toast', null); setToast(t); }
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const [date, setDateState] = useState(() => ss.get('rhx_date', null) || today());
  const [side, setSideState] = useState(() => ss.get('rhx_side', null) || (new Date().getHours() < 12 ? 'o' : 'c'));
  // Notification laissée par la page précédente (ex. « Message envoyé » avant redirection).
  const [toast, setToast] = useState(() => { const t = ss.get('rhx_toast', null); ss.set('rhx_toast', null); return t; });
  const [proofDraft, setDraftState] = useState(() => ss.get('rhx_proof_draft', null));

  const setDate = useCallback((d) => { ss.set('rhx_date', d); setDateState(d); }, []);
  const setSide = useCallback((s) => { ss.set('rhx_side', s); setSideState(s); }, []);
  const setProofDraft = useCallback((d) => { ss.set('rhx_proof_draft', d); setDraftState(d); }, []);

  const notify = useCallback((msg, error = false) => {
    setToast({ msg, error, id: Date.now() });
  }, []);
  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 3400);
    return () => clearTimeout(t);
  }, [toast]);

  /** Ouvre une autre page HTML ; un message éventuel s'affichera à l'arrivée. */
  const go = useCallback((p, message) => {
    if (message) ss.set('rhx_toast', { msg: message, error: false, id: Date.now() });
    window.location.href = pageHref(p);
  }, []);
  const value = useMemo(() => ({ page, go, date, setDate, side, setSide, toast, notify, proofDraft, setProofDraft }), [page, go, date, setDate, side, setSide, toast, notify, proofDraft, setProofDraft]);
  return <UICtx.Provider value={value}>{children}</UICtx.Provider>;
}

export const useUI = () => useContext(UICtx);
