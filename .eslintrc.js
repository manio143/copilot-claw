module.exports = {
  parser: '@typescript-eslint/parser',
  parserOptions: {
    ecmaVersion: 2022,
    sourceType: 'module',
    project: './tsconfig.json',
  },
  plugins: ['@typescript-eslint'],
  extends: [
    'eslint:recommended',
    'plugin:@typescript-eslint/recommended',
  ],
  rules: {
    '@typescript-eslint/no-explicit-any': 'error',
    '@typescript-eslint/explicit-function-return-type': 'warn',
    '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    'no-console': ['warn', { allow: ['warn', 'error'] }],
    
    // Enforce module boundaries (no importing from infrastructure/ or domain/)
    'no-restricted-imports': ['error', {
      patterns: [
        {
          group: ['**/infrastructure/**'],
          message: 'Do not import directly from infrastructure. Use public API from index.ts',
        },
        {
          group: ['**/domain/**'],
          message: 'Do not import directly from domain. Use public API from index.ts',
        },
      ],
    }],
  },
  env: {
    node: true,
    es2022: true,
  },
};
