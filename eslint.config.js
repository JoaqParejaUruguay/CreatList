import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  // dist/dev-dist son builds; scripts/ son herramientas de scraping de dev (Node,
  // con su propia deuda de lint) y no forman parte del bundle que se publica.
  globalIgnores(['dist', 'dev-dist', 'scripts']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
    },
    rules: {
      // Regla solo de DX para HMR (fast refresh): no es un problema de correctitud,
      // así que la dejamos como warning para no romper el build de CI.
      'react-refresh/only-export-components': 'warn',
      // Permitir variables/parámetros con prefijo "_" (descartes en destructuring).
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],
    },
  },
])
