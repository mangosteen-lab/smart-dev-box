import { expect, test } from '@playwright/test';

// Crawlable structure, one-click examples, real 404s and analytics privacy.

// First visits compile pages on the dev server, which is slow when tests run in parallel.
test.describe.configure({ timeout: 90_000 });

test.beforeEach(async ({ page }) => {
  // Keep tests offline and deterministic; the gtag stub still records events in dataLayer.
  await page.route(/googletagmanager\.com|google-analytics\.com/, (route) => route.abort());
  await page.addInitScript(() => localStorage.clear());
});

test('home page has a visible H1, a live tool count and working format examples', async ({ page }) => {
  await page.goto('/');
  const h1 = page.getByRole('heading', { level: 1 });
  await expect(h1).toHaveCount(1);
  await expect(h1).toBeVisible();
  await expect(h1).toHaveText(/Paste Anything/i);
  await expect(page.getByTestId('home-tool-count')).toHaveText(/^\d{3} tools$/);

  await page.getByTestId('home-example').filter({ hasText: 'LZ-String' }).click();
  await expect(page.getByTestId('universal-input')).toHaveValue(/^N4Ig/);
  const lz = page.getByRole('button', { name: /LZ-String Decompress/ }).first();
  await expect(lz).toBeVisible();
  await lz.click();
  await expect(page.getByTestId('output-content')).toContainText('"');

  // The crawlable directory below the app links every category.
  await expect(page.getByTestId('home-popular').getByRole('link').first()).toHaveAttribute('href', /^\/tools\//);
  await expect(page.locator('a[href="/tools/category/compression"]').first()).toBeAttached();
});

test('tool page examples load and run in one click', async ({ page }) => {
  await page.goto('/tools/lz-string-decompress');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('LZ-String Decompress');
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toContainText('Compression');

  const panel = page.getByTestId('article-tool-panel');
  await panel.getByTestId('article-tool-example').filter({ hasText: 'Whole share link' }).click();
  await expect(panel.getByTestId('article-tool-output')).toContainText('console.log(greeting)');

  await expect(page.locator('#troubleshooting, [id^="troubleshooting"]').first()).toBeAttached();
  await expect(page.locator('a[href="/tools/lz-string-compress"]').first()).toBeAttached();
});

test('tool page keeps input typed before the page hydrates', async ({ page }) => {
  await page.route(/\/_next\/static\/chunks\//, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 2500));
    await route.continue();
  });
  await page.goto('/tools/base64-decoder', { waitUntil: 'commit' });
  const panel = page.getByTestId('article-tool-panel');
  await panel.getByTestId('article-tool-input').fill('SGVsbG8gV29ybGQ=');
  await page.waitForLoadState('load');
  // A click that lands before hydration is lost, so retry it; the typed text must survive either way.
  await expect(async () => {
    await panel.getByRole('button', { name: 'Base64 Decode' }).click();
    await expect(panel.getByTestId('article-tool-output')).toContainText('Hello World', { timeout: 1_000 });
  }).toPass({ timeout: 20_000 });
});

test('regex tester runs with an editable pattern', async ({ page }) => {
  await page.goto('/tools/regex-tester');
  const panel = page.getByTestId('article-tool-panel');
  await panel.getByTestId('article-tool-example').filter({ hasText: 'Named groups' }).click();
  await expect(panel.getByTestId('article-tool-output')).toContainText('"year":"2026"');

  await panel.getByTestId('article-tool-option-pattern').fill('\\d{4}');
  await panel.getByRole('button', { name: 'Regex Tester' }).click();
  await expect(panel.getByTestId('article-tool-output')).toContainText('Match 1: "2026"');
});

test('category pages list their tools', async ({ page }) => {
  await page.goto('/tools/category/compression');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Compression.* Tools$/);
  await expect(page.locator('main a[href="/tools/gzip-decompress"], a[href="/tools/gzip-decompress"]').first()).toBeAttached();
});

test('unknown tool and category URLs return a real 404', async ({ request }) => {
  expect((await request.get('/tools/this-tool-does-not-exist')).status()).toBe(404);
  expect((await request.get('/tools/category/not-a-category')).status()).toBe(404);
  expect((await request.get('/recipes/not-a-recipe')).status()).toBe(404);
});

test('analytics never receives pasted input or output', async ({ page }) => {
  const secret = 'eyJhbGciOiJIUzI1NiJ9.eyJzZWNyZXQiOiJ0b3Atc2VjcmV0LXZhbHVlIn0.c2lnbmF0dXJl';
  await page.goto('/tools/jwt-decoder');
  const panel = page.getByTestId('article-tool-panel');
  await panel.getByTestId('article-tool-input').fill(secret);
  await panel.getByRole('button', { name: /JWT/ }).first().click();
  await expect(panel.getByTestId('article-tool-output')).toContainText('top-secret-value');

  const layer = await page.evaluate(() =>
    JSON.stringify(((window as unknown as { dataLayer?: unknown[] }).dataLayer ?? []).map((a) => Array.from(a as ArrayLike<unknown>))),
  );
  expect(layer).toContain('tool_run');
  expect(layer).not.toContain('top-secret-value');
  expect(layer).not.toContain('eyJzZWNyZXQi');
});

test.describe('mobile', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('home input is above the fold and nothing overflows horizontally', async ({ page }) => {
    await page.goto('/');
    const input = page.getByTestId('universal-input');
    await expect(input).toBeVisible();
    const box = await input.boundingBox();
    expect(box!.y).toBeLessThan(844);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });

  test('tool page has no horizontal overflow', async ({ page }) => {
    await page.goto('/tools/lz-string-decompress');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });
});
