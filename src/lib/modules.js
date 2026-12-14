import {
  LayoutDashboard, ClipboardList, CalendarDays, Users, Clock, Package, Wrench, Truck,
  FileText, Receipt, BarChart3, ClipboardCheck, Folder, PieChart, SlidersHorizontal,
} from 'lucide-react';

// key = module-naam in de database (role_permissions.module)
export const MODULES = [
  { key: 'dashboard',    label: 'Dashboard',              path: '/',             icon: LayoutDashboard },
  { key: 'projecten',    label: 'Projecten',              path: '/projecten',    icon: ClipboardList },
  { key: 'planning',     label: 'Planning',               path: '/planning',     icon: CalendarDays },
  { key: 'dagrapporten', label: 'Dagrapporten',           path: '/dagrapporten', icon: ClipboardCheck },
  { key: 'personeel',    label: 'Personeel',              path: '/personeel',    icon: Users },
  { key: 'presentie',    label: 'Presentie & Loon',       path: '/presentie',    icon: Clock },
  { key: 'materialen',   label: 'Materialen',             path: '/materialen',   icon: Package },
  { key: 'gereedschap',  label: 'Gereedschap & Machines', path: '/gereedschap',  icon: Wrench },
  { key: 'wagenpark',    label: 'Wagenpark',              path: '/wagenpark',    icon: Truck },
  { key: 'offertes',     label: 'Offertes',               path: '/offertes',     icon: FileText },
  { key: 'facturen',     label: 'Facturen',               path: '/facturen',     icon: Receipt },
  { key: 'financien',    label: 'Financiën',              path: '/financien',    icon: BarChart3 },
  { key: 'documenten',   label: 'Documenten',             path: '/documenten',   icon: Folder },
  { key: 'rapportages',  label: 'Rapportages',            path: '/rapportages',  icon: PieChart },
  { key: 'instellingen', label: 'Beheer',                 path: '/beheer',       icon: SlidersHorizontal },
];

export const moduleByKey = Object.fromEntries(MODULES.map((m) => [m.key, m]));

export const GROUPS = [
  ['Overzicht', ['dashboard']],
  ['Werkplek', ['projecten', 'planning', 'dagrapporten']],
  ['Werkers', ['personeel', 'presentie']],
  ['Middelen', ['materialen', 'gereedschap', 'wagenpark']],
  ['Kapitaal', ['offertes', 'facturen', 'financien']],
  ['Archief', ['documenten', 'rapportages']],
  ['Beheer', ['instellingen']],
];

// Onderbalk op de telefoon: vier onderdelen per functie, daarna "Meer".
export const BOTTOM_NAV = {
  directeur: ['dashboard', 'projecten', 'offertes', 'financien'],
  finance: ['dashboard', 'facturen', 'financien', 'presentie'],
  admin: ['dashboard', 'projecten', 'materialen', 'offertes'],
  voorman: ['dashboard', 'projecten', 'planning', 'dagrapporten'],
  tekenaar: ['dashboard', 'projecten', 'planning', 'documenten'],
};

export const ROLE_LABELS = {
  directeur: 'Directeur',
  finance: 'Finance',
  admin: 'Admin',
  voorman: 'Voorman',
  tekenaar: 'Tekenaar',
};
