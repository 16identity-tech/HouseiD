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
        data: 'var(--data)',
        ok: 'var(--ok)',
        warn: 'var(--warn)',
        danger: 'var(--danger)',
      },
      fontFamily: {
        sans: ['Satoshi', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['DM Mono', 'ui-monospace', 'monospace'],
      },
      borderRadius: { xl: '12px', lg: '9px' },
      fontSize: { '2xs': ['10.5px', '1.3'] },
    },
  },
  plugins: [],
} satisfies Config
