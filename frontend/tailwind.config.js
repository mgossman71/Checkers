/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        // engraved small caps for headings and labels
        display: ['"Marcellus SC"', 'Georgia', 'serif'],
        // ornate wordmark
        deco: ['"Cinzel Decorative"', 'Georgia', 'serif'],
        sans: ['"Crimson Pro"', 'Georgia', 'serif'],
        // typewriter digits for clocks and move notation
        mono: ['"Cutive Mono"', 'ui-monospace', 'monospace'],
      },
      colors: {
        // Clocktower palette: soot-black iron, polished brass, warm copper, verdigris patina.
        paper: '#f1e5c8', // cream text on brass / colored surfaces
        paper2: '#1b1511', // dark inset panel (rows, chips, tracks, pills)
        surface: '#201913', // card body (blackened iron)
        ink: '#f2e8d2', // primary text (gaslight cream)
        ink2: '#d9c9a7', // secondary text
        muted: '#a6957a', // muted warm grey
        line: '#3b2f24', // border
        line2: '#5c4732', // stronger border
        gold: '#d4a54a', // polished brass
        // `green` is the brand accent token (kept for compatibility) — it is brass here.
        green: { DEFAULT: '#d4a54a', dark: '#b3842d', soft: '#3a2c17', ink: '#eccb7c' },
        copper: '#c8703f',
        verdigris: '#6fb3a0',
        steel: '#9aa6b1',
        ochre: '#d39a3c',
        clay: '#c8563b',
        win: '#7fc2a6',
        loss: '#d06046',
      },
      boxShadow: {
        card: '0 1px 0 rgba(255,220,150,0.06), 0 18px 34px -22px rgba(0,0,0,0.75)',
        pop: '0 22px 46px -20px rgba(0,0,0,0.78)',
      },
      keyframes: {
        'fade-up': { '0%': { opacity: '0', transform: 'translateY(8px)' }, '100%': { opacity: '1', transform: 'translateY(0)' } },
        'pop-in': { '0%': { transform: 'scale(0.96)', opacity: '0' }, '100%': { transform: 'scale(1)', opacity: '1' } },
        confetti: { '0%': { transform: 'translateY(-10vh) rotate(0deg)', opacity: '1' }, '100%': { transform: 'translateY(110vh) rotate(720deg)', opacity: '0' } },
        'spin-slow': { from: { transform: 'rotate(0deg)' }, to: { transform: 'rotate(360deg)' } },
      },
      animation: {
        'fade-up': 'fade-up 0.4s ease both',
        'pop-in': 'pop-in 0.25s ease both',
        'spin-slow': 'spin-slow 12s linear infinite',
      },
    },
  },
  plugins: [],
};
