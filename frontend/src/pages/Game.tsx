import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Board } from '../components/Board';
import { Confetti } from '../components/Confetti';
import { getSocket, subscribeSocket } from '../lib/socket';
import { useAuth } from '../store/auth';
import { useApp } from '../store/app';
import type { Snapshot } from '../lib/api';
import { END_REASON_TEXT, SIDE_NAME, TIME_CONTROL_LABELS, formatClock, levelName } from '../lib/format';
import { countPieces, forcedSquares, other, parseFen, QUIET_PLY_LIMIT, type Side } from '../lib/checkers';
import { sfx } from '../lib/sound';
import { Bulb, CogToken, Flag, Handshake, Refresh, Send, Swap } from '../components/icons';
import { CoachPanel, useCoach } from '../components/CoachPanel';

interface ChatMsg {
  from: number;
  name: string;
  text: string;
  at: number;
  mine?: boolean;
}
interface Finished {
  result: Side | 'draw' | null;
  endReason: string | null;
  players: { id: number; ratingAfter: number | null; delta: number | null }[];
}

export function Game() {
  const { id } = useParams();
  const gameId = Number(id);
  const me = useAuth((s) => s.user);
  const bootstrap = useAuth((s) => s.bootstrap);
  const pushToast = useApp((s) => s.pushToast);
  const navigate = useNavigate();

  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [notFound, setNotFound] = useState<string | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [clocks, setClocks] = useState<{ brass: number | null; iron: number | null }>({ brass: null, iron: null });
  const [chat, setChat] = useState<ChatMsg[]>([]);
  const [drawOffered, setDrawOffered] = useState<string | null>(null);
  const [drawSent, setDrawSent] = useState(false);
  const [rematchOffered, setRematchOffered] = useState<string | null>(null);
  const [rematchSent, setRematchSent] = useState(false);
  const [finished, setFinished] = useState<Finished | null>(null);
  const [confetti, setConfetti] = useState(0);
  const [connected, setConnected] = useState(true);
  const [resync, setResync] = useState(0);
  const [hint, setHint] = useState<{ path: number[]; notation: string } | null>(null);
  const [hintBusy, setHintBusy] = useState(false);
  const [confirmResign, setConfirmResign] = useState(false);
  const socket = useSyncExternalStore(subscribeSocket, getSocket);

  const mySide: Side | null = snap ? (snap.brass.id === me?.id ? 'brass' : snap.iron.id === me?.id ? 'iron' : null) : null;
  const myTurn = !!snap && snap.status === 'active' && !!mySide && snap.turn === mySide;
  const mySideRef = useRef(mySide);
  mySideRef.current = mySide;

  useEffect(() => {
    const s = socket;
    if (!s || !gameId) return;
    // (Re)join and receive the authoritative position + clocks. Runs again after every reconnect.
    const join = () => s.emit('game:join', { gameId });
    join();
    setConnected(s.connected);
    const onConnect = () => {
      setConnected(true);
      join();
    };
    const onDisconnect = () => setConnected(false);
    const onGameError = (e: { message?: string; gameId?: number }) => {
      if (e?.gameId !== gameId) return;
      if (e.message === 'Game not found.' || e.message === 'That game is private.') return setNotFound(e.message);
      pushToast({ title: 'Move not played', message: e.message === 'not your turn' ? "It isn't your turn. The board has been refreshed." : `${e.message ?? 'Rejected'}. The board has been refreshed.`, kind: 'error' });
      join();
    };
    const onState = (st: Snapshot) => {
      if (st.id !== gameId) return;
      setSnap(st);
      setResync((n) => n + 1);
      setClocks(st.clocks);
      if (st.status === 'finished') setFinished((f) => f ?? { result: st.result, endReason: st.endReason, players: [] });
      if (st.drawOfferBy && st.drawOfferBy !== mySideRef.current) setDrawOffered(st.drawOfferBy === 'brass' ? st.brass.username : st.iron.username);
    };
    const onMove = ({ gameId: gid, event, clocks: ck }: any) => {
      if (gid !== gameId || !event) return;
      setHint(null);
      setDrawOffered(null);
      setDrawSent(false);
      if (event.side !== mySideRef.current) {
        if (event.crowned) sfx.crown();
        else if (event.captures?.length) sfx.capture();
        else sfx.move();
      }
      setSnap((prev) => {
        if (!prev) return prev;
        if (prev.ply >= event.ply) return prev; // already have it
        return {
          ...prev,
          fen: event.fenAfter,
          turn: other(event.side),
          ply: event.ply,
          clocksRunning: prev.clocks.brass !== null,
          quietPlies: (() => {
            const pc = parseFen(prev.fen).board[event.path[0] - 1];
            return event.captures?.length || (pc && !pc.king) ? 0 : prev.quietPlies + 1;
          })(),
          lastMove: { path: event.path, captures: event.captures, side: event.side, notation: event.notation, crowned: event.crowned },
          moves: [...prev.moves, { notation: event.notation, side: event.side, path: event.path, captures: event.captures, crowned: event.crowned }],
        };
      });
      if (ck) setClocks(ck);
    };
    const onFinished = (f: any) => {
      if (f.gameId !== gameId) return;
      setFinished({ result: f.result, endReason: f.endReason, players: f.players || [] });
      setSnap((prev) => (prev ? { ...prev, status: 'finished', result: f.result, endReason: f.endReason } : prev));
      const side = mySideRef.current;
      if (f.result && side && f.result === side) {
        setConfetti((c) => c + 1);
        sfx.win();
      } else if (f.result && f.result !== 'draw' && side) sfx.lose();
      else sfx.notify();
      bootstrap(); // refresh my rating in the top bar
    };
    const onDrawOffered = ({ gameId: gid, byName }: any) => {
      if (gid === gameId) {
        setDrawOffered(byName);
        sfx.notify();
      }
    };
    const onDrawDeclined = ({ gameId: gid, byName }: any) => {
      if (gid !== gameId) return;
      setDrawSent(false);
      pushToast({ title: 'Draw declined', message: `${byName} wants to play on.`, kind: 'info' });
    };
    const onRematchOffered = ({ gameId: gid, byName }: any) => {
      if (gid === gameId) {
        setRematchOffered(byName);
        sfx.notify();
      }
    };
    const onChat = (m: ChatMsg & { gameId: number }) => {
      if (m.gameId === gameId && m.from !== me?.id) {
        setChat((c) => [...c, m]);
        sfx.select();
      }
    };

    s.on('connect', onConnect);
    s.on('disconnect', onDisconnect);
    s.on('error', onGameError);
    s.on('game:state', onState);
    s.on('game:move', onMove);
    s.on('game:finished', onFinished);
    s.on('game:draw:offered', onDrawOffered);
    s.on('game:draw:declined', onDrawDeclined);
    s.on('game:rematch:offered', onRematchOffered);
    s.on('chat', onChat);
    return () => {
      s.off('connect', onConnect);
      s.off('disconnect', onDisconnect);
      s.off('error', onGameError);
      s.off('game:state', onState);
      s.off('game:move', onMove);
      s.off('game:finished', onFinished);
      s.off('game:draw:offered', onDrawOffered);
      s.off('game:draw:declined', onDrawDeclined);
      s.off('game:rematch:offered', onRematchOffered);
      s.off('chat', onChat);
    };
  }, [socket, gameId, me?.id]);

  // Live clock countdown for the side to move (the server stays authoritative and flags on time).
  useEffect(() => {
    if (!snap || snap.status !== 'active' || !snap.clocksRunning || clocks.brass === null) return;
    let last = Date.now();
    const iv = setInterval(() => {
      const now = Date.now();
      const dt = now - last;
      last = now;
      setClocks((c) => (c.brass === null || c.iron === null ? c : { ...c, [snap.turn]: Math.max(0, (c[snap.turn] ?? 0) - dt) }));
    }, 200);
    return () => clearInterval(iv);
  }, [snap?.turn, snap?.status, snap?.clocksRunning, snap?.ply, clocks.brass === null]);

  const coach = useCoach({
    gameId,
    fen: snap?.fen ?? null,
    myTurn,
    live: !!snap && snap.status === 'active',
    finished: !!finished || snap?.status === 'finished',
  });

  const onMoveCb = useCallback(
    (path: number[]): boolean => {
      if (!snap || !myTurn) return false;
      const s = getSocket();
      if (!s) return false;
      // Wait for the server to confirm; if it doesn't (connection trouble), resync.
      s.timeout(6000).emit('game:move', { gameId, path }, (err: Error | null, res?: { ok: boolean }) => {
        if (err) {
          pushToast({ title: 'Connection problem', message: "Your move wasn't confirmed. The board has been refreshed. Please try again.", kind: 'error' });
          s.emit('game:join', { gameId });
        } else if (res && !res.ok) s.emit('game:join', { gameId });
      });
      setHint(null);
      coach.gradeMove(snap.fen, path);
      return true;
    },
    [snap, myTurn, gameId, pushToast, coach.gradeMove],
  );

  const forced = useMemo(() => (snap && myTurn ? forcedSquares(parseFen(snap.fen)) : []), [snap?.fen, myTurn]);
  const counts = useMemo(() => (snap ? countPieces(parseFen(snap.fen)) : null), [snap?.fen]);


  const emit = (ev: string) => getSocket()?.emit(ev, { gameId });
  function askHint() {
    const s = getSocket();
    if (!s || hintBusy) return;
    setHintBusy(true);
    s.timeout(8000).emit('game:hint', { gameId }, (err: Error | null, r?: { ok: boolean; path?: number[]; notation?: string; error?: string }) => {
      setHintBusy(false);
      if (!err && r?.ok && r.path) setHint({ path: r.path, notation: r.notation ?? '' });
      else pushToast({ title: 'No hint', message: err ? 'Connection problem.' : r?.error, kind: 'info' });
    });
  }
  function sendChat(text: string) {
    if (!text.trim()) return;
    getSocket()?.emit('chat:send', { gameId, text });
    setChat((c) => [...c, { from: me?.id ?? 0, name: me?.username ?? 'me', text, at: Date.now(), mine: true }]);
  }
  function playAgain() {
    const s = getSocket();
    if (!s || !snap) return;
    s.timeout(8000).emit('game:create', { vsComputer: true, computerLevel: snap.computerLevel ?? 2, timeControl: snap.timeControl }, (err: Error | null, r?: { ok: boolean; gameId?: number }) => {
      if (!err && r?.ok) navigate(`/game/${r.gameId}`);
    });
  }

  if (notFound)
    return (
      <div className="card p-8 text-center max-w-md mx-auto">
        <div className="font-display text-xl text-ink">{notFound}</div>
        <Link to="/lobby" className="btn btn-primary mt-5">
          Back to the lobby
        </Link>
      </div>
    );
  if (!snap)
    return (
      <div className="flex items-center gap-3 text-muted">
        <span className="h-5 w-5 rounded-full border-2 border-gold/30 border-t-gold animate-spin" /> Connecting to the game…
      </div>
    );

  const base: Side = mySide ?? 'brass';
  const orientation: Side = flipped ? other(base) : base;
  const topSide = other(orientation);
  const bottomSide = orientation;
  const myResult = finished?.players.find((p) => p.id === me?.id) ?? null;
  const automatonThinking = snap.vsComputer && snap.status === 'active' && snap.turn === 'iron';
  const oppName = mySide ? snap[other(mySide)].username : null;

  let status = '';
  if (snap.status === 'active') {
    if (myTurn) status = forced.length ? 'A capture is compulsory — you must jump.' : 'Your move.';
    else if (automatonThinking) status = 'The Automaton is calculating…';
    else if (mySide) status = snap.ply === 0 && mySide === 'iron' ? `Waiting for ${oppName} to open.` : `Waiting for ${oppName}…`;
    else status = `${SIDE_NAME[snap.turn]} to move.`;
  }

  return (
    <div className="grid lg:grid-cols-[1fr_340px] gap-5 items-start">
      <Confetti fire={confetti} />
      <div className="space-y-3">
        {!connected && (
          <div className="rounded-lg border border-ochre/50 bg-ochre/15 px-3 py-2 text-sm text-ink animate-pulse">
            Connection lost. Reconnecting… Your game is safe and will resume automatically.
          </div>
        )}
        <PlayerBar side={topSide} snap={snap} clock={clocks[topSide]} pieces={counts?.[topSide]} thinking={automatonThinking && topSide === 'iron'} />
        <Board
          fen={snap.fen}
          orientation={orientation}
          mySide={mySide}
          canMove={myTurn && !finished}
          onMove={onMoveCb}
          lastMove={snap.lastMove}
          hintPath={hint?.path ?? null}
          arrows={coach.overlays.arrows}
          marks={coach.overlays.marks}
          resetKey={resync}
        />
        <PlayerBar side={bottomSide} snap={snap} clock={clocks[bottomSide]} pieces={counts?.[bottomSide]} thinking={automatonThinking && bottomSide === 'iron'} />
        {/* phones: the coach right under the board so its advice is visible while playing */}
        <div className="lg:hidden">
          <CoachPanel coach={coach} myTurn={myTurn} mySide={mySide} />
        </div>
      </div>

      <div className="space-y-3">
        <div className="card p-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="font-display text-lg text-ink">{TIME_CONTROL_LABELS[snap.timeControl] ?? snap.timeControl}</div>
              <div className="text-[13px] text-muted">
                {snap.vsComputer ? `vs the Automaton · ${levelName(snap.computerLevel)}` : snap.rated ? 'Rated game' : 'Casual game'}
              </div>
            </div>
            <button className="btn btn-secondary !py-1.5 !px-3" onClick={() => setFlipped((f) => !f)} title="Turn the board around">
              <Swap width={15} height={15} /> Flip
            </button>
          </div>

          {snap.status === 'active' && (
            <div className={`mt-3 rounded-lg border px-3 py-2 text-[15px] ${myTurn ? (forced.length ? 'border-copper/60 bg-copper/15 text-ink' : 'border-gold/50 bg-green-soft text-green-ink') : 'border-line2 bg-paper2/60 text-ink2'}`}>
              {status}
              {hint && <div className="text-[13px] text-verdigris mt-0.5">Hint: {hint.notation} (shown on the board)</div>}
            </div>
          )}

          {finished || snap.status === 'finished' ? (
            <FinishedBanner finished={finished ?? { result: snap.result, endReason: snap.endReason, players: [] }} mySide={mySide} myResult={myResult} />
          ) : (
            mySide && (
              <div className="flex flex-wrap gap-2 items-center mt-3">
                {snap.vsComputer && !coach.active && (
                  <button className="btn btn-secondary !py-1.5" onClick={askHint} disabled={!myTurn || hintBusy}>
                    <Bulb width={15} height={15} /> {hintBusy ? 'Thinking…' : 'Hint'}
                  </button>
                )}
                {drawOffered ? (
                  <div className="w-full rounded-lg border border-gold/40 bg-green-soft/60 p-3">
                    <div className="text-sm text-ink2 mb-2">{drawOffered} offers a draw.</div>
                    <div className="flex gap-2">
                      <button
                        className="btn btn-primary !py-1.5"
                        onClick={() => {
                          emit('game:draw:accept');
                          setDrawOffered(null);
                        }}
                      >
                        Accept draw
                      </button>
                      <button
                        className="btn btn-secondary !py-1.5"
                        onClick={() => {
                          emit('game:draw:decline');
                          setDrawOffered(null);
                        }}
                      >
                        Play on
                      </button>
                    </div>
                  </div>
                ) : (
                  !snap.vsComputer && (
                    <button
                      className="btn btn-secondary !py-1.5"
                      disabled={drawSent || snap.ply < 2}
                      onClick={() => {
                        emit('game:draw:offer');
                        setDrawSent(true);
                      }}
                    >
                      <Handshake width={15} height={15} /> {drawSent ? 'Draw offered' : 'Offer draw'}
                    </button>
                  )
                )}
                {confirmResign ? (
                  <span className="inline-flex gap-2">
                    <button
                      className="btn btn-danger !py-1.5"
                      onClick={() => {
                        emit('game:resign');
                        setConfirmResign(false);
                      }}
                    >
                      {snap.ply === 0 ? 'Yes, call it off' : 'Yes, resign'}
                    </button>
                    <button className="btn btn-ghost !py-1.5" onClick={() => setConfirmResign(false)}>
                      Cancel
                    </button>
                  </span>
                ) : (
                  <button className="btn btn-danger !py-1.5" onClick={() => setConfirmResign(true)}>
                    <Flag width={15} height={15} /> {snap.ply === 0 ? 'Cancel game' : 'Resign'}
                  </button>
                )}
              </div>
            )
          )}

          {(finished || snap.status === 'finished') && mySide && snap.endReason !== 'abandoned' && (
            <div className="mt-3 flex flex-wrap gap-2">
              {snap.vsComputer ? (
                <button className="btn btn-primary" onClick={playAgain}>
                  <Refresh width={15} height={15} /> Play again
                </button>
              ) : rematchOffered ? (
                <div className="w-full">
                  <div className="text-sm text-ink2 mb-2">{rematchOffered} wants a rematch.</div>
                  <button
                    className="btn btn-primary"
                    onClick={() => {
                      emit('game:rematch:accept');
                      setRematchOffered(null);
                    }}
                  >
                    Accept rematch
                  </button>
                </div>
              ) : (
                <button
                  className="btn btn-primary"
                  disabled={rematchSent}
                  onClick={() => {
                    emit('game:rematch:offer');
                    setRematchSent(true);
                  }}
                >
                  <Refresh width={15} height={15} /> {rematchSent ? 'Rematch offered' : 'Rematch'}
                </button>
              )}
              <Link to={`/history/${snap.id}`} className="btn btn-secondary">
                Review game
              </Link>
            </div>
          )}

          {snap.status === 'active' && snap.quietPlies >= 30 && (
            <div className="mt-3 text-[13px] text-muted">
              Forty-move rule: {Math.floor(snap.quietPlies / 2)} of {QUIET_PLY_LIMIT / 2} moves without a capture or a man moving.
            </div>
          )}
        </div>

        <div className="hidden lg:block">
          <CoachPanel coach={coach} myTurn={myTurn} mySide={mySide} />
        </div>

        <MoveList moves={snap.moves} />
        {!snap.vsComputer && mySide && <ChatPanel chat={chat} onSend={sendChat} />}
      </div>
    </div>
  );
}

