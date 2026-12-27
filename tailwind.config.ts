import type { Config } from 'tailwindcss'

// Every colour is a CSS variable, defined once in src/index.css.
// Red is the brand. Green is data. They are never interchangeable.
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: 'var(--bg)',
        surface: 'var(--bg2)',
        card: 'var(--card)',
        card2: 'var(--card2)',
        line: 'var(--border)',
        ink: 'var(--text)',
        muted: 'var(--muted)',
        brand: 'var(--accent)',
        brand2: 'var(--accent2)',
        data: 'var(--data)',
        ok: 'var(--ok)',
        warn: 'var(--warn)',
        danger: 'var(--danger)',
      },
      fontFamily: {
        sans: ['Satoshi', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['DM Mono', 'ui-monospace', 'monospace'],
      },
      // Larger, softer corners throughout; the old 12px read as utility software.
      borderRadius: { '2xl': '24px', xl: '18px', lg: '13px', md: '10px' },
      keyframes: {
        sweep: { '0%': { transform: 'translateX(-110%)' }, '100%': { transform: 'translateX(260%)' } },
      },
      animation: { sweep: 'sweep 1.15s ease-in-out infinite' },
      fontSize: { '2xs': ['10.5px', '1.3'] },
    },
  },
  plugins: [],
} satisfies Config
