import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 30_000,
  fullyParallel: false,
  retries: 0,
  use: { headless: true },
  // dev 서버를 PLAYWRIGHT_ENABLED=true로 띄워 live 경로 테스트.
  webServer: {
    command: 'PLAYWRIGHT_ENABLED=true npm run dev',
    url: 'http://localhost:3000',
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
