import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          navy: '#240C6C',
          red: '#CC2418',
          white: '#FCFCFC',
        },
        primary: {
          DEFAULT: '#240C6C',
          light: '#3A1C9E',
          dark: '#1A0850',
          subtle: '#F2F0FA',
          muted: '#DED8F2',
        },
        danger: {
          DEFAULT: '#DC2626',
          subtle: '#FEF2F2',
        },
        warning: {
          DEFAULT: '#F59E0B',
          subtle: '#FFFBEB',
        },
        success: {
          DEFAULT: '#059669',
          subtle: '#ECFDF5',
        },
      },
      fontFamily: {
        sans: ['var(--font-sans)', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        card: '1rem',
      },
      boxShadow: {
        card: '0 1px 2px 0 rgb(16 24 40 / 0.04), 0 1px 3px 0 rgb(16 24 40 / 0.06)',
        raised: '0 4px 12px -2px rgb(16 24 40 / 0.10)',
      },
      keyframes: {
        'fade-in': {
          from: { opacity: '0', transform: 'translateY(4px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        // The live count landing on a new number.
        'count-pop': {
          '0%': { transform: 'scale(1.12)', color: '#3A1C9E' },
          '100%': { transform: 'scale(1)' },
        },
      },
      animation: {
        'fade-in': 'fade-in 200ms ease-out forwards',
        'count-pop': 'count-pop 600ms ease-out',
      },
    },
  },
  plugins: [],
};

export default config;
