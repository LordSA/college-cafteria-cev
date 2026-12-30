import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-sans)', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
        display: ['var(--font-display)', 'var(--font-sans)', 'system-ui', 'sans-serif'],
        mono: ['var(--font-mono)', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        primary: {
          DEFAULT: '#FF5200',
          hover: '#E04800',
          light: '#fff1ea',
        },
        'dark-text': '#1c1917',
        'secondary-text': '#57534e',
        'muted-text': '#78716c',
        'border-default': '#e7e5e4',
        'surface-gray': '#fafaf9',
        success: '#269B62',
        error: '#D94A43',
        warning: '#F59E0B',
      },
    },
  },
  plugins: [],
};

export default config;
