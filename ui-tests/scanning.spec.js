// FR-3.2 scanning with the readers Scran serves itself. Runs on Android Chrome and iPhone Safari (WebKit,
// which has no built-in barcode reader, so this proves the WebAssembly fallback).
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import bwipjs from 'bwip-js';
import { expect, test } from '@playwright/test';
import { newStudent, signIn } from './helpers.js';

let student;
test.beforeEach(async ({ request }) => {
  student = await newStudent(request);
});
test.afterEach(async () => {
  await student.remove();
});

// Nothing may come from a third-party code host.
function watchRequests(page) {
  const urls = [];
  page.on('request', (r) => urls.push(r.url()));
  return urls;
}

test('a photo of a barcode finds the product', async ({ page }) => {
  const png = await bwipjs.toBuffer({ bcid: 'ean13', text: '5449000000996', scale: 4, height: 18, includetext: true, paddingwidth: 12, paddingheight: 12, backgroundcolor: 'FFFFFF' });
  const file = join(tmpdir(), `scran-barcode-${Date.now()}.png`);
  writeFileSync(file, png);
  const urls = watchRequests(page);
  await signIn(page, student);
  await page.goto('/pantry');
  await page.getByRole('button', { name: 'Scan barcode' }).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Photo of the barcode' }).click();
  await (await chooser).setFiles(file);
  // The barcode is read on the phone...
  await expect(page.getByLabel('Barcode number')).toHaveValue('5449000000996', { timeout: 30_000 });
  // ...then looked up on Open Food Facts, which is sometimes slow: the app must say so plainly.
  const found = page.getByText(/Coca-Cola/).first();
  const down = page.getByText(/Open Food Facts isn.t answering/);
  await expect(found.or(down)).toBeVisible({ timeout: 40_000 });
  const hasNative = await page.evaluate(() => 'BarcodeDetector' in window);
  if (!hasNative) expect(urls.some((u) => /\/vendor\/zxing-[^/]+\/zxing_reader\.wasm$/.test(u))).toBe(true);
  expect(urls.filter((u) => /jsdelivr|unpkg|cdnjs/.test(u))).toEqual([]);
  if (await down.isVisible()) {
    console.log('Open Food Facts did not answer; the barcode itself was read correctly');
    return;
  }
  await page.getByRole('button', { name: 'Add to pantry' }).click();
  await expect(page.getByText(/Added Coca-Cola/)).toBeVisible();
});

test('a photo of a receipt is read on the phone and fills the pantry', async ({ page, browser }) => {
  // Make a receipt photo: a slightly tilted till receipt rendered to an image.
  const maker = await browser.newPage({ viewport: { width: 400, height: 470 }, deviceScaleFactor: 2 });
  await maker.setContent(`<body style="margin:0;background:#fbfaf6"><pre style="margin:24px;font:15px/1.45 'Courier New',monospace;transform:rotate(-1deg)">
      ALDI STORES
     BATH, WELLSWAY

SS MILK 4PT            1.45 A
CHKN THIGHS 1KG        3.29 A
BROCCOLI               0.69 A
BASMATI RICE 1KG       1.75 A
WASHING UP LIQUID      0.89 B

TOTAL                  8.07
CARD                   8.07</pre></body>`);
  const file = join(tmpdir(), `scran-receipt-${Date.now()}.png`);
  await maker.screenshot({ path: file });
  await maker.close();

  const urls = watchRequests(page);
  await signIn(page, student);
  await page.goto('/pantry');
  await page.getByRole('button', { name: 'Scan receipt' }).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Take or choose a photo' }).click();
  await (await chooser).setFiles(file);
  await expect(page.getByText(/Found \d food items?/)).toBeVisible({ timeout: 90_000 });
  for (const name of ['Semi-skimmed milk', 'Chicken thighs', 'Broccoli']) await expect(page.getByText(name, { exact: true })).toBeVisible();
  expect(urls.some((u) => /\/vendor\/ocr-[^/]+\/lang\/eng\.traineddata\.gz$/.test(u))).toBe(true);
  expect(urls.filter((u) => /jsdelivr|unpkg|cdnjs/.test(u))).toEqual([]);
  await page.getByRole('button', { name: /^Add \d to pantry$/ }).click();
  await expect(page.getByText(/Added \d things? from your receipt and £8\.07/)).toBeVisible({ timeout: 15_000 });
});
