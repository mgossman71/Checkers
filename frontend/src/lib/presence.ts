import type { Socket } from 'socket.io-client';

/** How long without any input before a visible tab stops counting as "online". */
export const IDLE_MS = 10 * 60 * 1000;

/**
 * Report to the server whether this tab is actively in use: visible and touched
 * (mouse, keys, touch, scroll) within IDLE_MS. Hidden/minimised tabs and idle
 * sessions report inactive, so they don't inflate the "N online" count.
 * Returns a cleanup function.
 */
export function startPresenceReporting(socket: Socket): () => void {
  let lastInput = Date.now();
  let reported: boolean | null = null;

  const isActive = () => document.visibilityState === 'visible' && Date.now() - lastInput < IDLE_MS;

  const report = (force = false) => {
    const active = isActive();
    if (!force && active === reported) return;
    reported = active;
    socket.emit('presence:state', { active });
  };

  let lastMove = 0;
  const onInput = (e: Event) => {
    // mousemove fires constantly; only note it a few times per second
    if (e.type === 'mousemove') {
      const now = Date.now();
      if (now - lastMove < 2000) return;
      lastMove = now;
    }
    lastInput = Date.now();
    report();
  };
  const onVisibility = () => {
    if (document.visibilityState === 'visible') lastInput = Date.now(); // coming back counts as activity
    report();
  };
  const onConnect = () => report(true); // the server forgets tab state on reconnect

  const inputEvents = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll', 'mousemove'];
  for (const ev of inputEvents) window.addEventListener(ev, onInput, { passive: true, capture: true });
  document.addEventListener('visibilitychange', onVisibility);
  socket.on('connect', onConnect);
  const timer = window.setInterval(() => report(), 30_000); // catch going idle

  if (socket.connected) report(true);

  return () => {
    for (const ev of inputEvents) window.removeEventListener(ev, onInput, { capture: true });
    document.removeEventListener('visibilitychange', onVisibility);
    socket.off('connect', onConnect);
    window.clearInterval(timer);
  };
}
