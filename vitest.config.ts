import { defineConfig } from 'vitest/config'
import path from 'path'

// TDD: la suite usa una BD PostgreSQL dedicada (dhrico_test), nunca la BD de la aplicación.
// El clúster embebido debe estar corriendo: npm run db:pg-start
process.env.DATABASE_URL = 'postgresql://postgres@127.0.0.1:5433/dhrico_test'
process.env.DB_QUERY_LOG = '0'

export default defineConfig({
  resolve: {
    alias: { '@': path.resolve(__dirname, './src') },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    setupFiles: ['tests/setup.ts'],
    testTimeout: 30000,
    hookTimeout: 30000,
    pool: 'forks',
    poolOptions: { forks: { singleFork: true } },
    fileParallelism: false,
  },
})
