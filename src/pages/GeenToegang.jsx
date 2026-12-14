import { useAuth } from '../lib/auth';
import { LogoMark } from '../components/Logo';

export default function GeenToegang() {
  const { access, signOut } = useAuth();
  const geblokkeerd = access && !access.active;
  return (
    <div className="center-screen">
      <div className="mini-card">
        <div className="mini-logo"><LogoMark /></div>
        <h1>{geblokkeerd ? 'Account geblokkeerd' : 'Nog geen functie'}</h1>
        <p>
          {geblokkeerd
            ? 'Uw account is geblokkeerd. Neem contact op met de directeur.'
            : 'Uw account heeft nog geen functie gekregen. Vraag de directeur om u een functie te geven.'}
        </p>
        <button className="btn" onClick={signOut}>Uitloggen</button>
      </div>
    </div>
  );
}
