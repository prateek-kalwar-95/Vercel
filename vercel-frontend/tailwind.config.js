/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/**/*.{js,jsx,ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        background: '#0a0a0a',
        foreground: '#ededed',
        border: '#333333',
        card: '#111111',
        primary: '#ffffff',
        'primary-foreground': '#000000',
        muted: '#171717',
        'muted-foreground': '#a1a1aa',
        accent: '#0070f3',
        success: '#0070f3', // vercel blue or green
      },
    },
  },
  plugins: [],
}
