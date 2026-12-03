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
  { ignores: ['dist', 'dist-kit', 'playwright-report', 'test-results', 'node_modules'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks },
    rules: { ...reactHooks.configs.recommended.rules },
  },
  {
    files: ['scripts/**/*.mjs', 'vite.config.ts', 'playwright.config.ts', 'e2e/**/*.ts'],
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
);
