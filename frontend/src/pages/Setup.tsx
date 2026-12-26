import { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../store/auth';
import { AuthShell } from './Login';

/** First-run setup: create the first admin account. Only works while the database has no users. */
export function Setup() {
  const { status, setup } = useAuth();
  const navigate = useNavigate();
  const [needsSetup, setNeedsSetup] = useState<boolean | null>(null);
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.setupStatus().then((r) => setNeedsSetup(r.needsSetup)).catch(() => setNeedsSetup(false));
  }, []);

  if (status === 'authed') return <Navigate to="/lobby" replace />;
  if (needsSetup === false) return <Navigate to="/login" replace />;
  if (needsSetup === null) return null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (password.length < 8) return setError('Password must be at least 8 characters.');
    if (password !== confirm) return setError('The passwords do not match.');
    setBusy(true);
    try {
      await setup(username, email, password);
      navigate('/admin/users');
    } catch (err: any) {
      setError(err.message || 'Setup failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell title="Wind the clock" subtitle="Create the first admin account. You can add everyone else from Admin → Users.">
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className="field-label">Username</label>
          <input className="input mt-1.5" value={username} onChange={(e) => setUsername(e.target.value)} autoFocus autoComplete="username" required />
        </div>
        <div>
          <label className="field-label">Email</label>
          <input className="input mt-1.5" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
        </div>
        <div>
          <label className="field-label">Password</label>
          <input className="input mt-1.5" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required />
        </div>
        <div>
          <label className="field-label">Confirm password</label>
          <input className="input mt-1.5" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required />
        </div>
        {error && <div className="text-sm text-clay bg-clay/15 border border-clay/40 rounded-lg px-3 py-2">{error}</div>}
        <button className="btn btn-primary w-full" disabled={busy}>
          {busy ? 'Creating…' : 'Create admin account'}
        </button>
      </form>
    </AuthShell>
  );
}
