// Lint is where AGENTS.md rules become CI failures. Package boundaries use
// `no-restricted-imports` per folder; UI rules use `no-restricted-syntax`.
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

const ws = (...names) => names.map((n) => `@daybreak/${n}`);
const only = (allowed, message) => ({
  'no-restricted-imports': [
    'error',
    {
      patterns: [
        {
          group: ['@daybreak/*', ...allowed.map((a) => `!${a}`)],
          message,
        },
      ],
    },
  ],
});

export default tseslint.config(
  { ignores: ['**/node_modules/**', '**/out/**', '**/dist/**', '**/.turbo/**', '**/migrations/**'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    languageOptions: { globals: { ...globals.node } },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      'no-restricted-exports': ['error', { restrictDefaultExports: { direct: true } }],
    },
  },
  // Config files need default exports.
  { files: ['**/*.config.{js,ts}', 'eslint.config.js'], rules: { 'no-restricted-exports': 'off' } },

  // ── Package boundaries (AGENTS.md §3) ──────────────────────────────────
  {
    files: ['packages/contracts/**'],
    rules: only([], 'contracts depends on zod only.'),
  },
  {
    files: ['packages/core/**'],
    rules: only(ws('contracts'), 'core may import only @daybreak/contracts and zod.'),
  },
  {
    files: ['packages/{db,llm,agent,secrets}/**', 'packages/connectors/**'],
    rules: only(
      ws('core', 'contracts'),
      'Adapters import core ports and contracts only, never each other. Wire them in apps/*.',
    ),
  },
  {
    files: ['packages/ui/**'],
    rules: only([], 'ui is presentation only and imports no workspace package.'),
  },

  // ── Renderer: draws only (AGENTS.md §2, §5) ────────────────────────────
  {
    files: ['apps/desktop/src/renderer/**', 'packages/ui/**'],
    languageOptions: { globals: { ...globals.browser } },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'no-restricted-syntax': [
        'error',
        {
          selector: "JSXOpeningElement[name.name=/^[a-z]/] > JSXAttribute[name.name='title']",
          message: 'No native title tooltips. Use <Tip> or IconButton `label` (AGENTS.md §5.3).',
        },
      ],
    },
  },
  {
    files: ['apps/desktop/src/renderer/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: ['electron', 'fs', 'path', 'child_process', 'better-sqlite3'].map((name) => ({
            name,
            message: 'The renderer only draws. Go through IPC (AGENTS.md §2).',
          })),
          patterns: [
            { group: ['node:*'], message: 'No Node APIs in the renderer.' },
            {
              group: ['@daybreak/*', '!@daybreak/contracts', '!@daybreak/ui'],
              message: 'Renderer imports only @daybreak/contracts and @daybreak/ui.',
            },
          ],
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: "JSXOpeningElement[name.name=/^[a-z]/] > JSXAttribute[name.name='title']",
          message: 'No native title tooltips. Use <Tip> or IconButton `label` (AGENTS.md §5.3).',
        },
        {
          selector: "JSXOpeningElement[name.name='button']",
          message: 'Use Button or IconButton from @daybreak/ui (AGENTS.md §5.1).',
        },
        {
          selector: "CallExpression[callee.name='fetch']",
          message: 'The renderer never calls the network. Use IPC.',
        },
      ],
    },
  },
);
