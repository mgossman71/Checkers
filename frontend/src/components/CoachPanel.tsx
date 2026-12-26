import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, type CoachAdvice, type CoachFeedback, type CoachGameReview, type CoachLevel, type MoveQuality } from '../lib/api';
import { parseFen, type Side } from '../lib/checkers';
import { useAuth } from '../store/auth';
import type { BoardArrow, BoardMark } from './Board';
import { FlatBoard } from './FlatBoard';
import { Bulb, GearIcon } from './icons';

export const COACH_LEVEL_INFO: Record<CoachLevel, { label: string; short: string; description: string }> = {
  off: { label: 'Off', short: 'Off', description: 'The coach stays quiet.' },
  feedback: { label: 'Feedback', short: 'Feedback', description: 'Grades each move after you play it and shows what was better. Ask for a hint when stuck.' },
  guided: { label: 'Guided', short: 'Guided', description: 'Also warns when a piece can be jumped, and highlights the pieces worth moving.' },
  full: { label: 'Show moves', short: 'Show moves', description: 'Also draws the moves the coach would play as arrows, to help you spot patterns.' },
};

const QUALITY_STYLE: Record<MoveQuality, { label: string; cls: string; icon: string }> = {
  best: { label: 'Best', cls: 'text-win border-win/40 bg-win/10', icon: '★' },
  good: { label: 'Good', cls: 'text-win border-win/30 bg-win/5', icon: '✓' },
  inaccuracy: { label: 'Inaccuracy', cls: 'text-ochre border-ochre/40 bg-ochre/10', icon: '?!' },
  mistake: { label: 'Mistake', cls: 'text-clay border-clay/40 bg-clay/10', icon: '?' },
  blunder: { label: 'Blunder', cls: 'text-clay border-clay/60 bg-clay/20', icon: '??' },
};

export const ARROW_BEST = 'rgba(127, 224, 160, 0.85)';
const ARROW_ALT = 'rgba(236, 203, 124, 0.6)';
const ARROW_PLAYED = 'rgba(214, 74, 46, 0.8)';

/**
 * Drives the coach during a game. The Game page tells it the position and turn; it fetches advice
 * when it's the player's move, grades the player's moves, and hands back board overlays
 * (arrows along suggested moves + rings around pieces).
 */
export function useCoach(opts: { gameId: number; fen: string | null; myTurn: boolean; live: boolean; finished: boolean }) {
  const { gameId, fen, myTurn, live, finished } = opts;
  const user = useAuth((s) => s.user);
  const setUser = useAuth((s) => s.setUser);
  const enabled = !!user?.coach?.enabled;
  const level: CoachLevel = user?.coach?.level ?? 'guided';
  const active = enabled && level !== 'off' && live;

  const [advice, setAdvice] = useState<CoachAdvice | null>(null);
  const [adviceFen, setAdviceFen] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<(CoachFeedback & { fenBefore: string }) | null>(null);
  const [thinking, setThinking] = useState(false);
  const [error, setError] = useState('');
  const [review, setReview] = useState<CoachGameReview | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const reqId = useRef(0);

  const fetchAdvice = useCallback(
    async (hint = false) => {
      if (!fen || !active) return;
      const id = ++reqId.current;
      setThinking(true);
      setError('');
      try {
        const r = await api.coachAdvise(fen, gameId, hint);
        if (id !== reqId.current) return; // the position moved on
        setAdvice(r.advice);
        setAdviceFen(fen);
      } catch (e: any) {
        if (id === reqId.current) setError(e.message);
      } finally {
        if (id === reqId.current) setThinking(false);
      }
    },
    [fen, active, gameId, level],
  );

  // New position: drop stale advice; fetch fresh advice on my move (levels above feedback).
  useEffect(() => {
    reqId.current++;
    setAdvice(null);
    setAdviceFen(null);
    setThinking(false);
    if (myTurn && active && level !== 'feedback') fetchAdvice(false);
  }, [fen, myTurn, active, level]);

  /** Call right after the player makes a move. */
  const gradeMove = useCallback(
    (fenBefore: string, path: number[]) => {
      if (!active) return;
      setFeedback(null);
      api
        .coachReview(fenBefore, path, gameId)
        .then((r) => r.feedback && setFeedback({ ...r.feedback, fenBefore }))
        .catch(() => {});
    },
    [active, gameId],
  );

  const changeLevel = useCallback(
    async (l: CoachLevel) => {
      if (!user) return;
      setUser({ ...user, coach: { enabled: true, level: l } }); // optimistic
      try {
        setUser((await api.setCoachLevel(l)).user);
      } catch (e: any) {
        setError(e.message);
      }
    },
    [user, setUser],
  );

  const loadReview = useCallback(async () => {
    setReviewing(true);
    setError('');
    try {
      setReview((await api.coachGameReview(gameId)).review);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setReviewing(false);
    }
  }, [gameId]);

  useEffect(() => {
    setReview(null);
    setFeedback(null);
  }, [gameId]);

  // Board overlays for the current position only.
  const overlays = useMemo(() => {
    const arrows: BoardArrow[] = [];
    const marks: BoardMark[] = [];
    if (!advice || adviceFen !== fen || !myTurn) return { arrows, marks };
    for (const t of advice.threats) if (t.squares[0] && t.severity !== 'info') marks.push({ square: t.squares[0], kind: 'threat' });
    if (level !== 'full') for (const sq of advice.focusSquares) if (!marks.some((m) => m.square === sq)) marks.push({ square: sq, kind: 'focus' });
    advice.suggestions.forEach((s, i) => arrows.push({ path: s.path, color: i === 0 ? ARROW_BEST : ARROW_ALT }));
    return { arrows, marks };
  }, [advice, adviceFen, fen, myTurn, level]);

  return { enabled, level, active, advice, feedback, thinking, error, review, reviewing, fetchAdvice, gradeMove, changeLevel, loadReview, overlays, finished, fen };
}

