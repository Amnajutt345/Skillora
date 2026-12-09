import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import * as api from '../api/api.js';
import { useToast } from './toast.jsx';
import { Field } from './ui.jsx';

// Password change card. The server ends all sessions on change, so the user signs in again.
export default function ChangePassword({ loginPath = '/login' }) {
  const { endSession } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const [form, setForm] = useState({ current: '', next: '', confirm: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (form.next !== form.confirm) return setError('New passwords do not match.');
    setBusy(true);
    try {
      await api.changePassword(form.current, form.next);
      toast.success('Password changed. Please sign in again.');
      endSession();
      nav(loginPath, { replace: true });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <form className="card stack" onSubmit={submit} noValidate>
      <h2>Change password</h2>
      <Field label="Current password"><input className="in" type="password" autoComplete="current-password" value={form.current} onChange={set('current')} /></Field>
      <Field label="New password" hint="At least 8 characters with an uppercase letter, a lowercase letter, a number and a special character."><input className="in" type="password" autoComplete="new-password" value={form.next} onChange={set('next')} /></Field>
      <Field label="Confirm new password"><input className="in" type="password" autoComplete="new-password" value={form.confirm} onChange={set('confirm')} /></Field>
      {error && <div className="alert err" role="alert">{error}</div>}
      <div className="row"><button className="btn" disabled={busy}>{busy ? 'Changing…' : 'Change password'}</button></div>
    </form>
  );
}
