import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './lib/auth';
import { MODULES } from './lib/modules';
import Layout from './components/Layout';
import Login from './pages/Login';
import WachtwoordInstellen from './pages/WachtwoordInstellen';
import Accountactiveren from './pages/Accountactiveren';
import Dashboard from './pages/Dashboard';
import Beheer from './pages/Beheer';
import Binnenkort from './pages/Binnenkort';
import GeenToegang from './pages/GeenToegang';
import Projecten from './pages/Projecten';
import ProjectDetail from './pages/ProjectDetail';
import Planning from './pages/Planning';
import Personeel from './pages/Personeel';
import Presentie from './pages/Presentie';
import Dagrapporten from './pages/Dagrapporten';
import Materialen from './pages/Materialen';
import Gereedschap from './pages/Gereedschap';
import Wagenpark from './pages/Wagenpark';
import Documenten from './pages/Documenten';
import Offertes from './pages/Offertes';
import Facturen from './pages/Facturen';
import OrderDetail from './pages/OrderDetail';
import Financien from './pages/Financien';
import Rapportages from './pages/Rapportages';
import Profiel from './components/Profiel';

// Modules die al een eigen scherm hebben; de rest toont "komt in fase …".
const KLAAR = ['dashboard', 'instellingen', 'projecten', 'planning', 'personeel', 'presentie', 'dagrapporten',
  'materialen', 'gereedschap', 'wagenpark', 'documenten', 'offertes', 'facturen', 'financien', 'rapportages'];

function Laden() {
  return (
    <div className="center-screen" role="status">
      <div className="spinner" aria-hidden="true" />
      <span>Laden…</span>
    </div>
  );
}

// Alleen voor ingelogde gebruikers met een functie en een geldig wachtwoord.
function Beveiligd({ children }) {
  const { session, access, accessError, loading, recovery, refreshAccess, signOut } = useAuth();
  const location = useLocation();

  if (loading) return <Laden />;
  if (!session) return <Navigate to="/inloggen" replace state={{ from: location.pathname }} />;
  if (recovery) return <Navigate to="/wachtwoord-instellen" replace />;
  if (!access && accessError) {
    return (
      <div className="center-screen">
        <div className="mini-card">
          <h1>Geen verbinding</h1>
          <p>Uw gegevens konden niet worden opgehaald. Controleer uw internetverbinding.</p>
          <div className="actions">
            <button className="btn" onClick={refreshAccess}>Opnieuw proberen</button>
            <button className="btn secondary" onClick={signOut}>Uitloggen</button>
          </div>
        </div>
      </div>
    );
  }
  if (!access) return <Laden />;
  // Nieuw account (na uitnodiging): eerst activeringscode, naam en wachtwoord.
  if (access.activation_pending || access.must_set_password) return <Navigate to="/account-activeren" replace />;
  if (!access.active || !access.role) return <GeenToegang />;
  if (access.password_expired) return <Navigate to="/wachtwoord-instellen?verlopen=1" replace />;
  return children;
}

// Toont de pagina alleen als de functie deze module mag zien.
function MetRecht({ module, children }) {
  const { canView } = useAuth();
  return canView(module) ? children : <Navigate to="/" replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/inloggen" element={<Login />} />
      <Route path="/wachtwoord-instellen" element={<WachtwoordInstellen />} />
      <Route path="/account-activeren" element={<Accountactiveren />} />
      <Route
        element={
          <Beveiligd>
            <Layout />
          </Beveiligd>
        }
      >
        <Route index element={<Dashboard />} />
        <Route path="profiel" element={<Profiel />} />
        <Route path="beheer" element={<MetRecht module="instellingen"><Beheer /></MetRecht>} />
        <Route path="projecten" element={<MetRecht module="projecten"><Projecten /></MetRecht>} />
        <Route path="projecten/:id" element={<MetRecht module="projecten"><ProjectDetail /></MetRecht>} />
        <Route path="planning" element={<MetRecht module="planning"><Planning /></MetRecht>} />
        <Route path="personeel" element={<MetRecht module="personeel"><Personeel /></MetRecht>} />
        <Route path="presentie" element={<MetRecht module="presentie"><Presentie /></MetRecht>} />
        <Route path="dagrapporten" element={<MetRecht module="dagrapporten"><Dagrapporten /></MetRecht>} />
        <Route path="materialen" element={<MetRecht module="materialen"><Materialen /></MetRecht>} />
        <Route path="gereedschap" element={<MetRecht module="gereedschap"><Gereedschap /></MetRecht>} />
        <Route path="wagenpark" element={<MetRecht module="wagenpark"><Wagenpark /></MetRecht>} />
        <Route path="documenten" element={<MetRecht module="documenten"><Documenten /></MetRecht>} />
        <Route path="offertes" element={<MetRecht module="offertes"><Offertes /></MetRecht>} />
        <Route path="offertes/:id" element={<MetRecht module="offertes"><OrderDetail key="offerte" type="offerte" /></MetRecht>} />
        <Route path="facturen" element={<MetRecht module="facturen"><Facturen /></MetRecht>} />
        <Route path="facturen/:id" element={<MetRecht module="facturen"><OrderDetail key="factuur" type="factuur" /></MetRecht>} />
        <Route path="financien" element={<MetRecht module="financien"><Financien /></MetRecht>} />
        <Route path="rapportages" element={<MetRecht module="rapportages"><Rapportages /></MetRecht>} />
        {MODULES.filter((m) => !KLAAR.includes(m.key)).map((m) => (
          <Route
            key={m.key}
            path={m.path.slice(1)}
            element={<MetRecht module={m.key}><Binnenkort module={m} /></MetRecht>}
          />
        ))}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}