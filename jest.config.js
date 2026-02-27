export default {
  preset: 'ts-jest/presets/default-esm',
  testEnvironment: 'node',
  extensionsToTreatAsEsm: ['.ts'],
  roots: ['<rootDir>/src', '<rootDir>/tests'],
  testMatch: ['**/__tests__/**/*.ts', '**/?(*.)+(spec|test).ts'],
  // Setup file to configure test environment and safety guards
  setupFiles: ['<rootDir>/tests/setup.ts'],
  transform: {
    '^.+\\.ts$': ['ts-jest', {
      tsconfig: 'tsconfig.test.json',
      useESM: true,
      isolatedModules: true,
      diagnostics: {
        warnOnly: false,
        ignoreCodes: [6133], // Ignore unused variables warning
      },
    }],
  },
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
    '^(\\.{1,2}/.*)\\.js$': '$1',
  },
  collectCoverageFrom: [
    'src/**/*.ts',
    '!src/**/*.d.ts',
    '!src/**/__tests__/**',
    '!src/index.ts',
    '!src/composition/**',
  ],
  coverageDirectory: 'coverage',
  coverageReporters: ['text', 'lcov', 'html'],
  moduleDirectories: ['node_modules', 'src'],
  moduleFileExtensions: ['ts', 'js', 'json'],
  // Allow uuid ESM module to be transformed
  transformIgnorePatterns: [
    'node_modules/(?!(uuid|@xenova/transformers)/)',
  ],
  // Run integration/tracing tests sequentially to avoid trace file conflicts
  // (These tests write to the same traces directory)
  testPathIgnorePatterns: [
    '/node_modules/',
    // Skip WebCommand test - uses import.meta.url which ts-jest cannot transform
    'tests/unit/cli/commands/WebCommand.test.ts',
  ],
  testSequencer: undefined,
  // Restart worker when heap exceeds 512MB to prevent OOM
  workerIdleMemoryLimit: '512MB',
};
