export default {
  test: {
    environment: 'node',
    testTimeout: 20000,
    fileParallelism: false,
    // Blank keys stop dotenv loading real ones from .env: tests never call paid or live services.
    env: { SEED_DEMO: 'false', NODE_ENV: 'test', RAPIDAPI_KEY: '', DATABASE_URL: '', VAPID_PRIVATE_KEY: '' },
    // NFR-6 (the team's target: 90% of code tested). Measured on every CI run; the build fails below these.
    coverage: {
      provider: 'v8',
      include: ['src/**/*.js'],
      exclude: ['src/server.js', 'src/db/demo.js', 'src/db/seed*.js'],
      reporter: ['text-summary', 'json-summary', 'html'],
      thresholds: { lines: 90, statements: 85, functions: 85, branches: 70 },
    },
  },
};
