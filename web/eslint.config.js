import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const serverPatterns = [
  {
    group: ['sunucu', 'sunucu/**', '**/sunucu', '**/sunucu/**'],
    message: 'The web client must not import server modules.',
  },
  {
    group: [
      'engine',
      'engine/**',
      '**/engine',
      '**/engine/**',
      'engine-*',
      'engine-*/**',
      '**/engine-*',
      '**/engine-*/**',
    ],
    message: 'The web client must not import calculation engine modules.',
  },
];

const reactAriaPaths = [
  {
    name: 'react-aria-components',
    message: 'Import React Aria Components only from web/src/kit/.',
  },
  {
    name: 'react-aria',
    message: 'Import React Aria only from web/src/kit/.',
  },
  {
    name: 'react-stately',
    message: 'Import React Stately only from web/src/kit/.',
  },
];

const reactAriaPatterns = [
  {
    group: ['react-aria-components/*', 'react-aria/*', 'react-stately/*'],
    message: 'Import React Aria packages only from web/src/kit/.',
  },
];

export default tseslint.config(
  {
    ignores: [
      'dist',
      'dist-kit',
      'dist-support',
      'playwright-report',
      'test-results',
      'node_modules',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks },
    rules: { ...reactHooks.configs.recommended.rules },
  },
  {
    files: [
      'scripts/**/*.mjs',
      'vite.config.ts',
      'vite.support.config.ts',
      'playwright.config.ts',
      'playwright.e2e-real.config.ts',
      'e2e/**/*.ts',
      'e2e-real/**/*.{ts,mjs}',
    ],
    languageOptions: { globals: globals.node },
  },

  {
    files: ['**/*.{js,jsx,ts,tsx,mjs,cjs}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: reactAriaPaths,
          patterns: [...serverPatterns, ...reactAriaPatterns],
        },
      ],
    },
  },
  {
    files: ['src/kit/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': ['error', { patterns: serverPatterns }],
    },
  },
  {
    // Screens draw controls, lists, tables and headings with Kit components only.
    files: ['src/**/*.tsx'],
    ignores: ['src/kit/**', 'src/**/*.test.tsx', 'src/**/visual*.tsx'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'JSXOpeningElement[name.name=/^(a|button|input|select|option|optgroup|textarea|label|form|fieldset|legend|dialog|details|summary|progress|meter|ul|ol|li|dl|dt|dd|table|caption|thead|tbody|tfoot|tr|th|td|h[1-6])$/]',
          message: 'Use a Kit component from web/src/kit/ for this element.',
        },
      ],
    },
  },
);
