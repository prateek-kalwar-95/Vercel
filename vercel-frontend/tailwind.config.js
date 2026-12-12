/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/**/*.{js,jsx,ts,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Geist"', 'Inter', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
        mono: ['"Geist Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      colors: {
        background: '#0A0A0A',
        secondary: '#111111',
        elevated: '#171717',
        hover: '#1C1C1C',
        foreground: '#FAFAFA',
        'secondary-text': '#A1A1AA',
        'muted-text': '#85858D',
        border: '#292929',
        'border-hover': '#404040',
        card: '#111111',
        primary: '#FAFAFA',
        'primary-foreground': '#0A0A0A',
        muted: '#171717',
        'muted-foreground': '#A1A1AA',
        accent: '#3B82F6',
        success: '#4ADE80',
        error: '#F87171',
        warning: '#FBBF24',
      },
    },
  },
  plugins: [],
};
