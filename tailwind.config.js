/** Tailwind solo para la landing (index.html). Compilar: npm run build:css */
module.exports = {
  content: ['./index.html', './assets/js/landing.js'],
  theme: {
    extend: {
      colors: {
        stoneBg: '#F2F0EC',
        stoneSurface: '#E8E5DF',
        stoneBorder: '#D6D1C7',
        ink: '#12151C',
        inkMuted: '#4B5262',
        crimson: '#E11D48',
        cobalt: '#1D4ED8',
        electric: '#0284C7',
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
