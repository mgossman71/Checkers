import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../store/auth';
import { api } from '../lib/api';
import { CogToken, Emblem } from '../components/icons';

export function AuthShell({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <div className="min-h-full grid lg:grid-cols-2">
      <aside className="hidden lg:flex flex-col justify-between bg-[#0d0906]/40 backdrop-blur-[1px] text-paper p-12 relative overflow-hidden">
        <div className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 h-72 w-2/3 rounded-full bg-[#f0a948] opacity-20 blur-3xl" />
        <div className="pointer-events-none absolute inset-6 border border-gold/25 rounded-lg" />
        <Link to="/login" className="flex items-center gap-3 relative">
          <Emblem width={46} height={46} />
          <span className="leading-none">
            <span className="block font-deco font-bold text-2xl tracking-[0.04em]">Clocktower</span>
            <span className="block font-display text-xs tracking-[0.5em] text-gold uppercase mt-1">Checkers</span>
          </span>
        </Link>
        <div className="relative">
          <div className="flex items-end gap-3 mb-6">
            <CogToken side="brass" size={64} />
            <CogToken side="iron" king size={64} />
          </div>
          <h2 className="font-display text-[2.6rem] leading-[1.12] max-w-md">The Cog Crew against the Iron Legion.</h2>
          <p className="mt-4 text-paper/70 max-w-sm text-lg">
            Rated duels with friends, a tireless Automaton to test you, and every jump played out on a brass-and-walnut board high in the clocktower.
          </p>
        </div>
        <div className="flex items-center gap-3 text-paper/50 text-sm relative">
          <span className="rule max-w-[64px]" />
          Wound daily since the first tick
          <span className="rule max-w-[64px]" />
        </div>
      </aside>

      <main className="flex items-center justify-center p-6">
        <div className="card w-full max-w-sm p-8">
          <div className="lg:hidden flex items-center gap-2.5 mb-8">
            <Emblem width={38} height={38} />
            <span className="leading-none">
              <span className="block font-deco font-bold text-lg text-ink">Clocktower</span>
              <span className="block font-display text-[10px] tracking-[0.45em] text-gold uppercase">Checkers</span>
            </span>
          </div>
          <h1 className="font-display text-3xl tracking-wide text-ink">{title}</h1>
          {subtitle && <p className="text-muted mt-2">{subtitle}</p>}
          <div className="mt-7">{children}</div>
        </div>
      </main>
    </div>
  );
}

export function Login() {
  const { login, status } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // A brand-new install has no users yet: send the visitor to first-run setup.
  useEffect(() => {
    api.setupStatus().then((r) => r.needsSetup && navigate('/setup', { replace: true })).catch(() => {});
  }, []);

  if (status === 'authed') return <Navigate to="/lobby" replace />;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await login(username, password);
      navigate('/lobby');
    } catch (err: any) {
      setError(err.message || 'Login failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell title="Welcome back" subtitle="Sign in to climb the tower.">
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className="field-label">Username</label>
          <input className="input mt-1.5" value={username} onChange={(e) => setUsername(e.target.value)} autoFocus autoComplete="username" />
        </div>
        <div>
          <label className="field-label">Password</label>
          <input className="input mt-1.5" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
        </div>
        {error && <div className="text-sm text-clay bg-clay/15 border border-clay/40 rounded-lg px-3 py-2">{error}</div>}
        <button className="btn btn-primary w-full" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
        <div className="text-sm text-muted text-center">
          Don&apos;t have an account?{' '}
          <Link to="/register" className="text-gold font-medium hover:underline">
            Register
          </Link>
        </div>
      </form>
    </AuthShell>
  );
}