export type CoachState = ReturnType<typeof useCoach>;

export function CoachPanel({ coach, myTurn, mySide }: { coach: CoachState; myTurn: boolean; mySide: Side | null }) {
  const { enabled, level, advice, feedback, thinking, error, review, reviewing, finished, fen } = coach;
  if (!enabled) return null;

  return (
    <div className="card p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="gauge h-8 w-8 text-gold">
            <GearIcon width={15} height={15} className={thinking ? 'animate-spin-slow' : ''} />
          </span>
          <div>
            <div className="font-display text-ink leading-tight">The Coach</div>
            <div className="text-[11px] text-muted leading-tight">your engineer at the bench</div>
          </div>
        </div>
        {thinking && <span className="text-xs text-gold animate-pulse">thinking…</span>}
      </div>

      <div>
        <div className="grid grid-cols-4 gap-1 rounded-[7px] border border-line2 bg-paper2 p-1" role="radiogroup" aria-label="How much help">
          {(Object.keys(COACH_LEVEL_INFO) as CoachLevel[]).map((l) => (
            <button
              key={l}
              role="radio"
              aria-checked={level === l}
              onClick={() => coach.changeLevel(l)}
              className={`rounded-[5px] px-1.5 py-1.5 text-[12px] font-semibold leading-tight transition-colors ${level === l ? 'bg-green text-[#2a1a08]' : 'text-muted hover:text-ink hover:bg-surface'}`}
            >
              {COACH_LEVEL_INFO[l].short}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted mt-1.5 leading-snug">{COACH_LEVEL_INFO[level].description}</p>
      </div>

      {error && <div className="text-xs text-clay bg-clay/10 border border-clay/30 rounded-md px-2.5 py-1.5">{error}</div>}

      {level !== 'off' && !finished && (
        <>
          {feedback && <FeedbackCard fb={feedback} mySide={mySide} />}

          {myTurn && advice && (
            <div className="space-y-2">
              {advice.threats.map((t, i) => (
                <div
                  key={i}
                  className={`text-sm rounded-lg border px-3 py-2 ${
                    t.severity === 'danger' ? 'border-clay/60 bg-clay/15 text-ink' : t.severity === 'warning' ? 'border-ochre/50 bg-ochre/10 text-ink' : 'border-line bg-paper2/60 text-ink2'
                  }`}
                >
                  {t.severity === 'danger' ? '⚠ ' : ''}
                  {t.message}
                </div>
              ))}
              {advice.suggestions.length > 0 && (
                <div className="rounded-lg border border-line bg-paper2/60 px-3 py-2.5">
                  <div className="field-label mb-1.5">{advice.suggestions.length > 1 ? 'Moves the coach would consider' : 'The coach would play'}</div>
                  <ol className="space-y-1.5">
                    {advice.suggestions.map((s, i) => (
                      <li key={s.notation} className="text-sm leading-snug">
                        <span className={`font-mono font-semibold ${i === 0 ? 'text-win' : 'text-gold'}`}>{s.notation}</span>
                        <span className="text-ink2">: {s.reasons.join(', ')}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
              {level !== 'full' && advice.nudge && (
                <div className="rounded-lg border border-gold/40 bg-gold/10 px-3 py-2.5">
                  <div className="field-label mb-1 !text-gold">What to look for</div>
                  <div className="text-sm text-ink">{advice.nudge}</div>
                  {advice.focusSquares.length > 0 && advice.suggestions.length === 0 && (
                    <div className="mt-1.5 text-xs text-ink2">
                      <span className="text-gold">◯</span> Pieces worth a look: {describePieces(fen, advice.focusSquares)}
                    </div>
                  )}
                </div>
              )}
              {advice.evaluation && <div className="text-xs text-muted">{advice.evaluation.summary}</div>}
              {advice.tip && <div className="text-xs text-ink2 italic">{advice.tip}</div>}
            </div>
          )}

          {myTurn && level !== 'full' && (
            <button className="btn btn-secondary w-full !py-1.5" disabled={thinking} onClick={() => coach.fetchAdvice(true)}>
              <Bulb width={15} height={15} /> {level === 'feedback' ? 'Hint: which piece?' : 'Show the best move'}
            </button>
          )}
          {!myTurn && !feedback && <div className="text-sm text-muted">The coach will chip in on your move.</div>}
        </>
      )}

      {finished && level !== 'off' && (
        <div className="space-y-2.5">
          {feedback && !review && <FeedbackCard fb={feedback} mySide={mySide} />}
          {!review ? (
            <button className="btn btn-primary w-full" disabled={reviewing} onClick={coach.loadReview}>
              {reviewing ? 'The coach is reviewing your game…' : 'Review this game with the coach'}
            </button>
          ) : (
            <GameReview review={review} mySide={mySide} />
          )}
        </div>
      )}
    </div>
  );
}

function FeedbackCard({ fb, mySide }: { fb: CoachFeedback & { fenBefore: string }; mySide: Side | null }) {
  const st = QUALITY_STYLE[fb.quality];
  const showBoard = fb.best && (fb.quality === 'inaccuracy' || fb.quality === 'mistake' || fb.quality === 'blunder');
  return (
    <div className={`rounded-lg border px-3 py-2.5 ${st.cls}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="font-semibold">
          <span className="font-mono mr-1.5">{fb.notation}</span>
          {fb.headline}
        </div>
        <span className="shrink-0 rounded-full border border-current/40 px-2 py-0.5 text-[11px] font-bold">
          {st.icon} {st.label}
        </span>
      </div>
      {fb.details.length > 0 && (
        <ul className="mt-1.5 space-y-1 text-sm text-ink2">
          {fb.details.map((d, i) => (
            <li key={i}>{d}</li>
          ))}
        </ul>
      )}
      {showBoard && <MiniBoard fen={fb.fenBefore} best={fb.best!.path} played={fb.path} orientation={mySide ?? 'brass'} />}
    </div>
  );
}

const noop = () => {};

/** Small board showing the position before the move: red = what you played, green = the better move. */
function MiniBoard({ fen, best, played, orientation }: { fen: string; best: number[]; played: number[]; orientation: Side }) {
  return (
    <div className="mt-2.5">
      <div className="mx-auto w-[220px]">
        <FlatBoard
          width={220}
          fen={fen}
          orientation={orientation}
          movable={[]}
          selectedPath={[]}
          nextHops={{}}
          forced={[]}
          nudge={0}
          lastMove={null}
          arrows={[
            { path: played, color: ARROW_PLAYED },
            { path: best, color: ARROW_BEST },
          ]}
          onSquareClick={noop}
          onDragStart={noop}
          onDrop={noop}
        />
      </div>
      <div className="mt-1 flex justify-center gap-3 text-[11px] text-muted">
        <span>
          <span className="text-clay">━</span> your move
        </span>
        <span>
          <span className="text-win">━</span> better
        </span>
      </div>
    </div>
  );
}

function GameReview({ review, mySide }: { review: CoachGameReview; mySide: Side | null }) {
  const c = review.counts;
  return (
    <div className="space-y-2.5">
      <div className="flex items-end justify-between">
        <div>
          <div className="field-label">Your accuracy</div>
          <div className="font-display text-3xl text-ink">{review.accuracy}%</div>
        </div>
        <div className="text-right text-xs leading-relaxed text-muted">
          <div>
            <span className="text-win">{c.best + c.good}</span> good or best
          </div>
          <div>
            <span className="text-ochre">{c.inaccuracy}</span> inaccuracies · <span className="text-clay">{c.mistake}</span> mistakes · <span className="text-clay">{c.blunder}</span> blunders
          </div>
        </div>
      </div>
      {review.turningPoints.length === 0 ? (
        <div className="text-sm text-ink2">No serious mistakes. A clean game!</div>
      ) : (
        <>
          <div className="field-label">Turning points</div>
          {review.turningPoints.map((t) => (
            <div key={t.ply}>
              <div className="text-xs text-muted mb-1">Move {t.moveNumber}</div>
              <FeedbackCard fb={t} mySide={mySide} />
            </div>
          ))}
        </>
      )}
    </div>
  );
}

/** "piece on 11, king on 22" for the highlighted squares. */
function describePieces(fen: string | null, squares: number[]) {
  if (!fen) return squares.join(', ');
  const pos = parseFen(fen);
  return squares.map((sq) => `${pos.board[sq - 1]?.king ? 'king' : 'piece'} on ${sq}`).join(', ');
}