function PlayerBar({ side, snap, clock, pieces, thinking }: { side: Side; snap: Snapshot; clock: number | null; pieces?: { men: number; kings: number }; thinking: boolean }) {
  const active = snap.status === 'active' && snap.turn === side;
  const low = clock !== null && clock < 30_000 && active;
  const player = snap[side];
  return (
    <div className={`card !rounded-xl px-3 sm:px-4 py-2.5 flex items-center justify-between gap-3 transition-colors ${active ? '!border-gold/70' : ''}`}>
      <div className="flex items-center gap-3 min-w-0">
        <CogToken side={side} size={34} glow={active} />
        <div className="min-w-0">
          <div className="font-semibold text-ink truncate">{player.username ?? 'Waiting…'}</div>
          <div className="text-[12px] text-muted">
            {SIDE_NAME[side]}
            {pieces && (
              <>
                {' '}
                · {pieces.men + pieces.kings} left{pieces.kings ? ` (${pieces.kings} king${pieces.kings > 1 ? 's' : ''})` : ''}
              </>
            )}
            {thinking && <span className="ml-1.5 text-gold animate-pulse">· thinking</span>}
          </div>
        </div>
      </div>
      <div
        className={`font-mono text-xl sm:text-2xl tabular-nums rounded-md px-2.5 py-0.5 border ${
          low ? 'text-clay border-clay/60 bg-clay/10 animate-pulse' : active ? 'text-green-ink border-gold/50 bg-black/30' : 'text-muted border-line bg-black/20'
        }`}
      >
        {formatClock(clock)}
      </div>
    </div>
  );
}

