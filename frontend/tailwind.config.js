/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        gail: {
          navy: '#1B365D',
          saffron: '#E65100',
          emerald: '#008751',
        },
      },
    },
  },
  plugins: [],
};
