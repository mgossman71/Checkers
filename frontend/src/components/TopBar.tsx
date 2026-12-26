import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { useAuth } from '../store/auth';
import { useApp } from '../store/app';
import { getSoundEnabled, setSoundEnabled } from '../lib/sound';
import { Home, Book, Trophy, Clock, User, SoundOn, SoundOff, LogOut, Users, Emblem, X } from './icons';

const links = [
  { to: '/lobby', label: 'Play', Icon: Home },
  { to: '/rules', label: 'Rules', Icon: Book },
  { to: '/leaderboard', label: 'Ranks', Icon: Trophy },
  { to: '/history', label: 'Games', Icon: Clock },
  { to: '/profile', label: 'Profile', Icon: User },
];

const MenuIcon = (p: { width?: number; height?: number }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" width={p.width ?? 22} height={p.height ?? 22}>
    <path d="M4 7h16M4 12h16M4 17h16" />
  </svg>
);

export function TopBar() {
  const user = useAuth((s) => s.user);
  const logout = useAuth((s) => s.logout);
  const online = useApp((s) => s.online);
  const navigate = useNavigate();
  const location = useLocation();
  const [sound, setSound] = useState(getSoundEnabled());
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => setMenuOpen(false), [location.pathname]);

  const toggleSound = () => {
    setSound(!sound);
    setSoundEnabled(!sound);
  };
  const doLogout = async () => {
    setMenuOpen(false);
    await logout();
    navigate('/login');
  };

  const allLinks = [...links, ...(user?.role === 'admin' ? [{ to: '/admin/users', label: 'Admin', Icon: Users }] : [])];
  const onlineTitle = online.length ? `Active now: ${online.map((u) => (u.id === user?.id ? `${u.username} (you)` : u.username)).join(', ')}` : 'No one is active right now';

  return (
    <header className="sticky top-0 z-30 border-b border-[#0a0604] shadow-[0_10px_30px_-10px_rgba(0,0,0,0.9)] bg-[linear-gradient(180deg,#2b2118_0%,#1d1610_55%,#120d09_100%)] after:absolute after:inset-x-0 after:bottom-0 after:h-px after:bg-gradient-to-r after:from-transparent after:via-gold/70 after:to-transparent">
      {/* riveted strip along the top edge */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-[radial-gradient(circle,#c9973f_0_1px,transparent_1.5px)] bg-[length:22px_3px] opacity-60" />
      <div className="max-w-6xl mx-auto px-3 sm:px-4 h-14 md:h-16 flex items-center gap-3 md:gap-4">
        <NavLink to="/lobby" className="flex items-center gap-2 md:gap-2.5 min-w-0 md:shrink-0 group">
          <Emblem width={34} height={34} className="shrink-0 md:w-[38px] md:h-[38px] transition-transform duration-700 group-hover:rotate-[30deg]" />
          <span className="leading-none">
            <span className="block font-deco font-bold text-[15px] md:text-[17px] tracking-[0.04em] text-ink truncate">Clocktower</span>
            <span className="block font-display text-[10px] md:text-[11px] tracking-[0.42em] text-gold/85 uppercase">Checkers</span>
          </span>
        </NavLink>

        <nav className="hidden md:flex items-center gap-0.5 ml-3">
          {allLinks.map(({ to, label, Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `flex items-center gap-1.5 px-2.5 py-2 rounded-[6px] whitespace-nowrap font-display text-[13px] uppercase tracking-[0.08em] transition-colors ${
                  isActive ? 'bg-[linear-gradient(180deg,#f2d48a,#d6a74c_45%,#b9862f_60%,#d9ac55)] text-[#2a1a08] shadow-[inset_0_1px_0_rgba(255,245,210,0.7)]' : 'text-muted hover:text-ink hover:bg-paper2'
                }`
              }
            >
              <Icon width={16} height={16} />
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2 md:gap-2.5">
          <span className="pill whitespace-nowrap !px-2.5 md:!px-3" title={onlineTitle}>
            <span className="w-2 h-2 rounded-full bg-verdigris shadow-[0_0_6px_rgba(111,179,160,0.9)]" />
            {online.length}
            <span className="hidden sm:inline"> online</span>
          </span>
          <button className="btn btn-ghost !px-2.5 hidden md:inline-flex" onClick={toggleSound} title={sound ? 'Mute' : 'Unmute'} aria-label="Toggle sound">
            {sound ? <SoundOn /> : <SoundOff />}
          </button>
          {user && (
            <div className="hidden md:flex items-center gap-2.5">
              <div className="text-right whitespace-nowrap">
                <div className="text-[15px] font-semibold leading-tight text-ink">{user.username}</div>
                <div className="text-xs text-muted leading-tight">{user.ratings.blitz} blitz</div>
              </div>
              <button className="btn btn-ghost !px-2.5" onClick={doLogout} title="Log out" aria-label="Log out">
                <LogOut />
              </button>
            </div>
          )}
          <button className="btn btn-ghost !p-2 md:hidden" onClick={() => setMenuOpen((o) => !o)} aria-label={menuOpen ? 'Close menu' : 'Open menu'} aria-expanded={menuOpen}>
            {menuOpen ? <X width={22} height={22} /> : <MenuIcon />}
          </button>
        </div>
      </div>

      {menuOpen && (
        <>
          <div className="fixed inset-0 top-14 z-30 bg-black/50 md:hidden" onClick={() => setMenuOpen(false)} />
          <nav className="absolute inset-x-0 top-full z-40 md:hidden border-b border-gold/30 bg-[#17110c] shadow-pop animate-fade-up" aria-label="Main menu">
            {user && (
              <div className="flex items-center justify-between px-5 py-3 border-b border-line">
                <div>
                  <div className="font-semibold text-ink">{user.username}</div>
                  <div className="text-xs text-muted">
                    {user.ratings.blitz} blitz · {user.role === 'admin' ? 'Admin' : 'Player'}
                  </div>
                </div>
                <span className="text-xs text-muted">{online.length} online</span>
              </div>
            )}
            <div className="grid grid-cols-2 gap-1.5 p-3">
              {allLinks.map(({ to, label, Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  className={({ isActive }) =>
                    `flex items-center gap-2.5 rounded-[7px] px-3.5 py-3 font-display text-[13px] uppercase tracking-[0.08em] ${isActive ? 'bg-green text-[#2a1a08]' : 'text-ink2 bg-paper2/70 active:bg-paper2'}`
                  }
                >
                  <Icon width={18} height={18} />
                  {label}
                </NavLink>
              ))}
            </div>
            <div className="flex gap-2 px-3 pb-3">
              <button className="btn btn-secondary flex-1 !py-3" onClick={toggleSound}>
                {sound ? <SoundOn /> : <SoundOff />} Sound {sound ? 'on' : 'off'}
              </button>
              <button className="btn btn-secondary flex-1 !py-3" onClick={doLogout}>
                <LogOut /> Log out
              </button>
            </div>
          </nav>
        </>
      )}
    </header>
  );
}
