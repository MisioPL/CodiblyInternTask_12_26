import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist', 'node_modules', 'coverage', 'src/generated'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      eqeqeq: ['error', 'always'],
    },
  },
  // The application code gets the strict, type-aware rules. Tests keep the basic set: they read
  // untyped supertest bodies and index arrays freely, which the strict rules would only fight.
  {
    files: ['src/**/*.ts'],
    extends: [...tseslint.configs.strictTypeChecked, ...tseslint.configs.stylisticTypeChecked],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: {
      // Numbers in messages are fine; anything else (objects, undefined) is still refused.
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      // Hot loops index arrays with `as number` (noUncheckedIndexedAccess); this rule would ask for
      // `!` instead, which no-non-null-assertion forbids. The cast is the house style.
      '@typescript-eslint/non-nullable-type-assertion-style': 'off',
      // Output goes through shared/logger.ts; only the entry points may print.
      'no-console': 'error',
    },
  },
  {
    files: ['src/shared/logger.ts', 'src/server.ts', 'src/db/seed.ts'],
    rules: { 'no-console': 'off' },
  },
);
