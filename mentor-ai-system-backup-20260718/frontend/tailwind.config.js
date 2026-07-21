/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        primary: {
          50: '#f0f7ff',
          100: '#e0effe',
          200: '#bae0fd',
          300: '#7cc6fc',
          400: '#36a9f6',
          500: '#0c8de7',
          600: '#006fc5',
          700: '#00599f',
          800: '#064b83',
          900: '#0b3f6d',
        },
      },
    },
  },
  plugins: [],
}
