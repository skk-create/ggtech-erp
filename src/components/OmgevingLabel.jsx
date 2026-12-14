// Oranje label bovenaan zolang de app met de TEST-database werkt (VITE_OMGEVING=test in .env.staging).
// In de live versie staat deze variabele niet en is er niets te zien.
const IS_TEST = import.meta.env.VITE_OMGEVING === 'test';

if (IS_TEST && typeof document !== 'undefined' && !document.title.startsWith('[TEST]')) {
  document.title = `[TEST] ${document.title}`;
}

export default function OmgevingLabel() {
  if (!IS_TEST) return null;
  return <div className="omgeving-label" role="status">TESTOMGEVING</div>;
}