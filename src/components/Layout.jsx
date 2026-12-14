import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { ChevronsLeft, Eye, LogOut, Menu } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { BOTTOM_NAV, GROUPS, MODULES, ROLE_LABELS, moduleByKey } from '../lib/modules';
import { LogoMark } from './Logo';
import Avatar from './Avatar';

function readCollapsed() {
  try { return localStorage.getItem('ggtech_menu_ingeklapt') === '1'; } catch { return false; }
}

export default function Layout() {
  const { access, role, level, canView, signOut, avatarUrl, displayName } = useAuth();
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [open, setOpen] = useState(false); // menu op de telefoon
  const location = useLocation();

  useEffect(() => setOpen(false), [location.pathname]);

  const toggleCollapsed = () => {
    setCollapsed((c) => {
      try { localStorage.setItem('ggtech_menu_ingeklapt', c ? '0' : '1'); } catch { /* geen opslag */ }
      return !c;
    });
  };

  const current = MODULES.find((m) => (m.path === '/' ? location.pathname === '/' : location.pathname.startsWith(m.path)));
  const readOnly = current && level(current.key) === 'Z';
  // Menu volgt de rechten: B = bewerken, Z = alleen inzien (met oogje), – = niet zichtbaar.
  const bottom = (BOTTOM_NAV[role] ?? []).filter(canView);

  return (
    <div className={`app${collapsed ? ' collapsed' : ''}`}>
      <aside className={`sidebar${open ? ' open' : ''}`} aria-label="Hoofdmenu">
        <div className="brand">
          <div className="logo-mark"><LogoMark /></div>
          <div className="brand-txt">
            <strong>GGTECH</strong>
            <small>Meten is weten</small>
          </div>
          <button className="collapse" onClick={toggleCollapsed} aria-label="Menu in- of uitklappen" title="Menu in- of uitklappen">
            <ChevronsLeft size={16} />
          </button>
        </div>

        <nav>
          {GROUPS.map(([group, keys]) => {
            const visible = keys.filter(canView);
            if (!visible.length) return null;
            return (
              <div className="nav-group" key={group}>
                <div className="nav-label">{group}</div>
                {visible.map((key) => {
                  const m = moduleByKey[key];
                  const Icon = m.icon;
                  const ro = level(key) === 'Z';
                  return (
                    <NavLink
                      key={key}
                      to={m.path}
                      end={m.path === '/'}
                      className={({ isActive }) => `nav-btn${isActive ? ' active' : ''}`}
                      title={ro ? `${m.label} (alleen inzien)` : m.label}
                    >
                      <Icon size={18} aria-hidden="true" />
                      <span className="nav-txt">{m.label}</span>
                      {ro && <span className="ro" aria-label="alleen inzien"><Eye size={14} /></span>}
                    </NavLink>
                  );
                })}
              </div>
            );
          })}
        </nav>

        <Link to="/profiel" className="sidebar-foot" title="Mijn profiel">
          Ingelogd als {access?.full_name || access?.email}
          <br />
          {ROLE_LABELS[role]} · <u>Mijn profiel</u>
        </Link>
      </aside>
      {open && <button className="scrim" aria-label="Menu sluiten" onClick={() => setOpen(false)} />}

      <main className="main">
        <header className="topbar">
          <div className="top-left">
            <button className="mobile-menu" onClick={() => setOpen(true)} aria-label="Menu openen">
              <Menu size={22} />
            </button>
            <div className="crumb">
              GGTECH <span className="crumb-sep">/</span> <b>{current?.label ?? (location.pathname === '/profiel' ? 'Mijn profiel' : 'Dashboard')}</b>
            </div>
          </div>
          <div className="user">
            <Link to="/profiel" className="user-link" title="Mijn profiel">
              <Avatar url={avatarUrl} name={access?.full_name || access?.email} size={32} />
              <span className="user-txt">
                <b>{displayName}</b>
                <span>{ROLE_LABELS[role]}</span>
              </span>
            </Link>
            <button className="logout" onClick={signOut} title="Uitloggen">
              <LogOut size={14} /> <span>Uitloggen</span>
            </button>
          </div>
        </header>

        <section className="content">
          {readOnly && (
            <div className="ro-banner">
              <Eye size={16} />
              <span>U kunt <b>{current.label}</b> inzien. Iets laten aanpassen? Vraag het de directeur.</span>
            </div>
          )}
          <Outlet />
        </section>
      </main>

      <nav className="bottom-nav" aria-label="Snelmenu">
        {bottom.map((key) => {
          const m = moduleByKey[key];
          const Icon = m.icon;
          return (
            <NavLink key={key} to={m.path} end={m.path === '/'} className={({ isActive }) => (isActive ? 'active' : '')}>
              <Icon size={20} aria-hidden="true" />
              <span>{key === 'presentie' ? 'Presentie' : m.label}</span>
            </NavLink>
          );
        })}
        <button onClick={() => setOpen(true)}>
          <Menu size={20} aria-hidden="true" />
          <span>Meer</span>
        </button>
      </nav>
    </div>
  );
}