function FinishedBanner({ finished, mySide, myResult }: { finished: Finished; mySide: Side | null; myResult: { ratingAfter: number | null; delta: number | null } | null }) {
  const { result, endReason } = finished;
  let label = 'Game over';
  if (endReason === 'abandoned') label = 'Game called off';
  else if (result === 'draw') label = 'Draw';
  else if (result && mySide) label = result === mySide ? 'Victory!' : 'Defeat';
  else if (result) label = `${SIDE_NAME[result]} wins`;
  const tone = result === 'draw' ? 'text-ochre' : result && mySide ? (result === mySide ? 'text-win' : 'text-loss') : 'text-ink';
  return (
    <div className="mt-3 p-4 rounded-xl border border-line2 bg-paper2/70 flex items-center gap-4">
      {result && result !== 'draw' && <CogToken side={result} king size={46} />}
      <div>
        <div className={`font-display text-2xl ${tone}`}>{label}</div>
        {endReason && <div className="text-sm text-muted">by {END_REASON_TEXT[endReason] ?? endReason}</div>}
        {myResult?.ratingAfter != null && (
          <div className="text-sm mt-1 text-ink2">
            New rating: <b className="text-ink">{myResult.ratingAfter}</b>
            {myResult.delta != null && <span className={myResult.delta >= 0 ? 'text-win' : 'text-loss'}> ({myResult.delta >= 0 ? '+' : ''}{myResult.delta})</span>}
          </div>
        )}
      </div>
    </div>
  );
}

