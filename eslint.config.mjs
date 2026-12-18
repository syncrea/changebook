// ESLint checks the rules of docs/guidelines/typescript.md and docs/guidelines/angular.md that a machine
// can check. Style is Prettier's job: no stylistic rules here.
import js from '@eslint/js';
import angular from 'angular-eslint';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

const TS_FILES = ['**/*.ts', '**/*.mts', '**/*.cts'];
const SPEC_FILES = ['**/*.spec.ts', '**/*.spec-support.ts', '**/testing/**'];
const ANGULAR_FILES = ['apps/web/src/**/*.ts'];
const CONFIG_FILES = ['**/*.config.{ts,mts,js,mjs,cjs}'];

/** Size and complexity: errors everywhere but in the files of TOO_LARGE. */
const SIZE_RULES = {
  complexity: ['error', 20],
  'max-depth': ['error', 4],
  'max-lines': [
    'error',
    { max: 600, skipBlankLines: true, skipComments: true },
  ],
  'max-lines-per-function': [
    'error',
    { max: 120, skipBlankLines: true, skipComments: true, IIFEs: true },
  ],
};

/** The files that are over a limit: a warning there. Take a file out of the list once it is under. */
const TOO_LARGE = {
  complexity: [],
  'max-lines': [],
  'max-lines-per-function': [],
};

// A later block replaces `no-restricted-imports` of an earlier one, so each block lists all its patterns.
const restrictImports = (...patterns) => ({
  'no-restricted-imports': ['error', { patterns }],
});
const NO_APP = {
  regex: '(^|/)apps/|^@changebook/(api|web)(/|$)',
  message: 'A package never imports an app.',
};
const NO_NODE = {
  regex: '^node:|^(fs|path|os|zlib|crypto|stream|child_process|url|util)(/|$)',
  message:
    'The format library runs in a browser: Node modules only in src/archive/ (the ./archive entry).',
};

export default defineConfig(
  globalIgnores([
    '**/node_modules/',
    '**/dist/',
    '**/out-tsc/',
    '**/test-output/',
    '**/coverage/',
    '**/.angular/',
    '**/.astro/',
    '**/*.d.ts',
    '**/*.d.mts',
    '.nx/',
    '.claude/',
    'tmp/',
    'plugin/bin/',
    'examples/',
    'packages/format/fixtures/',
    'apps/site/screenshots/demo/',
  ]),

  {
    linterOptions: { reportUnusedDisableDirectives: 'error' },
  },

  js.configs.recommended,

  // TypeScript, with type information from the project's own tsconfig.
  {
    files: TS_FILES,
    extends: [tseslint.configs.recommended],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'TSEnumDeclaration',
          message:
            'No enum: use a union of string literals (guidelines, "Never Use Enums").',
        },
        {
          // Generators have no arrow form.
          selector: 'FunctionDeclaration[generator=false]',
          message:
            'Standalone functions are arrow functions (guidelines, "Arrow Functions").',
        },
      ],
      'no-restricted-exports': [
        'error',
        {
          restrictDefaultExports: {
            direct: true,
            named: true,
            defaultFrom: true,
            namedFrom: true,
            namespaceFrom: true,
          },
        },
      ],
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/use-unknown-in-catch-callback-variable': 'error',
      '@typescript-eslint/consistent-type-definitions': ['error', 'interface'],
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
          destructuredArrayIgnorePattern: '^_',
        },
      ],
      'no-empty': 'error',
      // A closure may read a variable that is assigned after it; a destructuring keeps `let` for all.
      'prefer-const': [
        'error',
        { destructuring: 'all', ignoreReadBeforeAssign: true },
      ],

      ...SIZE_RULES,
    },
  },

  // Angular code: the framework's own rules, and the templates inline in the components.
  {
    files: ANGULAR_FILES,
    extends: [angular.configs.tsRecommended],
    processor: angular.processInlineTemplates,
    rules: {
      '@angular-eslint/no-output-native': 'error',
      '@angular-eslint/component-selector': [
        'error',
        { type: 'element', prefix: 'app', style: 'kebab-case' },
      ],
      '@angular-eslint/directive-selector': [
        'error',
        { type: 'attribute', prefix: 'app', style: 'camelCase' },
      ],
    },
  },
  {
    files: ['**/*.html'],
    extends: [
      angular.configs.templateRecommended,
      angular.configs.templateAccessibility,
    ],
    rules: {
      // `!= null` covers null and undefined on purpose.
      '@angular-eslint/template/eqeqeq': [
        'error',
        { allowNullOrUndefined: true },
      ],
    },
  },

  // Files over a size limit.
  ...Object.entries(TOO_LARGE)
    .filter(([, files]) => files.length > 0)
    .map(([rule, files]) => ({
      files,
      rules: { [rule]: ['warn', ...SIZE_RULES[rule].slice(1)] },
    })),

  // Import boundaries of the packages.
  {
    files: ['packages/**/*.{ts,mts}'],
    rules: restrictImports(NO_APP),
  },
  {
    // The root entry of the format library is browser-safe (add-bundle-format D2).
    files: ['packages/format/src/**/*.ts'],
    ignores: [
      'packages/format/src/archive/**',
      'packages/format/src/testing/**',
      ...SPEC_FILES,
    ],
    rules: restrictImports(NO_APP, NO_NODE),
  },
  {
    // Rendered bundle content is trusted only after the one sanitizing helper (add-web D8).
    files: ['apps/web/src/**/*.ts'],
    ignores: ['apps/web/src/app/shared/render-markdown.ts', ...SPEC_FILES],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'TSEnumDeclaration',
          message:
            'No enum: use a union of string literals (guidelines, "Never Use Enums").',
        },
        {
          selector: 'FunctionDeclaration[generator=false]',
          message:
            'Standalone functions are arrow functions (guidelines, "Arrow Functions").',
        },
        {
          selector:
            'CallExpression[callee.property.name=/^bypassSecurityTrust/]',
          message:
            'Only shared/render-markdown.ts trusts HTML, after sanitizing it (add-web D8).',
        },
      ],
    },
  },

  // Specs: the same rules, without the size rules.
  {
    files: SPEC_FILES,
    rules: {
      complexity: 'off',
      'max-depth': 'off',
      'max-lines': 'off',
      'max-lines-per-function': 'off',
    },
  },

  // Config files need a default export.
  {
    files: CONFIG_FILES,
    rules: { 'no-restricted-exports': 'off' },
  },

  // Scripts and config files in plain JavaScript run in Node.
  {
    files: ['**/*.{js,mjs,cjs}'],
    languageOptions: {
      globals: {
        console: 'readonly',
        process: 'readonly',
        URL: 'readonly',
        Buffer: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        fetch: 'readonly',
        TextDecoder: 'readonly',
        TextEncoder: 'readonly',
      },
    },
  },
);
