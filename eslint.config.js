// @ts-check
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const prettier = require('eslint-config-prettier/flat');

module.exports = defineConfig([
  expoConfig,
  prettier,
  {
    // supabase/ is Deno (deno lint); generated native and type output is not ours to lint.
    ignores: [
      'supabase/**',
      '**/android/**',
      '**/ios/**',
      '**/.expo/**',
      '**/dist/**',
      '**/*.generated.ts',
      'packages/shared/src/db.types.ts',
    ],
  },
  {
    // Resolve the app's `@/` path alias from its tsconfig.
    settings: {
      'import/resolver': {
        typescript: { project: ['apps/mobile/tsconfig.json', 'packages/shared/tsconfig.json'] },
        node: true,
      },
    },
    rules: {
      // Deno scripts import with npm:/jsr: specifiers that Node resolvers do not understand.
      'import/no-unresolved': ['error', { ignore: ['^npm:', '^jsr:'] }],
      // TypeScript already checks imported names; this rule misreads some .d.ts re-exports.
      'import/namespace': 'off',
    },
  },
]);