function MoveList({ moves }: { moves: { notation: string; side: Side; crowned: boolean }[] }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [moves.length]);
  const rows: { n: number; b?: { t: string; k: boolean }; i?: { t: string; k: boolean } }[] = [];
  moves.forEach((m) => {
    const cell = { t: m.notation, k: m.crowned };
    if (m.side === 'brass') rows.push({ n: rows.length + 1, b: cell });
    else if (rows.length && !rows[rows.length - 1].i) rows[rows.length - 1].i = cell;
    else rows.push({ n: rows.length + 1, i: cell });
  });
  return (
    <div className="card p-4">
      <div className="flex items-center justify-between mb-2">
        <div className="font-display text-ink">Moves</div>
        <div className="flex items-center gap-3 text-[11px] text-muted">
          <span className="inline-flex items-center gap-1">
            <CogToken side="brass" size={14} /> Brass
          </span>
          <span className="inline-flex items-center gap-1">
            <CogToken side="iron" size={14} /> Iron
          </span>
        </div>
      </div>
      <div ref={ref} className="max-h-56 overflow-auto">
        {rows.length === 0 ? (
          <div className="text-sm text-muted">No moves yet. The Cog Crew opens.</div>
        ) : (
          <div className="grid grid-cols-[auto_1fr_1fr] gap-x-3 gap-y-0.5 text-[15px] font-mono text-ink2">
            {rows.map((r) => (
              <div key={r.n} className="contents">
                <div className="text-muted">{r.n}.</div>
                <div>
                  {r.b?.t}
                  {r.b?.k && <span className="text-gold"> ♛</span>}
                </div>
                <div>
                  {r.i?.t ?? ''}
                  {r.i?.k && <span className="text-gold"> ♛</span>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function ChatPanel({ chat, onSend }: { chat: ChatMsg[]; onSend: (t: string) => void }) {
  const [text, setText] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [chat.length]);
  return (
    <div className="card p-4 flex flex-col gap-2">
      <div className="font-display text-ink">Table talk</div>
      <div ref={ref} className="max-h-40 overflow-auto space-y-1.5">
        {chat.length === 0 ? (
          <div className="text-sm text-muted">No messages yet.</div>
        ) : (
          chat.map((m, i) => (
            <div key={i} className={`text-sm ${m.mine ? 'text-right' : ''}`}>
              <span className={m.mine ? 'text-gold font-semibold' : 'text-copper font-semibold'}>{m.name}: </span>
              <span className="text-ink2">{m.text}</span>
            </div>
          ))
        )}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSend(text);
          setText('');
        }}
        className="flex gap-2"
      >
        <input className="input !py-2" value={text} maxLength={500} onChange={(e) => setText(e.target.value)} placeholder="Say something…" />
        <button className="btn btn-primary !py-2" aria-label="Send">
          <Send width={15} height={15} />
        </button>
      </form>
    </div>
  );
}
