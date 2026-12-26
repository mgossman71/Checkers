import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../store/app';
import { getSocket } from '../lib/socket';
import { sfx } from '../lib/sound';
import { TIME_CONTROL_LABELS } from '../lib/format';
import { CogToken } from './icons';

/** An incoming challenge: accept to take the Iron side, or decline (no rating change either way). */
export function InviteModal() {
  const invite = useApp((s) => s.invite);
  const setInvite = useApp((s) => s.setInvite);
  const navigate = useNavigate();

  useEffect(() => {
    if (invite) sfx.notify();
  }, [invite?.gameId]);

  if (!invite) return null;

  const accept = () => {
    getSocket()?.emit('game:acceptInvite', { gameId: invite.gameId });
    setInvite(null);
    navigate(`/game/${invite.gameId}`);
  };
  const decline = () => {
    getSocket()?.emit('game:declineInvite', { gameId: invite.gameId });
    setInvite(null);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-[3px] p-4">
      <div className="card p-6 w-[400px] max-w-[92vw] animate-pop-in">
        <div className="flex items-center gap-4">
          <div className="relative w-14 h-14 shrink-0">
            <CogToken side="brass" size={44} className="absolute left-0 top-0" />
            <CogToken side="iron" size={44} className="absolute right-0 bottom-0" />
          </div>
          <div>
            <div className="font-display text-[11px] uppercase tracking-[0.18em] text-gold">A challenge</div>
            <h2 className="font-display text-xl leading-tight text-ink">{invite.from} wants a game</h2>
            <p className="text-sm text-muted mt-0.5">
              {TIME_CONTROL_LABELS[invite.timeControl] ?? invite.timeControl}
              {invite.rated ? ' · Rated' : ' · Casual'} · you play the Iron Legion
            </p>
          </div>
        </div>
        <div className="flex gap-2 mt-6">
          <button className="btn btn-primary flex-1" onClick={accept}>
            Accept
          </button>
          <button className="btn btn-secondary flex-1" onClick={decline}>
            Decline
          </button>
        </div>
      </div>
    </div>
  );
}
