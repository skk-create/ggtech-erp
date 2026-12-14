import { useAuth } from '../lib/auth';

// Plek voor modules die in fase 2–4 worden gebouwd.
const FASE = {
  projecten: 2, planning: 2, dagrapporten: 2, personeel: 2, presentie: 2,
  materialen: 3, gereedschap: 3, wagenpark: 3, documenten: 3,
  offertes: 4, facturen: 4, financien: 4, rapportages: 4,
};

export default function Binnenkort({ module }) {
  const { canEdit } = useAuth();
  const Icon = module.icon;
  return (
    <>
      <div className="page-head">
        <div>
          <h1>{module.label}</h1>
          <p className="sub">Deze module wordt gebouwd in fase {FASE[module.key]}.</p>
        </div>
      </div>
      <div className="card empty-state">
        <Icon size={36} aria-hidden="true" />
        <p>
          Hier komt {module.label.toLowerCase()}. U heeft straks{' '}
          <b>{canEdit(module.key) ? 'bekijk- en bewerkrechten' : 'alleen leesrechten'}</b> op deze module.
        </p>
      </div>
    </>
  );
}
