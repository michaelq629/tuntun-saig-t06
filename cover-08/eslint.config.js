import globals from 'globals';

const rules = {
  'no-unused-vars': ['error', { args: 'after-used', caughtErrors: 'none' }],
  eqeqeq: ['error', 'always', { null: 'ignore' }],
  'no-empty': 'error',
  'prefer-const': 'error',
  quotes: ['error', 'single', { avoidEscape: true, allowTemplateLiterals: true }],
  semi: ['error', 'always'],
};

export default [
  { ignores: ['node_modules/', 'data/', 'data-staging/', 'samples/', 'eval-data/', '.scratch/', 'models/'] },
  { files: ['lib/**/*.mjs'], languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: globals.node }, rules: { ...rules, 'no-console': 'error' } },
  { files: ['server.mjs', 'scripts/**/*.mjs', 'tests/**/*.mjs', 'eslint.config.js'], languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: globals.node }, rules },
  { files: ['public/**/*.js'], languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: globals.browser }, rules: { ...rules, 'no-console': 'error' } },
];
