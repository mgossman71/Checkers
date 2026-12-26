import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, type GameSummary } from '../lib/api';
import { END_REASON_TEXT, TIME_CONTROL_LABELS, levelName, resultText, timeAgo } from '../lib/format';
import { useAuth } from '../store/auth';
import { CogToken } from '../components/icons';

export function History() {
  const me = useAuth((s) => s.user);
  const [games, setGames] = useState<GameSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    api
      .games()
      .then((r) => setGames(r.games))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-5 animate-fade-up">
      <div>
        <h1 className="font-display text-3xl sm:text-4xl tracking-wide text-ink">Your games</h1>
        <p className="text-muted mt-1">Open any game to replay it move by move and get the Automaton's review.</p>
      </div>
      {loading ? (
        <div className="text-muted">Loading…</div>
      ) : games.length === 0 ? (
        <div className="card p-8 text-center text-muted">No games yet. Head to the lobby to play.</div>
      ) : (
        <div className="space-y-2">
          {games.map((g) => {
            const live = g.status === 'active';
            const r = live ? '…' : resultText(g.result, me?.id ?? null, g.brassId);
            const tone = r === 'W' ? 'text-win bg-verdigris/15 border-verdigris/40' : r === 'L' ? 'text-loss bg-clay/15 border-clay/30' : 'text-muted bg-paper2 border-line2';
            const mine = g.brassId === me?.id ? 'brass' : 'iron';
            const opp = (g.brassId === me?.id ? g.ironUsername : g.brassUsername) ?? 'Opponent';
            return (
              <button key={g.id} onClick={() => navigate(live ? `/game/${g.id}` : `/history/${g.id}`)} className="card card-hover w-full px-4 py-3 flex items-center gap-4 text-left">
                <span className={`w-9 h-9 shrink-0 grid place-items-center rounded-lg border text-sm font-bold ${tone}`}>{r}</span>
                <CogToken side={mine} size={28} className="shrink-0 hidden sm:block" />
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-ink truncate">
                    vs {opp}
                    {g.vsComputer && <span className="text-muted text-xs ml-1.5 font-normal">({levelName(g.computerLevel)})</span>}
                  </div>
                  <div className="text-[13px] text-muted mt-0.5">
                    {live ? 'In progress' : END_REASON_TEXT[g.endReason ?? ''] ? `By ${END_REASON_TEXT[g.endReason ?? '']}` : 'Finished'} · {TIME_CONTROL_LABELS[g.timeControl] ?? g.timeControl} ·{' '}
                    {g.rated ? 'rated' : 'casual'} · {g.plyCount} moves
                  </div>
                </div>
                <div className="text-xs text-muted shrink-0">{timeAgo(g.endedAt || g.createdAt)}</div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
