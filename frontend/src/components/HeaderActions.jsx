import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import * as api from '../api/api.js';
import { fmtDate } from './ui.jsx';
import Avatar from './Avatar.jsx';

// Closes a popup on outside click or Escape and gives focus back to its button.
function usePopup() {
  const [open, setOpen] = useState(false);
  const wrap = useRef(null);
  const button = useRef(null);

  const close = useCallback((refocus = false) => {
    setOpen(false);
    if (refocus) button.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => wrap.current && !wrap.current.contains(e.target) && setOpen(false);
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close(true);
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, close]);

  return { open, setOpen, close, wrap, button };
}

const BellIcon = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
    <path d="M13.7 21a2 2 0 0 1-3.4 0" />
  </svg>
);

const UserIcon = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" />
  </svg>
);

// Only developers receive notifications today (recruiter decisions on applications).
// Recruiters and admins have none, so their list is simply empty.
export function NotificationMenu({ role, profile }) {
  const { open, setOpen, close, wrap, button } = usePopup();
  const [items, setItems] = useState(null);
  const hasInbox = role === 'developer' && !!profile?.id;

  const toggle = async () => {
    const next = !open;
    setOpen(next);
    if (next) {
      try {
        setItems(hasInbox ? await api.listNotifications(profile.id) : []);
      } catch {
        setItems([]);
      }
    }
  };

  return (
    <div className="popup-wrap" ref={wrap}>
      <button
        ref={button}
        type="button"
        className="icon-btn"
        aria-label="Notifications"
        aria-haspopup="true"
        aria-expanded={open}
        onClick={toggle}
      >
        <BellIcon />
      </button>
      {open && (
        <div className="popup notif-popup" role="region" aria-label="Notifications">
          <div className="popup-title">Notifications</div>
          {items === null ? (
            <p className="popup-empty muted">Loading…</p>
          ) : items.length === 0 ? (
            <p className="popup-empty muted">No notifications</p>
          ) : (
            <ul className="notif-list">
              {items.slice(0, 6).map((n) => (
                <li key={n.id} className={n.read ? '' : 'unread'}>
                  <b>{n.type}</b>
                  <span>{n.message}</span>
                  <small className="muted">{fmtDate(n.sentAt)}</small>
                </li>
              ))}
            </ul>
          )}
          {hasInbox && (
            <Link className="popup-link" to="/developer/notifications" onClick={() => close()}>
              View all notifications
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

// `links` are the role's existing pages: [{ to, label }]. Logout opens a confirmation.
// `avatar` is true for developers and recruiters (profile picture or initials); admins keep the plain icon.
export function ProfileMenu({ name, email, picture, avatar, links, onLogout }) {
  const { open, setOpen, close, wrap, button } = usePopup();
  const menu = useRef(null);

  useEffect(() => {
    if (open) menu.current?.querySelector('[role="menuitem"]')?.focus();
  }, [open]);

  const onMenuKey = (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = [...menu.current.querySelectorAll('[role="menuitem"]')];
    const at = items.indexOf(document.activeElement);
    const next = e.key === 'ArrowDown' ? (at + 1) % items.length : (at - 1 + items.length) % items.length;
    items[next]?.focus();
  };

  return (
    <div className="popup-wrap" ref={wrap}>
      <button
        ref={button}
        type="button"
        className={`icon-btn ${avatar ? 'avatar-btn' : ''}`}
        aria-label="Profile menu"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {avatar ? <Avatar src={picture} name={name} size="sm" /> : <UserIcon />}
      </button>
      {open && (
        <div className="popup profile-popup" role="menu" aria-label="Profile" ref={menu} onKeyDown={onMenuKey}>
          <div className={`profile-id ${avatar ? 'with-avatar' : ''}`}>
            {avatar && <Avatar src={picture} name={name} size="md" />}
            <div className="profile-id-text">
              <b>{name || 'Account'}</b>
              {email && <span className="muted">{email}</span>}
            </div>
          </div>
          {links.map((l) => (
            <Link key={l.to} to={l.to} role="menuitem" className="menu-item" onClick={() => close()}>
              {l.label}
            </Link>
          ))}
          <button
            type="button"
            role="menuitem"
            className="menu-item"
            onClick={() => {
              close();
              onLogout();
            }}
          >
            Logout
          </button>
        </div>
      )}
    </div>
  );
}
