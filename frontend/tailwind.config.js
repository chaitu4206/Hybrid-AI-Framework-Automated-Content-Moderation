/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        slatex: {
          950: '#090d16',
          900: '#0f172a',
          800: '#1e293b',
        },
      },
    },
  },
  plugins: [],
};
