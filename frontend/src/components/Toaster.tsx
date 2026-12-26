import { useApp } from '../store/app';

const accent: Record<string, string> = {
  info: 'bg-steel',
  success: 'bg-verdigris',
  error: 'bg-clay',
  achievement: 'bg-gold',
};

export function Toaster() {
  const toasts = useApp((s) => s.toasts);
  const dismiss = useApp((s) => s.dismissToast);
  return (
    <div className="fixed top-16 inset-x-3 md:top-4 md:inset-x-auto md:right-4 z-50 flex flex-col gap-2 md:w-[330px]">
      {toasts.map((t) => (
        <button key={t.id} onClick={() => dismiss(t.id)} className="card no-frame text-left p-0 overflow-hidden animate-fade-up flex items-stretch">
          <span className={`w-1.5 shrink-0 ${accent[t.kind] ?? 'bg-steel'}`} />
          {t.icon && <span className="grid place-items-center pl-3 text-2xl">{t.icon}</span>}
          <div className="p-3.5">
            {t.kind === 'achievement' && <div className="font-display text-[10px] uppercase tracking-[0.18em] text-gold">Achievement unlocked</div>}
            <div className="font-semibold text-[15px] text-ink">{t.title}</div>
            {t.message && <div className="text-[13px] text-muted mt-0.5">{t.message}</div>}
          </div>
        </button>
      ))}
    </div>
  );
}
