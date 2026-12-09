import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import * as api from '../api/api.js';
import { Field } from '../components/ui.jsx';

export default function ResetPassword() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const [token, setToken] = useState(params.get('token') || '');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (password !== confirm) return setError('Passwords do not match.');
    setBusy(true);
    try {
      await api.resetPassword(token, password);
      setDone(true);
      setTimeout(() => nav('/login', { replace: true }), 2000);
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };

  return (
    <div className="auth-page">
      <form className="card auth-card" onSubmit={submit} noValidate>
        <b className="brand dark">Skillora</b>
        <h1>Reset password</h1>
        {!params.get('token') && (
          <Field label="Reset token"><input className="in" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" /></Field>
        )}
        <Field label="New password" hint="At least 8 characters with an uppercase letter, a lowercase letter, a number and a special character.">
          <input className="in" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Field label="Confirm new password">
          <input className="in" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </Field>
        {error && <div className="alert err" role="alert">{error}</div>}
        {done && <div className="alert ok" role="status">Password reset. Redirecting to login…</div>}
        <button className="btn" disabled={busy || done}>{busy ? 'Saving…' : 'Reset password'}</button>
        <p className="muted"><Link to="/login">Back to Login</Link></p>
      </form>
    </div>
  );
}
