import { useState } from 'react';
import { Link } from 'react-router-dom';
import * as api from '../api/api.js';
import { Field } from '../components/ui.jsx';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    setBusy(true);
    try {
      setMessage(await api.forgotPassword(email));
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };

  return (
    <div className="auth-page">
      <form className="card auth-card" onSubmit={submit} noValidate>
        <b className="brand dark">Skillora</b>
        <h1>Forgot password</h1>
        <p className="muted">Enter your account email. If it exists, we send a link to choose a new password. The link works for 30 minutes.</p>
        <Field label="Email address">
          <input className="in" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        {error && <div className="alert err" role="alert">{error}</div>}
        {message && <div className="alert ok" role="status">{message}</div>}
        <button className="btn" disabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</button>
        <p className="muted"><Link to="/reset-password">I already have a reset token</Link> · <Link to="/login">Back to Login</Link></p>
      </form>
    </div>
  );
}
