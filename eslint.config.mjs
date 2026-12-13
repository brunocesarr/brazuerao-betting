import nextVitals from 'eslint-config-next/core-web-vitals'
import nextTs from 'eslint-config-next/typescript'
import prettier from 'eslint-config-prettier/flat'
import reactPlugin from 'eslint-plugin-react'
import reactHooks from 'eslint-plugin-react-hooks'
import { defineConfig, globalIgnores } from 'eslint/config'

/**
 * eslint-plugin-react-hooks v7 ships the React Compiler rules
 * (set-state-in-effect, purity, refs, immutability, ...) as errors in its
 * recommended preset. The codebase predates them, so they are reported as
 * warnings until the violations are fixed; then delete this block.
 * The classic rules keep their severity (rules-of-hooks stays an error).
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
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    '.next/**',
    'out/**',
    'build/**',
    'next-env.d.ts',
  ]),
])

export default eslintConfig
