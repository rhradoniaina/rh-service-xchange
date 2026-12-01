// Page « Simulateur au guichet » : outil des AGENTS (menu réservé au rôle agent).
// Le gérant n'y a pas accès : il gère les grilles et le barème dans Tarifs & Commissions.
import SimulateurGuichet from '../components/simulateur/SimulateurGuichet.jsx';
import PunchPanel from '../components/pointage/PunchPanel.jsx';
import { useAuth } from '../store/AuthStore.jsx';

export default function SimulateurPage() {
  const auth = useAuth();
  return (
    <>
      {!auth.punchToday.start && <PunchPanel />}
      <SimulateurGuichet title="Simulateur au guichet" />
    </>
  );
}
