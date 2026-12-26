import { useEffect, useState } from 'react';
import { api, type PublicUser } from '../lib/api';
import { useAuth } from '../store/auth';
import { TIME_CONTROLS, TIME_CONTROL_LABELS } from '../lib/format';

const MEDALS = ['🥇', '🥈', '🥉'];

export function Leaderboard() {
  const me = useAuth((s) => s.user);
  const [tc, setTc] = useState<string>('blitz');
  const [rows, setRows] = useState<PublicUser[] | null>(null);

  useEffect(() => {
    setRows(null);
    api
      .leaderboard(tc)
      .then((r) => setRows(r.leaderboard))
      .catch(() => setRows([]));
  }, [tc]);

  const ratingOf = (u: PublicUser) => (u.ratings as Record<string, number>)[tc] ?? 1200;

  return (
    <div className="space-y-5 animate-fade-up">
      <div className="flex items-end justify-between flex-wrap gap-3">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl tracking-wide text-ink">Ranks</h1>
          <p className="text-muted mt-1">Elo standings from rated games between players.</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          {TIME_CONTROLS.map((t) => (
            <button key={t} onClick={() => setTc(t)} className={`pill ${tc === t ? 'pill-active' : ''}`}>
              {TIME_CONTROL_LABELS[t]}
            </button>
          ))}
        </div>
      </div>

      <div className="card overflow-hidden">
        <table className="w-full text-[15px]">
          <thead className="bg-paper2/80 text-muted font-display text-[12px] uppercase tracking-[0.14em]">
            <tr>
              <th className="text-left px-5 py-3 font-normal w-14">#</th>
              <th className="text-left px-5 py-3 font-normal">Player</th>
              <th className="text-right px-5 py-3 font-normal">Rating</th>
              <th className="text-right px-5 py-3 font-normal hidden sm:table-cell">W-L-D</th>
            </tr>
          </thead>
          <tbody>
            {rows === null && (
              <tr>
                <td colSpan={4} className="px-5 py-8 text-center text-muted">
                  Loading…
                </td>
              </tr>
            )}
            {rows?.map((u, i) => (
              <tr key={u.id} className={`border-t border-line ${u.id === me?.id ? 'bg-green-soft/60' : ''}`}>
                <td className="px-5 py-3 text-muted font-mono">{MEDALS[i] ?? i + 1}</td>
                <td className="px-5 py-3 font-semibold text-ink">
                  {u.username}
                  {u.id === me?.id && <span className="text-gold text-xs ml-2 font-normal">you</span>}
                </td>
                <td className="px-5 py-3 text-right font-mono text-lg text-ink">{ratingOf(u)}</td>
                <td className="px-5 py-3 text-right text-muted font-mono hidden sm:table-cell">
                  {u.record.wins}-{u.record.losses}-{u.record.draws}
                </td>
              </tr>
            ))}
            {rows?.length === 0 && (
              <tr>
                <td colSpan={4} className="px-5 py-10 text-center text-muted">
                  No rated games at this time control yet. Challenge someone from the lobby.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
