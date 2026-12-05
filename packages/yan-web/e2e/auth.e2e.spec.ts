import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';

const api = 'http://localhost:3000/api';
const password = 'SyntheticYan004Password9!';

async function register(page: Page, email: string) {
    await page.goto('/sign-up');
    await page.getByLabel('First Name').fill('Mai');
    await page.getByLabel('Last Name').fill('Nguyễn');
    await page.getByLabel('Email Address').fill(email);
    await page.getByLabel(/^Password/).fill(password);
    await page.getByLabel('Confirm Password').fill(password);
    await page.getByRole('checkbox', { name: /agree to the terms/i }).check();
    await page.getByRole('button', { name: 'Sign Up' }).click();
    await expect(page.getByRole('heading', { name: 'Sign In' })).toBeVisible();
}

async function signIn(page: Page, email: string) {
    await page.getByLabel('Email Address').fill(email);
    await page.getByLabel(/^Password/).fill(password);
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page.getByRole('heading', { name: 'Welcome to Dashboard' })).toBeVisible();
}

async function storedPair(page: Page): Promise<{ accessToken: string; refreshToken: string }> {
    return page.evaluate(() => {
        const storage = navigator.locks ? localStorage : sessionStorage;
        const value = storage.getItem('yan.auth.session');
        if (!value) throw new Error('Expected an active browser session');
        const { accessToken, refreshToken } = JSON.parse(value);
        return { accessToken, refreshToken };
    });
}

async function waitForAccessExpiry(page: Page, accessToken: string) {
    await expect.poll(async () => {
        const reply = await page.request.get(`${api}/auth/session`, {
            headers: { Authorization: `Bearer ${accessToken}` },
        });
        return reply.status();
    }, { timeout: 15_000 }).toBe(401);
}

test('registers, signs in and restores a protected route across real access expiry', async ({ page }) => {
    const email = `yan004-${randomUUID()}@example.test`;
    await register(page, email);
    await signIn(page, email);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Welcome to Dashboard' })).toBeVisible();
    const original = await storedPair(page);
    await waitForAccessExpiry(page, original.accessToken);
    const refreshed = page.waitForResponse((reply) => reply.url() === `${api}/auth/refresh-token` && reply.status() === 200);
    await page.reload();
    await refreshed;
    await expect(page.getByRole('heading', { name: 'Welcome to Dashboard' })).toBeVisible();
    const renewed = await storedPair(page);
    expect(renewed.refreshToken === original.refreshToken).toBe(false);
    const who = await page.request.get(`${api}/auth/session`, { headers: { Authorization: `Bearer ${renewed.accessToken}` } });
    expect(who.status()).toBe(200);
    expect((await who.json()).data).toMatchObject({ email, firstName: 'Mai', lastName: 'Nguyễn' });
});

test('coordinates tabs and revokes only the signed-out device', async ({ browser, page, context }) => {
    const email = `yan004-${randomUUID()}@example.test`;
    await register(page, email);
    await signIn(page, email);
    expect(await page.evaluate(() => Boolean(navigator.locks))).toBe(true);

    const otherDevice = await browser.newContext({ baseURL: 'http://localhost:5173' });
    try {
        const other = await otherDevice.newPage();
        await other.goto('/sign-in');
        await signIn(other, email);
        const independent = await storedPair(other);

        const sibling = await context.newPage();
        await sibling.goto('/');
        await expect(sibling.getByRole('heading', { name: 'Welcome to Dashboard' })).toBeVisible();
        const original = await storedPair(page);
        await waitForAccessExpiry(page, original.accessToken);

        let rotations = 0;
        context.on('request', (request) => {
            if (request.method() === 'POST' && request.url() === `${api}/auth/refresh-token`) rotations++;
        });
        await Promise.all([page.reload(), sibling.reload()]);
        await expect(page.getByRole('heading', { name: 'Welcome to Dashboard' })).toBeVisible();
        await expect(sibling.getByRole('heading', { name: 'Welcome to Dashboard' })).toBeVisible();
        expect(rotations).toBe(1);

        const current = await storedPair(page);
        const signedOut = page.waitForResponse((reply) => reply.url() === `${api}/auth/sign-out` && reply.status() === 204);
        await page.getByRole('button', { name: 'Account' }).click();
        await page.getByRole('menuitem', { name: 'Logout' }).click();
        await signedOut;
        await expect(page.getByRole('heading', { name: 'Sign In' })).toBeVisible();
        await expect(sibling.getByRole('heading', { name: 'Sign In' })).toBeVisible();
        await page.goto('/');
        await expect(page.getByRole('heading', { name: 'Sign In' })).toBeVisible();
        const denied = await page.request.post(`${api}/auth/refresh-token`, { data: { refreshToken: current.refreshToken } });
        expect(denied.status()).toBe(401);

        await waitForAccessExpiry(other, independent.accessToken);
        await other.reload();
        await expect(other.getByRole('heading', { name: 'Welcome to Dashboard' })).toBeVisible();
        expect((await storedPair(other)).refreshToken === independent.refreshToken).toBe(false);
    } finally {
        await otherDevice.close();
    }
});
