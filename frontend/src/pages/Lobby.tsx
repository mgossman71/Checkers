import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../store/app';
import { useAuth } from '../store/auth';
import { useChat } from '../store/chat';
import { getSocket } from '../lib/socket';
import { api, type GameSummary } from '../lib/api';
import { LEVELS, TIME_CONTROLS, TIME_CONTROL_LABELS, levelName } from '../lib/format';
import { Book, Clock, CogToken, Trophy, Users } from '../components/icons';

export function Lobby() {
  const online = useApp((s) => s.online);
  const me = useAuth((s) => s.user);
  const pushToast = useApp((s) => s.pushToast);
  const showChat = useChat((s) => s.show);
  const navigate = useNavigate();
  const [tc, setTc] = useState<string>('blitz');
  const [level, setLevel] = useState(2);
  const [rated, setRated] = useState(true);
  const [busy, setBusy] = useState(false);
  const [ongoing, setOngoing] = useState<GameSummary[]>([]);

  useEffect(() => {
    api
      .games()
      .then((r) => setOngoing(r.games.filter((g) => g.status === 'active')))
      .catch(() => {});
  }, []);

  function start(payload: Record<string, unknown>, failTitle: string) {
    const s = getSocket();
    if (!s || busy) return;
    setBusy(true);
    s.timeout(8000).emit('game:create', payload, (err: Error | null, res?: { ok: boolean; gameId?: number; error?: string }) => {
      setBusy(false);
      if (!err && res?.ok && res.gameId) navigate(`/game/${res.gameId}`);
      else pushToast({ title: failTitle, message: err ? 'Connection problem. Try again.' : res?.error, kind: 'error' });
    });
  }

  const others = online.filter((u) => u.id !== me?.id);

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <div className="font-display text-[12px] uppercase tracking-[0.28em] text-gold/90">The workshop is open</div>
          <h1 className="font-display text-3xl sm:text-4xl tracking-wide text-ink mt-1">Choose your engagement</h1>
          <p className="text-muted mt-1 text-lg">Take on the Automaton, or challenge someone who's online.</p>
        </div>
        <div className="hidden sm:flex items-end gap-1">
          <CogToken side="brass" size={46} />
          <CogToken side="iron" size={46} className="-ml-3 mb-2" />
          <CogToken side="brass" king size={46} className="-ml-3" />
        </div>
      </div>

      {ongoing.length > 0 && (
        <section className="card p-4 sm:p-5">
          <div className="field-label mb-3">Your games in progress</div>
          <div className="flex flex-wrap gap-2">
            {ongoing.map((g) => {
              const opp = g.brassId === me?.id ? g.ironUsername : g.brassUsername;
              return (
                <button key={g.id} className="pill !py-1.5 !px-3.5" onClick={() => navigate(`/game/${g.id}`)}>
                  <CogToken side={g.brassId === me?.id ? 'brass' : 'iron'} size={18} />
                  vs {opp ?? 'opponent'}
                  {g.vsComputer && <span className="text-muted font-normal">({levelName(g.computerLevel)})</span>}
                  <span className="text-muted font-normal">· {g.plyCount} moves</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <section className="card p-4 sm:p-5">
        <span className="field-label">Time control</span>
        <div className="flex flex-wrap gap-2 mt-2">
          {TIME_CONTROLS.map((t) => (
            <button key={t} onClick={() => setTc(t)} className={`pill ${tc === t ? 'pill-active' : ''}`}>
              {TIME_CONTROL_LABELS[t]}
            </button>
          ))}
        </div>
        <p className="text-[13px] text-muted mt-2">Clocks start after the first move. The number after the + is seconds added each time you move.</p>
      </section>

      <div className="grid md:grid-cols-2 gap-4">
        <section className="card p-5 flex flex-col">
          <div className="flex items-center gap-3">
            <span className="gauge w-11 h-11 text-xl">🤖</span>
            <div>
              <h2 className="font-display text-xl text-ink">Play the Automaton</h2>
              <p className="text-sm text-muted">You command the Cog Crew and move first.</p>
            </div>
          </div>
          <div className="rule my-4" />
          <span className="field-label">Opponent strength</span>
          <div className="grid grid-cols-2 gap-2 mt-2">
            {LEVELS.map((l) => (
              <button
                key={l.v}
                onClick={() => setLevel(l.v)}
                className={`text-left rounded-[7px] border px-3 py-2.5 transition ${level === l.v ? 'border-gold/70 bg-green-soft' : 'border-line2 bg-paper2/70 hover:border-gold/40'}`}
              >
                <div className="flex items-center gap-1.5">
                  <span className="text-gold text-xs tracking-tight">{'⚙'.repeat(l.v)}</span>
                  <span className={`font-display text-[15px] ${level === l.v ? 'text-green-ink' : 'text-ink'}`}>{l.label}</span>
                </div>
                <div className="text-[12.5px] text-muted leading-snug mt-0.5">{l.desc}</div>
              </button>
            ))}
          </div>
          <button className="btn btn-primary w-full mt-5" disabled={busy} onClick={() => start({ vsComputer: true, computerLevel: level, timeControl: tc }, 'Could not start')}>
            Wind it up — start the game
          </button>
        </section>

        <section className="card p-5 flex flex-col">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="gauge w-11 h-11 text-gold">
                <Users width={20} height={20} />
              </span>
              <div>
                <h2 className="font-display text-xl text-ink">Challenge a friend</h2>
                <p className="text-sm text-muted">You open as the Cog Crew; they play Iron.</p>
              </div>
            </div>
          </div>
          <div className="rule my-4" />
          <label className="flex items-center gap-2.5 text-sm text-ink2 mb-3 cursor-pointer select-none">
            <input type="checkbox" className="accent-[#d4a54a] w-4 h-4" checked={rated} onChange={(e) => setRated(e.target.checked)} />
            Rated game (changes both players' Elo)
          </label>
          {others.length === 0 ? (
            <div className="text-sm text-muted border border-dashed border-line2 rounded-xl p-4">
              No one else is online yet. When a friend signs in they&apos;ll appear here.
            </div>
          ) : (
            <div className="space-y-2">
              {others.map((u) => (
                <div key={u.id} className="flex items-center justify-between rounded-xl border border-line bg-paper2/60 px-4 py-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-2 h-2 rounded-full bg-verdigris shadow-[0_0_6px_rgba(111,179,160,0.9)]" />
                    <span className="font-medium text-ink truncate">{u.username}</span>
                  </div>
                  <div className="flex gap-1.5 shrink-0">
                    <button className="btn btn-ghost !py-1.5 !px-3" onClick={() => showChat({ kind: 'dm', userId: u.id, username: u.username })}>
                      Message
                    </button>
                    <button className="btn btn-secondary !py-1.5 !px-3" disabled={busy} onClick={() => start({ opponentId: u.id, timeControl: tc, rated }, 'Challenge failed')}>
                      Challenge
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <div className="grid sm:grid-cols-3 gap-4">
        <FeatureCard to="/rules" Icon={Book} title="How to play" desc="The rules of checkers in two minutes, with tips." />
        <FeatureCard to="/leaderboard" Icon={Trophy} title="Ranks" desc="Elo standings for blitz, rapid and casual play." />
        <FeatureCard to="/history" Icon={Clock} title="Your games" desc="Replay any game and get the Automaton's review." />
      </div>
    </div>
  );
}

function FeatureCard({ to, Icon, title, desc }: { to: string; Icon: (p: any) => JSX.Element; title: string; desc: string }) {
  const navigate = useNavigate();
  return (
    <button onClick={() => navigate(to)} className="card card-hover p-5 text-left">
      <span className="gauge w-10 h-10 text-gold">
        <Icon width={18} height={18} />
      </span>
      <div className="font-display text-lg mt-3 text-ink">{title}</div>
      <div className="text-sm text-muted mt-1">{desc}</div>
    </button>
  );
}
