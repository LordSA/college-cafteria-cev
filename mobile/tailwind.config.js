module.exports = {
  darkMode: 'class',
  content: ['./src/**/*.{js,jsx,ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#FFF7ED',
          100: '#FFEDD5',
          500: '#F97316',
          600: '#EA580C',
          700: '#C2410C',
        },
        ink: '#0F172A',
        muted: '#64748B',
        surface: '#FFFFFF',
        canvas: '#F8FAFC',
      },
      fontFamily: {
        sans: ['PlusJakartaSans_400Regular', 'Inter_400Regular', 'sans-serif'],
        medium: ['PlusJakartaSans_500Medium', 'Inter_500Medium', 'sans-serif'],
        semibold: ['PlusJakartaSans_600SemiBold', 'Inter_600SemiBold', 'sans-serif'],
        bold: ['PlusJakartaSans_700Bold', 'Inter_700Bold', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
