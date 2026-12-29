import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;

export default defineConfig({
    testDir: './tests/e2e',
    fullyParallel: true,
    forbidOnly: !!process.env.CI,
    retries: process.env.CI ? 1 : 0,
    reporter: [['list']],
    use: {
        baseURL: `http://127.0.0.1:${PORT}`,
        serviceWorkers: 'block',
        trace: 'retain-on-failure',
        locale: 'pt-BR',
        timezoneId: 'America/Sao_Paulo'
    },
    projects: [
        {
            name: 'desktop',
            use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
            testIgnore: /\.mobile\.spec\.js$/
        },
        {
            name: 'mobile',
            use: { ...devices['Pixel 7'] },
            testMatch: /\.mobile\.spec\.js$/
        }
    ],
    webServer: {
        command: 'node tests/server.mjs',
        url: `http://127.0.0.1:${PORT}/login.html`,
        reuseExistingServer: !process.env.CI,
        env: { PORT: String(PORT) }
    }
});
