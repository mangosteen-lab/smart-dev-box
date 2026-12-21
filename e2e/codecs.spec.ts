import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.clear());
});

const GZIP = 'H4sIAAAAAAAAA6tWKi1OLVKyUkpMSVTSUSrKz0ktVrKKVkpMyc3MU9JRSk3JLMkvUoqtBQBriPnDKQAAAA==';

test('suggests Gzip Decompress for a pasted H4sI string and inflates it', async ({ page }) => {
  await page.goto('/');
  const chip = page.getByTestId('detection-bar').getByRole('button', { name: /Gzip \/ Zlib \/ Deflate Decompress/ }).first();
  // Typing before hydration finishes is lost, so retry the fill until detection runs.
  await expect(async () => {
    await page.getByTestId('universal-input').fill('');
    await page.getByTestId('universal-input').fill(GZIP);
    await expect(chip).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 20_000 });
  await chip.click();

  await expect(page.getByTestId('output-panel')).toContainText('Gzip / Zlib / Deflate Decompress');
  await expect(page.getByTestId('output-content')).toContainText('"roles"');
  await expect(page.getByTestId('output-content')).toContainText('"editor"');
});

test('SAML decoder page decodes its example and switches to the encoder', async ({ page }) => {
  await page.goto('/tools/saml-decoder');
  const panel = page.getByTestId('article-tool-panel');
  const decode = panel.getByRole('button', { name: 'SAML Decoder' });
  await expect(async () => {
    await decode.click();
    await expect(panel.getByTestId('article-tool-output')).toContainText('samlp:AuthnRequest', { timeout: 2000 });
  }).toPass({ timeout: 20_000 });

  await panel.getByTestId('article-tool-input').fill('<samlp:LogoutRequest ID="_2"/>');
  await panel.getByRole('button', { name: 'SAML Encoder' }).click();
  await expect(panel.getByTestId('article-tool-output')).toContainText('HTTP-POST binding');
  await expect(panel.getByTestId('article-tool-output')).toContainText('PHNhbWxwOkxvZ291dFJlcXVlc3Qg');
});

test('pickle viewer warns about dangerous imports without unpickling', async ({ page }) => {
  await page.goto('/tools/python-pickle-viewer');
  const panel = page.getByTestId('article-tool-panel');
  const input = panel.getByTestId('article-tool-input');
  const run = panel.getByRole('button', { name: 'Python Pickle Viewer' });
  await expect(async () => {
    await input.fill('gAJjcG9zaXgKc3lzdGVtCnEAWAIAAABpZHEBhXECUnEDLg==');
    await run.click();
    await expect(panel.getByTestId('article-tool-output')).toContainText('DANGEROUS', { timeout: 2000 });
  }).toPass({ timeout: 20_000 });
  await expect(panel.getByTestId('article-tool-output')).toContainText('posix.system');
});
