import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.ts',
  workers: 1,
  timeout: 45000,
  use: {
    baseURL: 'http://127.0.0.1:43156',
    channel: process.platform === 'win32' ? 'chrome' : undefined,
    headless: true,
    trace: 'off',
  },
  webServer: [
    { command: 'node agent/server.ts', url: 'http://127.0.0.1:43156', reuseExistingServer: !process.env.CI },
    {
      command: 'node node_modules/vite/bin/vite.js preview --port 43157 --strictPort',
      url: 'http://127.0.0.1:43157',
      reuseExistingServer: !process.env.CI,
    },
  ],
})
