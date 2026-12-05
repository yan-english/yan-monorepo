import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { defineConfig } from '@playwright/test';

if (process.env.YAN_AUTH_E2E !== '1') {
    throw new Error('Set YAN_AUTH_E2E=1 after starting the authorized disposable auth test environment');
}

export default defineConfig({
    testDir: './e2e',
    testMatch: 'auth.e2e.spec.ts',
    outputDir: join(tmpdir(), `yan-auth-playwright-${process.pid}`),
    timeout: 60_000,
    workers: 1,
    use: {
        baseURL: 'http://localhost:5173',
        channel: 'chrome',
        headless: true,
        actionTimeout: 8_000,
        navigationTimeout: 10_000,
    },
});
