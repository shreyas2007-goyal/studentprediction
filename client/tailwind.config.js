/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        canvas: '#F4F6FA',
        surface: '#FFFFFF',
        ink: {
          primary: '#1D2433',
          secondary: '#525E75',
          muted: '#8A94A6',
        },
        indigo: {
          brand: '#5267F2',
          soft: '#6B7DF8',
          wash: '#EEF0FE',
        },
        pastel: {
          lavender: '#8574F7',
          lavenderBg: '#F2F0FE',
          lavenderWedge: '#E6E1FD',
          mint: '#49C98E',
          mintBg: '#EAF8F1',
          mintWedge: '#D5F2E3',
          coral: '#EE786A',
          coralBg: '#FCEFEB',
          coralWedge: '#F9E0DA',
          peach: '#F5A479',
          peachHeader: '#FCEFEB',
          track: '#EFF2F8'
        }
      },
      fontFamily: {
        sans: ['Plus Jakarta Sans', 'Inter', 'system-ui', '-apple-system', 'sans-serif']
      },
      boxShadow: {
        card: '0 4px 20px -2px rgba(24, 39, 75, 0.045)',
        soft: '0 2px 10px -1px rgba(24, 39, 75, 0.035)'
      }
    },
  },
  plugins: [],
}
