import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Board } from '../components/Board';
import { api, type Analysis, type GameSummary, type LiveMove } from '../lib/api';
import { START_FEN, type Side } from '../lib/checkers';
import { END_REASON_TEXT, SIDE_NAME, TIME_CONTROL_LABELS, levelName } from '../lib/format';
import { useAuth } from '../store/auth';
import { useApp } from '../store/app';
import { ArrowLeft, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, CogToken, Copy } from '../components/icons';

const QUALITY: Record<string, { label: string; tone: string }> = {
  inaccuracy: { label: '?!', tone: 'text-ochre' },
  mistake: { label: '?', tone: 'text-copper' },
  blunder: { label: '??', tone: 'text-clay' },
};

export function Replay() {
  const { id } = useParams();
  const gameId = Number(id);
  const me = useAuth((s) => s.user);
  const pushToast = useApp((s) => s.pushToast);
  const [game, setGame] = useState<(GameSummary & { pdn: string | null }) | null>(null);
  const [events, setEvents] = useState<LiveMove[]>([]);
  const [idx, setIdx] = useState(0);
  const [error, setError] = useState('');
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [analyzing, setAnalyzing] = useState(false);

  useEffect(() => {
    if (!gameId) return;
    api
      .game(gameId)
      .then((r) => {
        setGame(r.game);
        setEvents(r.events);
        setIdx(r.events.length);
      })
      .catch((e) => setError(e.message));
  }, [gameId]);

  // arrow keys step through the game
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.key === 'ArrowLeft') setIdx((i) => Math.max(0, i - 1));
      if (e.key === 'ArrowRight') setIdx((i) => Math.min(events.length, i + 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [events.length]);

  const fen = idx === 0 ? START_FEN : events[idx - 1]?.fenAfter ?? START_FEN;
  const last = idx > 0 ? events[idx - 1] : null;
  const mySide: Side = game && game.ironId === me?.id ? 'iron' : 'brass';
  const quality = useMemo(() => new Map(analysis?.moves.map((m) => [m.ply, m]) ?? []), [analysis]);

  function analyze() {
    setAnalyzing(true);
    api
      .gameAnalysis(gameId)
      .then((r) => setAnalysis(r.analysis))
      .catch((e) => pushToast({ title: 'Review failed', message: e.message, kind: 'error' }))
      .finally(() => setAnalyzing(false));
  }

  if (error) return <div className="card p-6 text-clay">{error}</div>;
  if (!game) return <div className="text-muted">Loading game…</div>;

  const winner = game.result;
  const cur = last ? quality.get(last.ply) : undefined;

  return (
    <div className="grid lg:grid-cols-[1fr_340px] gap-5 items-start">
      <div className="space-y-3">
        <Board fen={fen} orientation={mySide} canMove={false} lastMove={last ? { path: last.path, captures: last.captures } : null} />
        <div className="card !rounded-xl p-3 flex items-center gap-2">
          <button className="btn btn-secondary !px-2.5 !py-2" onClick={() => setIdx(0)} disabled={idx === 0} aria-label="Start">
            <ChevronsLeft />
          </button>
          <button className="btn btn-secondary !px-2.5 !py-2" onClick={() => setIdx((i) => Math.max(0, i - 1))} disabled={idx === 0} aria-label="Previous move">
            <ChevronLeft />
          </button>
          <input type="range" min={0} max={events.length} value={idx} onChange={(e) => setIdx(Number(e.target.value))} className="flex-1 accent-[#d4a54a]" />
          <button className="btn btn-secondary !px-2.5 !py-2" onClick={() => setIdx((i) => Math.min(events.length, i + 1))} disabled={idx >= events.length} aria-label="Next move">
            <ChevronRight />
          </button>
          <button className="btn btn-secondary !px-2.5 !py-2" onClick={() => setIdx(events.length)} disabled={idx >= events.length} aria-label="End">
            <ChevronsRight />
          </button>
        </div>
      </div>

      <div className="space-y-3">
        <div className="card p-4">
          <Link to="/history" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
            <ArrowLeft width={15} height={15} /> All games
          </Link>
          <div className="mt-2 space-y-1.5">
            {(['brass', 'iron'] as Side[]).map((s) => (
              <div key={s} className="flex items-center gap-2.5">
                <CogToken side={s} size={26} king={winner === s} />
                <span className={`font-semibold ${winner === s ? 'text-win' : 'text-ink'}`}>{s === 'brass' ? game.brassUsername : game.ironUsername}</span>
                <span className="text-xs text-muted">{SIDE_NAME[s]}</span>
              </div>
            ))}
          </div>
          <div className="text-[13px] text-muted mt-2">
            {TIME_CONTROL_LABELS[game.timeControl] ?? game.timeControl} · {game.vsComputer ? `vs ${levelName(game.computerLevel)}` : game.rated ? 'rated' : 'casual'}
          </div>
          {game.status === 'finished' && (
            <div className="mt-2 text-[15px] text-ink2">
              {winner === 'draw' ? 'Drawn' : winner ? `${SIDE_NAME[winner]} won` : 'No result'}
              {game.endReason ? ` by ${END_REASON_TEXT[game.endReason] ?? game.endReason}` : ''}
            </div>
          )}
          {game.pdn && (
            <button
              className="btn btn-ghost !px-2 !py-1 mt-2 text-[13px]"
              onClick={() => {
                navigator.clipboard?.writeText(game.pdn ?? '').then(() => pushToast({ title: 'PDN copied', message: 'Paste it into any checkers program.', kind: 'success' }));
              }}
            >
              <Copy width={14} height={14} /> Copy PDN
            </button>
          )}
        </div>

        <div className="card p-4">
          <div className="font-display text-ink mb-2">Moves</div>
          <div className="flex flex-wrap gap-1.5 max-h-64 overflow-auto">
            <button onClick={() => setIdx(0)} className={`px-2 py-1 rounded-md text-sm font-mono border ${idx === 0 ? 'bg-green-soft border-gold/40 text-green-ink' : 'bg-paper2 border-line text-ink2 hover:border-line2'}`}>
              start
            </button>
            {events.map((e, i) => {
              const q = quality.get(e.ply);
              const mark = q ? QUALITY[q.quality] : undefined;
              return (
                <button
                  key={i}
                  onClick={() => setIdx(i + 1)}
                  className={`px-2 py-1 rounded-md text-sm font-mono border ${idx === i + 1 ? 'bg-green-soft border-gold/40 text-green-ink' : 'bg-paper2 border-line text-ink2 hover:border-line2'}`}
                >
                  {e.side === 'brass' ? `${Math.floor(i / 2) + 1}. ` : ''}
                  {e.notation}
                  {e.crowned && <span className="text-gold"> ♛</span>}
                  {mark && <span className={`ml-0.5 font-bold ${mark.tone}`}>{mark.label}</span>}
                </button>
              );
            })}
          </div>
          {cur && cur.best && cur.quality !== 'best' && cur.quality !== 'good' && (
            <div className="mt-3 text-[13px] text-ink2 rounded-lg border border-line2 bg-paper2/60 px-3 py-2">
              <span className={QUALITY[cur.quality]?.tone}>{cur.quality[0].toUpperCase() + cur.quality.slice(1)}.</span> The Automaton preferred <span className="font-mono text-ink">{cur.best}</span>.
            </div>
          )}
        </div>

        {game.status === 'finished' && (
          <div className="card p-4">
            <div className="font-display text-ink mb-3">The Automaton's review</div>
            {analysis ? (
              <div className="space-y-2">
                {(['brass', 'iron'] as Side[]).map((s) => (
                  <div key={s} className="grid grid-cols-[auto_1fr_1fr_1fr] items-center gap-2 text-center">
                    <CogToken side={s} size={24} />
                    <Stat label="Accuracy" value={`${analysis[s].accuracy}%`} tone="text-ink" />
                    <Stat label="Mistakes" value={analysis[s].mistakes} tone="text-copper" />
                    <Stat label="Blunders" value={analysis[s].blunders} tone="text-clay" />
                  </div>
                ))}
                <p className="text-[12px] text-muted pt-1">Marks in the move list: ?! inaccuracy · ? mistake · ?? blunder.</p>
              </div>
            ) : (
              <button className="btn btn-primary w-full" onClick={analyze} disabled={analyzing}>
                {analyzing ? 'The Automaton is studying the game…' : 'Review this game'}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function Stat({ label, value, tone = 'text-ink' }: { label: string; value: string | number; tone?: string }) {
  return (
    <div className="rounded-lg border border-line bg-paper2/60 py-2">
      <div className={`font-display text-lg ${tone}`}>{value}</div>
      <div className="text-[11px] text-muted">{label}</div>
    </div>
  );
}
