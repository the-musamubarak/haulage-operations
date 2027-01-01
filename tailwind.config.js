const c = (v) => `rgb(var(--${v}) / <alpha-value>)`
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: { 50: c('b50'), 100: c('b100'), 500: c('b500'), 600: c('b600'), 700: c('b700'), 900: c('b900') },
        plate: c('plate'), tank: c('tank'),
        ink: c('ink'), paper: c('paper'), panel: c('panel'), line: c('line'), mute: c('mute'),
        ok: c('ok'), warn: c('warn'), bad: c('bad'), info: c('info'),
      },
      fontFamily: { sans: ['"Overpass"', 'system-ui', 'sans-serif'] },
      borderRadius: { DEFAULT: '5px' },
    },
  },
  plugins: [],
}
