/**
 * Old TV browsers (Fire TV Silk, smart TVs: Chromium < 99) showed an unstyled page:
 * - Tailwind v4 puts every rule in `@layer`, which they ignore entirely → the layers are flattened
 *   at build time (same cascade order, through specificity);
 * - Tailwind only gives the `--tw-*` variables their `@property` defaults in Safari / Firefox
 *   (`@supports (-webkit-hyphens…) or (-moz-orient…)`): Chromium < 85 has no `@property` either,
 *   so that block is unwrapped to apply everywhere (harmless where `@property` works);
 * - `build.cssTarget` in `vite.config.ts` lowers the rest (oklch, nesting…) when minifying.
 */
const propertyDefaultsEverywhere = {
  postcssPlugin: 'lbq-property-defaults-everywhere',
  AtRule: {
    supports(rule) {
      if (rule.params.includes('-webkit-hyphens') && rule.params.includes('-moz-orient')) {
        rule.replaceWith(rule.nodes);
      }
    },
  },
};

export default {
  plugins: [
    (await import('@tailwindcss/postcss')).default(),
    propertyDefaultsEverywhere,
    (await import('@csstools/postcss-cascade-layers')).default(),
  ],
};
