/** Tailwind solo para la landing (index.html). Compilar: npm run build:css */
module.exports = {
  content: ['./index.html', './assets/js/landing.js'],
  theme: {
    extend: {
      colors: {
        stoneBg: 'rgb(var(--bg) / <alpha-value>)',
        raised: 'rgb(var(--raised) / <alpha-value>)',
        stoneSurface: 'rgb(var(--surface) / <alpha-value>)',
        stoneBorder: 'rgb(var(--border) / <alpha-value>)',
        ink: 'rgb(var(--ink) / <alpha-value>)',
        inkMuted: 'rgb(var(--muted) / <alpha-value>)',
        crimson: 'rgb(var(--crimson) / <alpha-value>)',
        cobalt: 'rgb(var(--cobalt) / <alpha-value>)',
        electric: 'rgb(var(--electric) / <alpha-value>)',
      },
      fontFamily: {
        display: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', 'sans-serif'],
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
    },
  },
  plugins: [],
};
