/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        amdox: {
          navy: '#0F1E3C',
          blue: '#1E4FD8',
          red: '#E0383B',
          slate: '#475569',
        },
      },
    },
  },
  plugins: [],
};
