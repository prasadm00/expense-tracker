import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { ErrorMsg } from '../components/ui.jsx';

export default function Login() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState('login');
  const [needsSetup, setNeedsSetup] = useState(false);
  const [form, setForm] = useState({ username: '', name: '', password: '', inviteCode: '' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  useEffect(() => {
    api.get('/auth/status').then((r) => { if (r.needsSetup) { setNeedsSetup(true); setMode('register'); } }).catch(() => {});
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === 'login') await login(form.username, form.password);
      else await register(form.username, form.name, form.password, form.inviteCode);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const title = mode === 'login' ? 'Sign in to your account' : needsSetup ? 'Set up the owner account' : 'Create your account';
  return (
    <div className="auth-wrap">
      <form className="card auth" onSubmit={submit}>
        <h1>💰 Expense Tracker</h1>
        <p className="muted">{title}</p>
        <ErrorMsg error={error} />
        <label>User ID
          <input value={form.username} onChange={set('username')} autoComplete="username" required minLength={3} maxLength={30} autoFocus />
        </label>
        {mode === 'register' && (
          <label>Name (optional)
            <input value={form.name} onChange={set('name')} autoComplete="name" maxLength={60} />
          </label>
        )}
        <label>Password
          <input type="password" value={form.password} onChange={set('password')} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required minLength={mode === 'register' ? 8 : 1} maxLength={72} />
        </label>
        {mode === 'register' && <small className="muted">At least 8 characters with a letter and a number.</small>}
        {mode === 'register' && (
          <>
            <label>{needsSetup ? 'Setup token (only if the server asks for one)' : 'Invitation code'}
              <input value={form.inviteCode} onChange={set('inviteCode')} autoComplete="off" required={!needsSetup} maxLength={100} spellCheck={false} />
            </label>
            <small className="muted">
              {needsSetup
                ? 'You are creating the first account. It becomes the owner who can invite others.'
                : 'The code from the owner is used once, only to create your account. You will not need it to sign in later.'}
            </small>
          </>
        )}
        <button className="primary" disabled={busy}>{busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : needsSetup ? 'Create owner account' : 'Create account'}</button>
        {!needsSetup && (
          <button type="button" className="link" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(null); }}>
            {mode === 'login' ? 'Have an invitation code? Create an account' : 'Have an account? Sign in'}
          </button>
        )}
      </form>
    </div>
  );
}
