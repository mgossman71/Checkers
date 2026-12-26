import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../store/auth';
import { api } from '../lib/api';
import { AuthShell } from './Login';

export function Register() {
  const { register, status } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState<{ openRegistration: boolean } | null>(null);
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.registrationMode().then(setMode).catch(() => setMode({ openRegistration: false }));
  }, []);

  if (status === 'authed') return <Navigate to="/lobby" replace />;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (password.length < 8) return setError('Password must be at least 8 characters.');
    setBusy(true);
    try {
      await register(username, email, password, inviteCode.trim() || undefined);
      navigate('/lobby');
    } catch (err: any) {
      setError(err.message || 'Registration failed');
    } finally {
      setBusy(false);
    }
  }

  const needsInvite = mode && !mode.openRegistration;

  return (
    <AuthShell title="Join the crew" subtitle={needsInvite ? 'The tower is invite-only. Enter the code you were given.' : 'It takes a few seconds.'}>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className="field-label">Username</label>
          <input className="input mt-1.5" value={username} onChange={(e) => setUsername(e.target.value)} autoFocus autoComplete="username" />
        </div>
        <div>
          <label className="field-label">Email</label>
          <input className="input mt-1.5" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        </div>
        <div>
          <label className="field-label">Password</label>
          <input className="input mt-1.5" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" placeholder="At least 8 characters" />
        </div>
        {needsInvite && (
          <div>
            <label className="field-label">Invite code</label>
            <input className="input mt-1.5 uppercase tracking-widest font-mono" value={inviteCode} onChange={(e) => setInviteCode(e.target.value)} placeholder="e.g. 9F3A2C7B" />
          </div>
        )}
        {error && <div className="text-sm text-clay bg-clay/15 border border-clay/40 rounded-lg px-3 py-2">{error}</div>}
        <button className="btn btn-primary w-full" disabled={busy}>
          {busy ? 'Creating…' : 'Create account'}
        </button>
        <div className="text-sm text-muted text-center">
          Already have an account?{' '}
          <Link to="/login" className="text-gold font-medium hover:underline">
            Sign in
          </Link>
        </div>
      </form>
    </AuthShell>
  );
}
