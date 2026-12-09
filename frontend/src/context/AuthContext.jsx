import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import * as api from '../api/api.js';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export const homeFor = (role) =>
  role === 'admin' ? '/admin/dashboard' : role === 'recruiter' ? '/recruiter/dashboard' : '/developer/dashboard';

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [ready, setReady] = useState(false);
  const [startupError, setStartupError] = useState('');
  const [picture, setPicture] = useState(null);

  // After a reload the backend confirms who the stored token belongs to.
  useEffect(() => {
    let alive = true;
    api
      .restoreSession()
      .then((s) => alive && setSession(s))
      .catch((e) => alive && setStartupError(e.message))
      .finally(() => alive && setReady(true));
    const ended = () => setSession(null);
    window.addEventListener('skillora:session-ended', ended);
    return () => {
      alive = false;
      window.removeEventListener('skillora:session-ended', ended);
    };
  }, []);

  // The profile picture belongs to developers and recruiters; it is loaded after every
  // sign-in or reload and cleared on sign-out.
  const uid = session?.user?.id;
  const role = session?.user?.role;
  useEffect(() => {
    setPicture(null);
    if (!uid || (role !== 'developer' && role !== 'recruiter')) return undefined;
    let alive = true;
    api.getPicture().then((p) => alive && setPicture(p)).catch(() => {});
    return () => {
      alive = false;
    };
  }, [uid, role]);

  // Re-read the signed-in user and profile after any change.
  const refresh = useCallback(() => setSession(api.getCurrent()), []);

  const signIn = useCallback(async (email, password, admin = false) => {
    const user = await api.login(email, password, { admin });
    setSession(api.getCurrent());
    return user;
  }, []);

  const signUp = useCallback(async (data) => {
    const user = await api.register(data);
    setSession(api.getCurrent());
    return user;
  }, []);

  const signOut = useCallback(() => {
    api.logout();
    setSession(null);
  }, []);

  // A password change ends the session on the server, so sign out locally too.
  const endSession = useCallback(() => setSession(null), []);

  if (!ready) return <div className="auth-page"><p className="muted" role="status">Loading…</p></div>;

  return (
    <AuthContext.Provider value={{ user: session?.user ?? null, profile: session?.profile ?? null, startupError, picture, setPicture, refresh, signIn, signUp, signOut, endSession }}>
      {children}
    </AuthContext.Provider>
  );
}
