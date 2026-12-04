const { brandColor } = require('@metamask/design-tokens');
const plugin = require('tailwindcss/plugin');
const containerQueries = require('@tailwindcss/container-queries');

// Fades the edges of a loading balance so a highlight sweeps across the text.
const BALANCE_SHIMMER_MASK =
  'linear-gradient(90deg, rgba(0, 0, 0, 0.35) 0%, rgba(0, 0, 0, 0.35) 35%, rgb(0, 0, 0) 50%, rgba(0, 0, 0, 0.35) 65%, rgba(0, 0, 0, 0.35) 100%)';

/** @type {import('tailwindcss').Config} */
module.exports = {
  presets: [
    // eslint-disable-next-line n/global-require
    require('@metamask/design-system-tailwind-preset'),
  ],
  content: [
    './ui/**/*.{js,jsx,ts,tsx}',
    './app/scripts/cashtag/**/*.{js,jsx,ts,tsx}',
    // Critical-error markup is an HTML string, not a React file under ui/.
    './shared/lib/error-utils.ts',
    // Ensures tailwind classnames are generated for design system components
    './node_modules/@metamask/design-system-react/**/*.{mjs,cjs}',
    // Required from @metamask/design-system-react@0.17.0+ (shared typography types)
    './node_modules/@metamask/design-system-shared/**/*.{mjs,cjs}',
  ],
  theme: {
    // Keep essential semantic colors, remove default palette colors. We want to rely on the colors provided by @metamask/design-system-tailwind-preset
    colors: {
      inherit: 'inherit',
      current: 'currentColor',
      transparent: 'transparent',
      black: brandColor.black,
      white: brandColor.white,
    },
    fontSize: {}, // This removes all default Tailwind font sizes. We want to rely on the design system font sizes and enforce use of the Text component
    extend: {
      borderRadius: {
        '4xl': '2rem',
      },
    },
  },
  plugins: [
    containerQueries,
    plugin(({ addVariant, addUtilities, addBase }) => {
      addVariant('@compact', '@container list-item (max-width: 399px)');
      addVariant('light', 'html[data-theme="light"] &');
      addVariant('wide-layout', '[data-wide-layout] &');
      // TODO: Remove these polyfills once we update to Tailwind v4
      addVariant('starting', '@starting-style');
      addUtilities({
        '.transition-discrete': {
          'transition-behavior': 'allow-discrete',
        },
        // Moving highlight over a loading balance. Only the mask moves, so the
        // text keeps its normal rendering while it shimmers.
        '.balance-shimmer': {
          '@media (prefers-reduced-motion: no-preference)': {
            WebkitMaskImage: BALANCE_SHIMMER_MASK,
            maskImage: BALANCE_SHIMMER_MASK,
            WebkitMaskSize: '250% 100%',
            maskSize: '250% 100%',
            animation: 'animated-balance-text-shimmer 1500ms linear infinite',
          },
        },
      });
      addBase({
        '@keyframes slide-in-from-right': {
          from: { translate: '100% 0' },
          to: { translate: '0 0' },
        },
        '@keyframes slide-up-from-below': {
          from: { transform: 'translateY(100%)' },
        },
        '@keyframes bar-shadow-fade-in': {
          from: { opacity: '0' },
        },
        // Rolling digits in the account balance (see animated-slot-text.tsx).
        '@keyframes animated-slot-text-enter-from-below': {
          from: { transform: 'translateY(100%)' },
          to: { transform: 'translateY(0)' },
        },
        '@keyframes animated-slot-text-enter-from-above': {
          from: { transform: 'translateY(-100%)' },
          to: { transform: 'translateY(0)' },
        },
        '@keyframes animated-slot-text-leave-up': {
          from: { transform: 'translateY(0)' },
          to: { transform: 'translateY(-100%)' },
        },
        '@keyframes animated-slot-text-leave-down': {
          from: { transform: 'translateY(0)' },
          to: { transform: 'translateY(100%)' },
        },
        '@keyframes animated-balance-text-shimmer': {
          from: { WebkitMaskPosition: '100% 0', maskPosition: '100% 0' },
          to: { WebkitMaskPosition: '0% 0', maskPosition: '0% 0' },
        },
        // One-shot sweep of a dashed stroke around a `pathLength={100}` rect:
        // moving the dash offset from 140 to 40 travels exactly one loop.
        '@keyframes market-insights-border-sweep': {
          '0%': { strokeDashoffset: '140', opacity: '0' },
          '70%': { opacity: '1' },
          '100%': { strokeDashoffset: '40', opacity: '0' },
        },
      });
    }),
  ],
};
