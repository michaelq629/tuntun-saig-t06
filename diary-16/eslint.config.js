import globals from 'globals';

const SHARED_RULES = {
  'no-unused-vars': ['error', { args: 'after-used', caughtErrors: 'none' }],
  eqeqeq: ['error', 'always', { null: 'ignore' }],
  'no-empty': ['error', { allowEmptyCatch: false }],
  'prefer-const': 'error',
  'max-params': ['error', 4],
  quotes: ['error', 'single', { avoidEscape: true, allowTemplateLiterals: true }],
  semi: ['error', 'always'],
};

export default [
  { ignores: ['node_modules/**', 'shots/**', 'samples/**', 'eval/**', 'data/**'] },
  {
    files: ['lib/**/*.mjs', 'server.mjs'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: { ...globals.node } },
    rules: { ...SHARED_RULES, 'no-console': ['error', { allow: ['error'] }] },
  },
  {
    files: ['lib/**/*.mjs'],
    rules: { 'no-console': 'error' },
  },
  {
    files: ['public/**/*.js'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: { ...globals.browser } },
    rules: { ...SHARED_RULES, 'no-console': 'error' },
  },
  {
    files: ['scripts/**/*.mjs', 'tests/**/*.mjs', 'eslint.config.js'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: { ...globals.node, ...globals.browser } },
    rules: SHARED_RULES,
  },
];
