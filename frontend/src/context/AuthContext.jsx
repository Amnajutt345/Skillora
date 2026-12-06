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
    <AuthContext.Provider value={{ user: session?.user ?? null, profile: session?.profile ?? null, startupError, refresh, signIn, signUp, signOut, endSession }}>
      {children}
    </AuthContext.Provider>
  );
}
