import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.clear());
});

test('suggests Fix JSON for a pasted Python dict and converts it', async ({ page }) => {
  await page.goto('/');
  const chip = page.getByTestId('detection-bar').getByRole('button', { name: /Fix JSON/ }).first();
  // Typing before hydration finishes is lost, so retry the fill until detection runs.
  await expect(async () => {
    await page.getByTestId('universal-input').fill('');
    await page.getByTestId('universal-input').fill("{'name': 'Bob', 'active': True, 'tags': ('a', 'b'), 'n': None}");
    await expect(chip).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 20_000 });
  await chip.click();

  const panel = page.getByTestId('fix-json-panel');
  await expect(panel).toBeVisible();
  await expect(panel.getByTestId('fix-json-detected')).toContainText('Python repr');
  const output = panel.getByTestId('fix-json-panel-output');
  await expect(output).toContainText('"active": true');
  await expect(output).toContainText('"n": null');
});

test('reports line and column for malformed input and honours a dialect override', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('command-palette-trigger').click();
  await page.getByTestId('command-palette-search').fill('fix json');
  await page.getByTestId('command-palette').getByText('Fix JSON / Convert to JSON').first().click();

  const panel = page.getByTestId('fix-json-panel');
  await panel.getByTestId('fix-json-panel-input').fill('{"a": 1,\n  "b": [1 2]}');
  await expect(panel.getByTestId('fix-json-panel-error')).toContainText('Line 2, column 11');

  await panel.getByTestId('fix-json-panel-input').fill('{name=Bob, msg=hello, world}');
  await expect(panel.getByTestId('fix-json-detected')).toContainText('Java Map.toString()');
  await expect(panel.getByTestId('fix-json-panel-warnings')).toContainText('Ambiguous value');

  await panel.getByTestId('fix-json-dialect').selectOption('json');
  await expect(panel.getByTestId('fix-json-panel-error')).toContainText('Line 1, column 2');
});

test('landing page preselects the dialect and converts the example', async ({ page }) => {
  await page.goto('/tools/java-tostring-to-json');

  const panel = page.getByTestId('fix-json-panel');
  await expect(panel).toBeVisible();
  await expect(panel.getByTestId('fix-json-dialect')).toHaveValue('java-tostring');
  await expect(panel.getByTestId('fix-json-panel-output')).toContainText('"city": "Hangzhou"');
});

test('JSON to Python dict landing page emits a Python literal', async ({ page }) => {
  await page.goto('/tools/json-to-python-dict');

  const panel = page.getByTestId('json-to-code-panel');
  await expect(panel.getByTestId('json-to-code-target')).toHaveValue('python');
  // The prefilled example is converted on the client, so its output means hydration is done.
  await expect(panel.getByTestId('json-to-code-panel-output')).toContainText("'active': True");
  await panel.getByTestId('json-to-code-panel-input').fill('{"ok": true, "v": null}');
  await expect(panel.getByTestId('json-to-code-panel-output')).toHaveText("{\n  'ok': True,\n  'v': None\n}");
});
