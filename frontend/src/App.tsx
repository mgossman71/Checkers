import { useEffect } from 'react';
import { Routes, Route, Navigate, Outlet, useNavigate, useLocation, useParams } from 'react-router-dom';
import { useAuth } from './store/auth';
import { useApp } from './store/app';
import { connectSocket, disconnectSocket } from './lib/socket';
import { startPresenceReporting } from './lib/presence';
import { sfx } from './lib/sound';
import { TopBar } from './components/TopBar';
import { Toaster } from './components/Toaster';
import { InviteModal } from './components/InviteModal';
import { ChatDock } from './components/ChatDock';
import { ClockBackdrop } from './components/ClockBackdrop';
import { Emblem } from './components/icons';
import { Login } from './pages/Login';
import { Register } from './pages/Register';
import { Setup } from './pages/Setup';
import { Lobby } from './pages/Lobby';
import { Game } from './pages/Game';
import { Rules } from './pages/Rules';
import { Leaderboard } from './pages/Leaderboard';
import { History } from './pages/History';
import { Replay } from './pages/Replay';
import { Profile } from './pages/Profile';
import { AdminUsers } from './pages/AdminUsers';

function SocketManager() {
  const status = useAuth((s) => s.status);
  const userId = useAuth((s) => s.user?.id);
  const bootstrap = useAuth((s) => s.bootstrap);
  const setOnline = useApp((s) => s.setOnline);
  const setInvite = useApp((s) => s.setInvite);
  const pushToast = useApp((s) => s.pushToast);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (status !== 'authed') return;
    const s = connectSocket();

    const onPresence = ({ users }: { users: { id: number; username: string }[] }) => setOnline(users);
    const onInvite = (inv: { gameId: number; from: string; timeControl: string; rated: boolean }) => setInvite(inv);
    const onRematch = ({ gameId }: { gameId: number }) => {
      pushToast({ title: 'Rematch ready', message: 'Sides swapped — good luck.', kind: 'info' });
      navigate(`/game/${gameId}`);
    };
    const onAccepted = ({ by }: { gameId: number; by: string }) => {
      sfx.notify();
      pushToast({ title: `${by} accepted`, message: 'The game is on. You open as the Cog Crew.', kind: 'success' });
    };
    const onDeclined = ({ by }: { gameId: number; by: string }) => {
      pushToast({ title: 'Challenge declined', message: `${by} can't play right now.`, kind: 'info' });
    };
    const onAchievement = (a: { title: string; icon: string }) => {
      sfx.crown();
      pushToast({ title: a.title, icon: a.icon, kind: 'achievement' });
    };
    const onError = ({ message, gameId }: { message: string; gameId?: number }) => {
      if (gameId) return; // move errors are shown (and the board resynced) by the game page
      if (message) pushToast({ title: 'Oops', message, kind: 'error' });
    };
    // The socket reports who it is authenticated as. If that isn't who this tab thinks is logged
    // in (the cookie changed in another tab), drop it and re-read the session.
    const onSession = ({ userId: sockUser }: { userId: number }) => {
      if (userId != null && sockUser !== userId) {
        disconnectSocket();
        bootstrap();
      }
    };
    const onAccountUpdated = () => bootstrap();
    const stopPresence = startPresenceReporting(s);

    s.on('session', onSession);
    s.on('account:updated', onAccountUpdated);
    s.on('presence', onPresence);
    s.on('game:invite', onInvite);
    s.on('game:rematch', onRematch);
    s.on('game:accepted', onAccepted);
    s.on('game:declined', onDeclined);
    s.on('achievement', onAchievement);
    s.on('error', onError);
    return () => {
      stopPresence();
      s.off('session', onSession);
      s.off('account:updated', onAccountUpdated);
      s.off('presence', onPresence);
      s.off('game:invite', onInvite);
      s.off('game:rematch', onRematch);
      s.off('game:accepted', onAccepted);
      s.off('game:declined', onDeclined);
      s.off('achievement', onAchievement);
      s.off('error', onError);
    };
  }, [status, userId, location.pathname]);

  return null;
}

function Protected() {
  const status = useAuth((s) => s.status);
  if (status === 'loading') return <Splash />;
  if (status !== 'authed') return <Navigate to="/login" replace />;
  return (
    <div className="min-h-full flex flex-col">
      <TopBar />
      <SocketManager />
      <ChatDock />
      {/* extra bottom room on phones so content clears the floating Chat button */}
      <main className="on-dial flex-1 w-full max-w-6xl mx-auto px-3 sm:px-5 pt-4 sm:pt-8 pb-28 md:pb-12">
        <Outlet />
      </main>
    </div>
  );
}

/** Each game gets a fresh Game page, so moving from one game to the next never reuses stale state. */
function GameRoute() {
  const { id } = useParams();
  return <Game key={id} />;
}

function Splash() {
  return (
    <div className="h-full flex flex-col items-center justify-center gap-3">
      <Emblem width={56} height={56} spin />
      <div className="font-display text-sm uppercase tracking-[0.18em] text-muted">Clocktower Checkers</div>
    </div>
  );
}

export default function App() {
  const bootstrap = useAuth((s) => s.bootstrap);
  const status = useAuth((s) => s.status);

  useEffect(() => {
    bootstrap();
  }, []);

  return (
    <>
      <ClockBackdrop />
      <Toaster />
      <InviteModal />
      <Routes>
        <Route path="/" element={<Navigate to={status === 'authed' ? '/lobby' : '/login'} replace />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/setup" element={<Setup />} />
        <Route element={<Protected />}>
          <Route path="/lobby" element={<Lobby />} />
          <Route path="/game/:id" element={<GameRoute />} />
          <Route path="/rules" element={<Rules />} />
          <Route path="/leaderboard" element={<Leaderboard />} />
          <Route path="/history" element={<History />} />
          <Route path="/history/:id" element={<Replay />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/admin/users" element={<AdminUsers />} />
        </Route>
        <Route path="*" element={<Navigate to="/lobby" replace />} />
      </Routes>
    </>
  );
}
