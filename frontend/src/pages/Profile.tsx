import { useEffect, useState } from 'react';
import { useAuth } from '../store/auth';
import { api, type Achievement } from '../lib/api';
import { useApp } from '../store/app';
import { TIME_CONTROLS, TIME_CONTROL_LABELS } from '../lib/format';
import { Copy, Plus } from '../components/icons';

export function Profile() {
  const me = useAuth((s) => s.user);
  const pushToast = useApp((s) => s.pushToast);
  const [ach, setAch] = useState<Achievement[]>([]);
  const [history, setHistory] = useState<{ time_control: string; rating_after: number }[]>([]);
  const [invites, setInvites] = useState<{ code: string; created_at: string; used_by: string | null }[]>([]);
  const [openReg, setOpenReg] = useState<boolean | null>(null);

  useEffect(() => {
    api.achievements().then((r) => setAch(r.achievements));
    api.history().then((r) => setHistory(r.history));
    api.registrationMode().then((r) => setOpenReg(r.openRegistration)).catch(() => {});
    if (me?.role === 'admin') api.invites().then((r) => setInvites(r.invites)).catch(() => {});
  }, [me?.role]);

  if (!me) return null;

  const ratingSeries = (tc: string) => history.filter((h) => h.time_control === tc).map((h) => h.rating_after);
  const earned = ach.filter((a) => a.awarded_at).length;
  const winRate = me.record.gamesPlayed ? Math.round((me.record.wins / me.record.gamesPlayed) * 100) : null;

  function makeInvite() {
    api
      .createInvite()
      .then((r) => {
        setInvites((i) => [{ code: r.code, used_by: null, created_at: new Date().toISOString() }, ...i]);
        pushToast({ title: 'Invite created', message: r.code, kind: 'success' });
      })
      .catch((e) => pushToast({ title: 'Could not create invite', message: e.message, kind: 'error' }));
  }

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="card p-6 flex flex-wrap items-center gap-5">
        <div className="gauge w-20 h-20 font-deco text-3xl text-gold">{me.username[0].toUpperCase()}</div>
        <div>
          <h1 className="font-display text-3xl tracking-wide text-ink">{me.username}</h1>
          <div className="text-sm text-muted">
            {me.role === 'admin' ? 'Administrator' : 'Player'} · member since {new Date(me.createdAt.replace(' ', 'T') + 'Z').toLocaleDateString([], { month: 'long', year: 'numeric' })}
          </div>
        </div>
        <div className="ml-auto flex gap-6 text-center">
          <div>
            <div className="font-display text-2xl text-ink">{me.record.gamesPlayed}</div>
            <div className="text-xs text-muted">Rated games</div>
          </div>
          <div>
            <div className="font-display text-2xl text-ink">
              <span className="text-win">{me.record.wins}</span>·<span className="text-loss">{me.record.losses}</span>·<span className="text-ochre">{me.record.draws}</span>
            </div>
            <div className="text-xs text-muted">W · L · D</div>
          </div>
          {winRate !== null && (
            <div>
              <div className="font-display text-2xl text-ink">{winRate}%</div>
              <div className="text-xs text-muted">Win rate</div>
            </div>
          )}
        </div>
      </div>

      <div className="grid sm:grid-cols-3 gap-3">
        {TIME_CONTROLS.map((tc) => (
          <div key={tc} className="card p-5 text-center">
            <div className="text-xs text-muted font-display uppercase tracking-[0.14em]">{TIME_CONTROL_LABELS[tc]}</div>
            <div className="font-display text-4xl text-ink mt-1">{(me.ratings as Record<string, number>)[tc]}</div>
            <Sparkline data={ratingSeries(tc)} />
          </div>
        ))}
      </div>

      <div className="card p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-xl text-ink">Achievements</h2>
          <span className="text-sm text-muted">
            {earned} of {ach.length} earned
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {ach.map((a) => {
            const got = !!a.awarded_at;
            return (
              <div key={a.slug} className={`rounded-xl border p-3 text-center ${got ? 'border-gold/50 bg-gold/10' : 'border-line bg-paper2/60 opacity-55'}`}>
                <div className={`gauge mx-auto w-12 h-12 text-xl ${got ? '' : 'grayscale'}`}>{a.icon}</div>
                <div className="text-sm font-semibold mt-2 text-ink">{a.title}</div>
                <div className="text-[11.5px] text-muted mt-0.5 leading-snug">{a.description}</div>
              </div>
            );
          })}
        </div>
      </div>

      {me.role === 'admin' && (
        <div className="card p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-display text-xl text-ink">Invite codes</h2>
            <button className="btn btn-secondary !py-1.5" onClick={makeInvite}>
              <Plus width={15} height={15} /> New invite
            </button>
          </div>
          <p className="text-[13px] text-muted mb-3">
            Share a code so a friend can register.{' '}
            {openReg === false ? 'Open registration is off, so a code is required.' : openReg ? 'Open registration is on, so codes are optional.' : ''}
          </p>
          <div className="space-y-2">
            {invites.length === 0 && <div className="text-sm text-muted">No invites yet.</div>}
            {invites.map((iv) => (
              <div key={iv.code} className="flex items-center justify-between rounded-lg border border-line bg-paper2/60 px-3 py-2">
                <code className="font-mono tracking-widest text-green-ink">{iv.code}</code>
                <span className="flex items-center gap-2 text-xs text-muted">
                  {iv.used_by ? `used by ${iv.used_by}` : 'unused'}
                  {!iv.used_by && (
                    <button
                      className="btn btn-ghost !p-1"
                      aria-label="Copy code"
                      onClick={() => navigator.clipboard?.writeText(iv.code).then(() => pushToast({ title: 'Copied', message: iv.code, kind: 'success' }))}
                    >
                      <Copy width={14} height={14} />
                    </button>
                  )}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Sparkline({ data }: { data: number[] }) {
  if (!data || data.length < 2) return <div className="h-8 mt-2 text-[11px] text-muted grid place-items-center">{data.length ? '1 rated game' : 'No rated games yet'}</div>;
  const w = 140;
  const h = 32;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;
  const pts = data.map((v, i) => `${(i / (data.length - 1)) * w},${h - 2 - ((v - min) / range) * (h - 4)}`).join(' ');
  const up = data[data.length - 1] >= data[0];
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-8 mt-2">
      <polyline points={pts} fill="none" stroke={up ? '#7fc2a6' : '#d06046'} strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}
