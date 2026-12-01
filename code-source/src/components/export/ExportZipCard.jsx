// Bouton / carte d'export ZIP. Administrateur : base complète. Agent : ses propres données.
import { useState } from 'react';
import Icon from '../ui/Icon.jsx';
import { useApp } from '../../store/AppStore.jsx';
import { useAuth } from '../../store/AuthStore.jsx';
import { useUI } from '../../store/UIStore.jsx';
import { buildExportFiles } from '../../services/exportZip.js';
import { createZip, downloadZip } from '../../services/zip.js';
import { exportBackup } from '../../services/persistence.js';
import { today } from '../../utils/format.js';

export function useExportZip() {
  const app = useApp();
  const auth = useAuth();
  return async () => {
    const admin = auth.isAdmin;
    const files = buildExportFiles({
      users: app.users, pdvs: app.pdvs, allDays: app.allDays, tx: app.tx, calcBy: app.calcBy, punches: app.punches,
      proofs: app.proofs, tarifs: app.tarifs, bareme: app.bareme, audit: app.audit, activity: app.activity, affect: app.meta.affectations?.value || {},
    }, admin ? 'admin' : 'agent', auth.user, admin ? await exportBackup() : undefined);
    const bytes = await createZip(files);
    const who = admin ? 'base-complete' : (auth.user.matricule || 'agent');
    downloadZip(`RHX_${who}_${today()}.zip`, bytes);
    await auth.audit('export', `Export ZIP ${admin ? 'de la base complète' : 'personnel'} par ${auth.user.nom} (${files.length} fichiers)`);
    return files.length;
  };
}

export default function ExportZipCard({ compact }) {
  const auth = useAuth();
  const ui = useUI();
  const run = useExportZip();
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try { const n = await run(); ui.notify(`Archive ZIP téléchargée (${n} fichiers)`); } catch (e) { ui.notify(`Export impossible : ${e.message || e}`, true); } finally { setBusy(false); }
  };
  const btn = <button type="button" className="btn g" disabled={busy} onClick={go}><Icon name="down" />{busy ? 'Préparation…' : auth.isAdmin ? 'Exporter toute la base (ZIP)' : 'Exporter mes données (ZIP)'}</button>;
  if (compact) return btn;
  return (
    <div className="card between export-card">
      <div><div className="h3 sm"><Icon name="down" /> Export ZIP</div>
        <p className="sub">{auth.isAdmin
          ? 'Registres de transactions, historique des shifts, états de caisse, billetage, grilles et barème configurés, entraide, preuves, journal + sauvegarde complète restaurable.'
          : 'Vos transactions, vos shifts et les états de caisse de vos journées, en fichiers Excel (CSV). Les données restent aussi enregistrées sur ce poste.'}</p></div>
      {btn}
    </div>
  );
}
