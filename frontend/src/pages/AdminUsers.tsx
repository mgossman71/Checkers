import { useEffect, useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { api, type AdminUser } from '../lib/api';
import { useAuth } from '../store/auth';
import { useApp } from '../store/app';
import { Plus, X } from '../components/icons';
import { COACH_LEVEL_INFO } from '../components/CoachPanel';
import type { CoachLevel } from '../lib/api';

type Draft = { username: string; email: string; password: string; role: 'admin' | 'player'; coachEnabled: boolean };
const EMPTY: Draft = { username: '', email: '', password: '', role: 'player', coachEnabled: false };

function randomPassword() {
  const alphabet = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint32Array(12));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

/** User management (admins only): add, edit, promote/demote, deactivate, delete. */
export function AdminUsers() {
  const me = useAuth((s) => s.user);
  const bootstrap = useAuth((s) => s.bootstrap);
  const pushToast = useApp((s) => s.pushToast);
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<AdminUser | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  useEffect(() => {
    api
      .adminUsers()
      .then((r) => setUsers(r.users))
      .catch((e) => setError(e.message));
  }, []);

  const counts = useMemo(() => {
    const list = users ?? [];
    return {
      total: list.length,
      active: list.filter((u) => u.isActive).length,
      admins: list.filter((u) => u.role === 'admin' && u.isActive).length,
      coached: list.filter((u) => u.coachEnabled && u.isActive).length,
    };
  }, [users]);

  if (me && me.role !== 'admin') return <Navigate to="/lobby" replace />;

  async function patch(u: AdminUser, body: Parameters<typeof api.adminUpdateUser>[1], okMsg?: string) {
    setBusyId(u.id);
    setError('');
    try {
      const { user } = await api.adminUpdateUser(u.id, body);
      setUsers((list) => list?.map((x) => (x.id === user.id ? user : x)) ?? null);
      if (okMsg) pushToast({ title: okMsg, kind: 'info' });
      if (u.id === me?.id) bootstrap();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusyId(null);
    }
  }

  async function remove(u: AdminUser) {
    if (!confirm(`Delete ${u.username}? This cannot be undone.`)) return;
    setBusyId(u.id);
    setError('');
    try {
      await api.adminDeleteUser(u.id);
      setUsers((list) => list?.filter((x) => x.id !== u.id) ?? null);
      pushToast({ title: `${u.username} deleted`, kind: 'info' });
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusyId(null);
    }
  }

  const changeRole = (u: AdminUser, role: 'admin' | 'player', el: HTMLSelectElement) => {
    if (role === 'admin' && !confirm(`Make ${u.username} an admin? They will be able to manage all users, including you.`)) {
      el.value = u.role;
      return;
    }
    patch(u, { role }, `${u.username} is now ${role === 'admin' ? 'an admin' : 'a player'}`);
  };

  return (
    <div className="space-y-5 animate-fade-up">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl tracking-wide text-ink">Users</h1>
          <p className="text-muted mt-1">
            {counts.total} account{counts.total === 1 ? '' : 's'} · {counts.active} active · {counts.admins} admin{counts.admins === 1 ? '' : 's'} · coach on for {counts.coached}
          </p>
        </div>
        <button className="btn btn-primary" onClick={() => setCreating(true)}>
          <Plus width={16} height={16} /> Add user
        </button>
      </div>

      {error && (
        <div className="flex items-start justify-between gap-3 text-sm text-clay bg-clay/15 border border-clay/40 rounded-lg px-3 py-2">
          <span>{error}</span>
          <button onClick={() => setError('')} aria-label="Dismiss">
            <X width={14} height={14} />
          </button>
        </div>
      )}

      {/* phones: one card per user */}
      <div className="space-y-3 md:hidden">
        {users === null && <div className="card p-4 text-muted">Loading…</div>}
        {users?.map((u) => {
          const self = u.id === me?.id;
          const busy = busyId === u.id;
          return (
            <div key={u.id} className={`card p-4 space-y-3 ${u.isActive ? '' : 'opacity-60'}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-semibold text-ink truncate">
                    {u.username}
                    {self && <span className="text-muted font-normal"> (you)</span>}
                  </div>
                  <div className="text-xs text-muted truncate">{u.email}</div>
                </div>
                <span className={`shrink-0 text-sm ${u.isActive ? 'text-win' : 'text-clay'}`}>{u.isActive ? 'Active' : 'Deactivated'}</span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="field-label">Role</span>
                  <select className="input mt-1 !py-2" value={u.role} disabled={busy || self} onChange={(e) => changeRole(u, e.target.value as 'admin' | 'player', e.target)}>
                    <option value="player">Player</option>
                    <option value="admin">Admin</option>
                  </select>
                </label>
                <label className="block">
                  <span className="field-label">Assistance</span>
                  <select className="input mt-1 !py-2" value={u.coachLevel} disabled={busy || !u.coachEnabled} onChange={(e) => patch(u, { coachLevel: e.target.value as CoachLevel })}>
                    {(Object.keys(COACH_LEVEL_INFO) as CoachLevel[]).map((l) => (
                      <option key={l} value={l}>
                        {COACH_LEVEL_INFO[l].label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <span className="flex items-center gap-2.5 text-sm text-ink2">
                <Switch checked={u.coachEnabled} disabled={busy} label={`Coach for ${u.username}`} onChange={(v) => patch(u, { coachEnabled: v }, `Coach ${v ? 'enabled' : 'disabled'} for ${u.username}`)} />
                Game coach
              </span>
              <div className="flex justify-end gap-1">
                <button className="btn btn-ghost !py-1.5 !px-2.5" disabled={busy} onClick={() => setEditing(u)}>
                  Edit
                </button>
                {!self && (
                  <button className="btn btn-ghost !py-1.5 !px-2.5" disabled={busy} onClick={() => patch(u, { isActive: !u.isActive }, `${u.username} ${u.isActive ? 'deactivated' : 'reactivated'}`)}>
                    {u.isActive ? 'Deactivate' : 'Reactivate'}
                  </button>
                )}
                {!self && (
                  <button className="btn btn-ghost !py-1.5 !px-2.5 !text-clay" disabled={busy} onClick={() => remove(u)}>
                    Delete
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="card overflow-hidden hidden md:block">
        <div className="overflow-x-auto">
          <table className="w-full text-[15px]">
            <thead>
              <tr className="text-left border-b border-line">
                {['User', 'Role', 'Status', 'Coach', 'Assistance', 'Games', ''].map((h) => (
                  <th key={h} className="px-4 py-3 font-display text-[12px] font-normal uppercase tracking-[0.14em] text-muted whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {users === null && (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-muted">
                    Loading…
                  </td>
                </tr>
              )}
              {users?.map((u) => {
                const self = u.id === me?.id;
                const busy = busyId === u.id;
                return (
                  <tr key={u.id} className={`border-b border-line/60 last:border-0 ${u.isActive ? '' : 'opacity-60'}`}>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-ink">
                        {u.username}
                        {self && <span className="text-muted font-normal"> (you)</span>}
                      </div>
                      <div className="text-xs text-muted">{u.email}</div>
                    </td>
                    <td className="px-4 py-3">
                      <select
                        className={`input !py-1.5 !w-auto pr-8 ${u.role === 'admin' ? '!border-gold/60 text-green-ink' : ''}`}
                        value={u.role}
                        disabled={busy || self}
                        aria-label={`Role for ${u.username}`}
                        title={self ? "You can't change your own role" : 'Admins can manage users and invite codes'}
                        onChange={(e) => changeRole(u, e.target.value as 'admin' | 'player', e.target)}
                      >
                        <option value="player">Player</option>
                        <option value="admin">Admin</option>
                      </select>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className={u.isActive ? 'text-win' : 'text-clay'}>{u.isActive ? 'Active' : 'Deactivated'}</span>
                    </td>
                    <td className="px-4 py-3">
                      <Switch checked={u.coachEnabled} disabled={busy} label={`Coach for ${u.username}`} onChange={(v) => patch(u, { coachEnabled: v }, `Coach ${v ? 'enabled' : 'disabled'} for ${u.username}`)} />
                    </td>
                    <td className="px-4 py-3">
                      <select
                        className="input !py-1.5 !w-auto pr-8"
                        value={u.coachLevel}
                        disabled={busy || !u.coachEnabled}
                        title={u.coachEnabled ? 'Starting level. The player can change it from the coach panel.' : 'Enable the coach first'}
                        onChange={(e) => patch(u, { coachLevel: e.target.value as CoachLevel })}
                      >
                        {(Object.keys(COACH_LEVEL_INFO) as CoachLevel[]).map((l) => (
                          <option key={l} value={l}>
                            {COACH_LEVEL_INFO[l].label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3 font-mono text-ink2">{u.gamesPlayed}</td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1.5 whitespace-nowrap">
                        <button className="btn btn-ghost !py-1 !px-2.5" disabled={busy} onClick={() => setEditing(u)}>
                          Edit
                        </button>
                        {!self && (
                          <button className="btn btn-ghost !py-1 !px-2.5" disabled={busy} onClick={() => patch(u, { isActive: !u.isActive }, `${u.username} ${u.isActive ? 'deactivated' : 'reactivated'}`)}>
                            {u.isActive ? 'Deactivate' : 'Reactivate'}
                          </button>
                        )}
                        {!self && (
                          <button className="btn btn-ghost !py-1 !px-2.5 !text-clay" disabled={busy} onClick={() => remove(u)}>
                            Delete
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card p-5 text-sm text-ink2 space-y-2">
        <h2 className="font-display text-ink">About the coach</h2>
        <p>
          The coach is off by default. Switch it on for a player and they get a coach panel during their games. The level you set is where they start, and players can change it any
          time:
        </p>
        <ul className="space-y-1">
          {(Object.keys(COACH_LEVEL_INFO) as CoachLevel[]).map((l) => (
            <li key={l}>
              <b className="text-ink">{COACH_LEVEL_INFO[l].label}:</b> {COACH_LEVEL_INFO[l].description}
            </li>
          ))}
        </ul>
        <p className="text-muted">The coach works in every game, rated games against other players included, so you can use it as a handicap to even out games between new and seasoned players.</p>
      </div>

      <div className="card p-5 text-sm text-ink2 space-y-1.5">
        <h2 className="font-display text-ink">Guard rails</h2>
        <p>You can't demote, deactivate or delete yourself, and there is always at least one active admin.</p>
        <p>Players with games on record are deactivated rather than deleted, so their games and ratings are kept. Deactivating someone signs them out everywhere immediately.</p>
      </div>

      {creating && (
        <UserForm
          title="Add user"
          initial={EMPTY}
          isNew
          onCancel={() => setCreating(false)}
          onSave={async (d) => {
            const { user } = await api.adminCreateUser(d);
            setUsers((list) => [...(list ?? []), user].sort((a, b) => a.username.localeCompare(b.username)));
            setCreating(false);
            pushToast({ title: `${user.username} added`, message: 'Share their username and password with them.', kind: 'info' });
          }}
        />
      )}
      {editing && (
        <UserForm
          title={`Edit ${editing.username}`}
          initial={{ username: editing.username, email: editing.email, password: '', role: editing.role, coachEnabled: editing.coachEnabled }}
          lockRole={editing.id === me?.id}
          onCancel={() => setEditing(null)}
          onSave={async (d) => {
            const body: Parameters<typeof api.adminUpdateUser>[1] = {};
            if (d.username !== editing.username) body.username = d.username;
            if (d.email !== editing.email) body.email = d.email;
            if (d.role !== editing.role) body.role = d.role;
            if (d.coachEnabled !== editing.coachEnabled) body.coachEnabled = d.coachEnabled;
            if (d.password) body.password = d.password;
            const { user } = await api.adminUpdateUser(editing.id, body);
            setUsers((list) => list?.map((x) => (x.id === user.id ? user : x)) ?? null);
            setEditing(null);
            pushToast({ title: `${user.username} updated`, kind: 'info' });
            if (user.id === me?.id) bootstrap();
          }}
        />
      )}
    </div>
  );
}

function Switch({ checked, onChange, disabled, label }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors disabled:opacity-50 ${checked ? 'bg-green border-green' : 'bg-paper2 border-line2'}`}
    >
      <span className={`inline-block h-[18px] w-[18px] rounded-full bg-ink shadow transition-transform ${checked ? 'translate-x-[22px]' : 'translate-x-[3px]'}`} />
    </button>
  );
}

function UserForm({ title, initial, isNew = false, lockRole = false, onSave, onCancel }: { title: string; initial: Draft; isNew?: boolean; lockRole?: boolean; onSave: (d: Draft) => Promise<void>; onCancel: () => void }) {
  const [d, setD] = useState<Draft>(initial);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPw, setShowPw] = useState(isNew);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if ((isNew || d.password) && d.password.length < 8) return setError('Password must be at least 8 characters.');
    setBusy(true);
    try {
      await onSave(d);
    } catch (err: any) {
      setError(err.message || 'Save failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-black/60 backdrop-blur-[2px] p-4 animate-pop-in" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <form onSubmit={submit} className="card w-full max-w-md p-5 sm:p-6 space-y-4 max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl text-ink">{title}</h2>
          <button type="button" className="btn btn-ghost !p-1.5" onClick={onCancel} aria-label="Close">
            <X width={16} height={16} />
          </button>
        </div>
        <div>
          <label className="field-label">Username</label>
          <input className="input mt-1.5" value={d.username} onChange={(e) => set('username', e.target.value)} required autoFocus={isNew} />
        </div>
        <div>
          <label className="field-label">Email</label>
          <input className="input mt-1.5" type="email" value={d.email} onChange={(e) => set('email', e.target.value)} required />
        </div>
        <div>
          <div className="flex items-center justify-between">
            <label className="field-label">{isNew ? 'Password' : 'Reset password'}</label>
            <button
              type="button"
              className="text-xs text-green-ink hover:underline"
              onClick={() => {
                set('password', randomPassword());
                setShowPw(true);
              }}
            >
              Generate
            </button>
          </div>
          <input
            className="input mt-1.5 font-mono"
            type={showPw ? 'text' : 'password'}
            value={d.password}
            onChange={(e) => set('password', e.target.value)}
            placeholder={isNew ? 'At least 8 characters' : 'Leave blank to keep the current password'}
            required={isNew}
            autoComplete="new-password"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="field-label">Role</label>
            <select className="input mt-1.5" value={d.role} disabled={lockRole} onChange={(e) => set('role', e.target.value as Draft['role'])} title={lockRole ? "You can't change your own role" : undefined}>
              <option value="player">Player</option>
              <option value="admin">Admin</option>
            </select>
          </div>
          <div>
            <label className="field-label">Game coach</label>
            <label className="mt-1.5 flex h-[44px] items-center gap-2.5 text-ink2">
              <Switch checked={d.coachEnabled} onChange={(v) => set('coachEnabled', v)} label="Game coach" />
              {d.coachEnabled ? 'Enabled' : 'Disabled'}
            </label>
          </div>
        </div>
        {error && <div className="text-sm text-clay bg-clay/15 border border-clay/40 rounded-lg px-3 py-2">{error}</div>}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className="btn btn-secondary" onClick={onCancel}>
            Cancel
          </button>
          <button className="btn btn-primary" disabled={busy}>
            {busy ? 'Saving…' : isNew ? 'Add user' : 'Save changes'}
          </button>
        </div>
      </form>
    </div>
  );
}
