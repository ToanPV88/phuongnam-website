import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 30000,
  retries: 0,
  use: { baseURL: 'http://127.0.0.1:8787', trace: 'retain-on-failure', launchOptions: { executablePath: process.env.CHROME_PATH || undefined } },
  webServer: { command: 'npx wrangler dev --port 8787 --ip 127.0.0.1', url: 'http://127.0.0.1:8787/api/health', reuseExistingServer: true, timeout: 60000 },
  projects: [
    { name: 'mobile-360', use: { ...devices['Galaxy S9+'], viewport: { width: 360, height: 740 }, browserName: 'chromium' } },
    { name: 'mobile-390', use: { ...devices['iPhone 13'], browserName: 'chromium' } },
    { name: 'tablet-768', use: { viewport: { width: 768, height: 1024 }, browserName: 'chromium' } },
    { name: 'desktop-1440', use: { viewport: { width: 1440, height: 900 }, browserName: 'chromium' } },
  ],
});
