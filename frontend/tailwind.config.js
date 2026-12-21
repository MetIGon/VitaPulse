/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: 'rgb(var(--c-bg) / <alpha-value>)',
        surface: 'rgb(var(--c-surface) / <alpha-value>)',
        surface2: 'rgb(var(--c-surface-2) / <alpha-value>)',
        ink: 'rgb(var(--c-ink) / <alpha-value>)',
        muted: 'rgb(var(--c-muted) / <alpha-value>)',
        line: 'rgb(var(--c-line) / <alpha-value>)',
        forest: {
          DEFAULT: '#1F6F5C',
          50: '#EAF4F1',
          100: '#D3E8E1',
          200: '#A9D2C5',
          300: '#7AB8A6',
          400: '#4A9B84',
          500: '#2C816B',
          600: '#1F6F5C',
          700: '#18594A',
          800: '#134538',
          900: '#0E332A',
        },
        mint: {
          DEFAULT: '#34C7A6',
          50: '#E9FAF6',
          100: '#CFF5EC',
          200: '#9FEBDC',
          300: '#6ADDC6',
          400: '#34C7A6',
          500: '#20AD8E',
          600: '#168B72',
        },
        citrus: {
          DEFAULT: '#FFB020',
          50: '#FFF7E8',
          100: '#FFECC7',
          200: '#FFDA8F',
          300: '#FFC75A',
          400: '#FFB020',
          500: '#E8950A',
          600: '#C77A05',
          700: '#7A4E00',
          800: '#5C3A00',
        },
        sage: '#C7DAD2',
        cloud: '#F6F9F8',
        // Fixed Ink for Citrus surfaces and overlays (must not flip in dark theme).
        'ink-fixed': '#14201C',
      },
      fontFamily: {
        sans: ['"Inter Variable"', 'Inter', '"Segoe UI"', 'system-ui', 'sans-serif'],
        display: ['"Manrope Variable"', 'Manrope', '"Segoe UI"', 'system-ui', 'sans-serif'],
      },
      // Brandbook type scale: Body M 14/22, Body L 17/27, Caption 11/16.
      fontSize: {
        xs: ['11px', { lineHeight: '16px' }],
        sm: ['14px', { lineHeight: '22px' }],
        base: ['17px', { lineHeight: '27px' }],
      },
      boxShadow: {
        card: '0 1px 2px rgba(20,32,28,0.04), 0 10px 30px -18px rgba(31,111,92,0.28)',
        'card-hover': '0 2px 4px rgba(20,32,28,0.05), 0 16px 34px -16px rgba(31,111,92,0.35)',
        float: '0 18px 50px -18px rgba(10,25,20,0.45)',
      },
      borderRadius: {
        '4xl': '2rem',
      },
      keyframes: {
        'fade-in': {
          from: { opacity: '0' },
          to: { opacity: '1' },
        },
        'fade-up': {
          from: { opacity: '0', transform: 'translateY(8px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        'scale-in': {
          from: { opacity: '0', transform: 'translateY(12px) scale(0.98)' },
          to: { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
        'slide-up': {
          from: { transform: 'translateY(100%)' },
          to: { transform: 'translateY(0)' },
        },
        'slide-in': {
          from: { transform: 'translateX(100%)' },
          to: { transform: 'translateX(0)' },
        },
        'pulse-soft': {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.55' },
        },
      },
      animation: {
        'fade-in': 'fade-in 0.2s ease-out both',
        'fade-up': 'fade-up 0.28s ease-out both',
        'scale-in': 'scale-in 0.22s cubic-bezier(0.2, 0.8, 0.2, 1) both',
        'slide-up': 'slide-up 0.28s cubic-bezier(0.2, 0.8, 0.2, 1) both',
        'slide-in': 'slide-in 0.26s cubic-bezier(0.2, 0.8, 0.2, 1) both',
        'pulse-soft': 'pulse-soft 1.6s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
