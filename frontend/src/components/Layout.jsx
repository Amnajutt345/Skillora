import { useEffect, useState } from 'react';
import { NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { homeFor, useAuth } from '../context/AuthContext.jsx';
import { Confirm } from './ui.jsx';
import Logo from './Logo.jsx';
import { NotificationMenu, ProfileMenu } from './HeaderActions.jsx';

// Sidebar: role navigation only. Profile, settings, notifications and logout live in the header.
const NAV = {
  developer: [
    ['/developer/dashboard', 'Dashboard'],
    ['/developer/cv', 'Upload CV'],
    ['/developer/github', 'GitHub Repositories'],
    ['/developer/analysis', 'Analysis and Skill Sheet'],
    ['/developer/jobs', 'Job Recommendations'],
    ['/developer/skill-recommendations', 'Skill Recommendations'],
    ['/developer/applications', 'My Applications'],
  ],
  recruiter: [
    ['/recruiter/dashboard', 'Dashboard'],
    ['/recruiter/profile', 'Company Profile'],
    ['/recruiter/jobs', 'Manage Jobs'],
    ['/recruiter/jobs/new', 'Create Job'],
    ['/recruiter/developers', 'Developer Recommendations'],
  ],
  admin: [
    ['/admin/dashboard', 'Dashboard'],
    ['/admin/developers', 'Manage Developers'],
    ['/admin/companies', 'Manage Companies'],
    ['/admin/skills', 'Manage Skills'],
    ['/admin/statistics', 'Statistics'],
  ],
};

// Profile-menu entries point at pages the role already has. The admin portal has no
// profile or settings page, so its menu only offers Logout.
const MENU_LINKS = {
  developer: [
    { to: '/developer/view', label: 'View Profile' },
    { to: '/developer/settings', label: 'Settings' },
  ],
  recruiter: [
    { to: '/recruiter/profile', label: 'View Profile' },
    { to: '/recruiter/settings', label: 'Settings' },
  ],
  admin: [],
};

const ROLE_LABEL = { admin: 'Admin portal', developer: 'Developer', recruiter: 'Recruiter' };

export default function Layout({ role }) {
  const { user, profile, picture, signOut } = useAuth();
  const nav = useNavigate();
  const location = useLocation();
  const [asking, setAsking] = useState(false);
  const [drawer, setDrawer] = useState(false);

  // Close the mobile drawer after navigating, and on Escape.
  useEffect(() => setDrawer(false), [location.pathname]);
  useEffect(() => {
    if (!drawer) return undefined;
    const onKey = (e) => e.key === 'Escape' && setDrawer(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawer]);

  if (!user) return <Navigate to={role === 'admin' ? '/admin/login' : '/login'} replace />;
  if (user.role !== role) return <Navigate to="/" replace />;

  const name = profile?.fullName || profile?.recruiterName || user.name || '';
  return (
    <div className="shell">
      <nav id="sidebar" className={`sidebar ${drawer ? 'open' : ''}`} aria-label={`${role} navigation`}>
        <Logo to={homeFor(role)} tone="light" />
        {NAV[role].map(([to, label]) => (
          <NavLink key={to} to={to} end={to === '/recruiter/jobs'} className={({ isActive }) => (isActive ? 'on' : '')}>
            {label}
          </NavLink>
        ))}
      </nav>
      {drawer && <div className="drawer-backdrop" onClick={() => setDrawer(false)} aria-hidden="true" />}
      <div className="content">
        <header className="topbar dash-bar">
          <div className="bar-left">
            <button
              type="button"
              className="icon-btn menu-toggle"
              aria-label={drawer ? 'Close navigation' : 'Open navigation'}
              aria-expanded={drawer}
              aria-controls="sidebar"
              onClick={() => setDrawer((d) => !d)}
            >
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                {drawer ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
              </svg>
            </button>
            <span className="muted">{ROLE_LABEL[role]}</span>
          </div>
          <div className="bar-right">
            <NotificationMenu role={role} profile={profile} />
            <ProfileMenu name={name} email={user.email} picture={picture} avatar={role !== 'admin'} links={MENU_LINKS[role]} onLogout={() => setAsking(true)} />
          </div>
        </header>
        <main className="main">
          <Outlet />
        </main>
      </div>
      {asking && (
        <Confirm
          title="Log out"
          message="Are you sure you want to log out?"
          confirmLabel="Logout"
          showClose={false}
          onCancel={() => setAsking(false)}
          onConfirm={() => {
            signOut();
            nav(role === 'admin' ? '/admin/login' : '/login', { replace: true });
          }}
        />
      )}
    </div>
  );
}
