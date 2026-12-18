import nextVitals from 'eslint-config-next/core-web-vitals'
import nextTs from 'eslint-config-next/typescript'
import prettier from 'eslint-config-prettier/flat'
import reactPlugin from 'eslint-plugin-react'
import reactHooks from 'eslint-plugin-react-hooks'
import unusedImports from 'eslint-plugin-unused-imports'
import { defineConfig, globalIgnores } from 'eslint/config'

/**
 * eslint-plugin-react-hooks v7 ships the React Compiler rules
 * (set-state-in-effect, purity, refs, immutability, ...) as errors in its
 * recommended preset. The codebase predates them, so they are reported as
 * warnings until the violations are fixed; then delete this block.
 * The classic rules keep their severity (rules-of-hooks stays an error).
 * None of these rules is auto-fixable: they need code changes by hand.
 */
const CLASSIC_HOOK_RULES = new Set([
  'react-hooks/rules-of-hooks',
  'react-hooks/exhaustive-deps',
])

const reactCompilerRulesAsWarnings = Object.fromEntries(
  Object.keys(reactHooks.configs.flat.recommended.rules ?? {})
    .filter((rule) => !CLASSIC_HOOK_RULES.has(rule))
    .map((rule) => [rule, 'warn'])
)

/** Names starting with "_" are intentionally unused. */
const UNUSED_IGNORE_PATTERN = '^_'

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  prettier,
  reactHooks.configs.flat.recommended,
  reactPlugin.configs.flat.recommended,
  reactPlugin.configs.flat['jsx-runtime'],
  {
    // Temporary: see reactCompilerRulesAsWarnings above.
    rules: reactCompilerRulesAsWarnings,
  },
  {
    // `eslint --fix` deletes eslint-disable comments that no longer apply.
    linterOptions: {
      reportUnusedDisableDirectives: 'warn',
    },
  },
  {
    // Unused imports are removed by `npm run lint:fix`.
    // Unused variables are still reported (not auto-fixable): delete them
    // or prefix with "_".
    plugins: {
      'unused-imports': unusedImports,
    },
    rules: {
      '@typescript-eslint/no-unused-vars': 'off',
      'unused-imports/no-unused-imports': 'warn',
      'unused-imports/no-unused-vars': [
        'warn',
        {
          vars: 'all',
          varsIgnorePattern: UNUSED_IGNORE_PATTERN,
          args: 'after-used',
          argsIgnorePattern: UNUSED_IGNORE_PATTERN,
          caughtErrors: 'all',
          caughtErrorsIgnorePattern: UNUSED_IGNORE_PATTERN,
          destructuredArrayIgnorePattern: UNUSED_IGNORE_PATTERN,
          ignoreRestSiblings: true,
        },
      ],
    },
  },
  {
    // Rules with an auto-fix: `npm run lint:fix` applies them.
    // None of them conflicts with Prettier.
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',

      // TypeScript
      '@typescript-eslint/consistent-type-imports': [
        'warn',
        { prefer: 'type-imports', fixStyle: 'inline-type-imports' },
      ],
      '@typescript-eslint/no-inferrable-types': 'warn',
      '@typescript-eslint/array-type': ['warn', { default: 'array' }],

      // JavaScript
      'prefer-const': 'warn',
      'no-var': 'error',
      'object-shorthand': ['warn', 'always'],
      'no-useless-rename': 'warn',
      'no-useless-computed-key': 'warn',
      'prefer-template': 'warn',
      'no-else-return': ['warn', { allowElseIf: false }],
      eqeqeq: ['warn', 'smart'],

      // JSX
      'react/self-closing-comp': 'warn',
      'react/jsx-boolean-value': ['warn', 'never'],
      'react/jsx-curly-brace-presence': [
        'warn',
        { props: 'never', children: 'never', propElementValues: 'always' },
      ],
      'react/jsx-no-useless-fragment': ['warn', { allowExpressions: true }],
      'react/jsx-fragments': ['warn', 'syntax'],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    '.next/**',
    'out/**',
    'build/**',
    'next-env.d.ts',
    // Generated / tooling output:
    'coverage/**',
    'node_modules/**',
  ]),
])

export default eslintConfig
