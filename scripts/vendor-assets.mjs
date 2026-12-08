#!/usr/bin/env node
// Copies the barcode and receipt readers into mobile/public/vendor so Scran serves them itself
// (no third-party CDN). Folder names carry the package versions, so they can be cached forever.
// Runs before every web build: `npm run build` at the root, and in CI.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'mobile');
const nm = (...p) => join(root, 'node_modules', ...p);
const version = (pkg) => JSON.parse(readFileSync(nm(pkg, 'package.json'), 'utf8')).version;
const out = join(root, 'public', 'vendor');

rmSync(out, { recursive: true, force: true });

// Barcode reader (ZXing compiled to WebAssembly), used where the browser has no BarcodeDetector.
const zxing = join(out, `zxing-${version('zxing-wasm')}`);
mkdirSync(zxing, { recursive: true });
cpSync(nm('zxing-wasm', 'dist', 'reader', 'zxing_reader.wasm'), join(zxing, 'zxing_reader.wasm'));

// Receipt reader (Tesseract): script, worker, the LSTM engine builds and English data (best_int model, 3 MB).
const ocr = join(out, `ocr-${version('tesseract.js')}`);
mkdirSync(join(ocr, 'core'), { recursive: true });
mkdirSync(join(ocr, 'lang'), { recursive: true });
cpSync(nm('tesseract.js', 'dist', 'tesseract.min.js'), join(ocr, 'tesseract.min.js'));
cpSync(nm('tesseract.js', 'dist', 'worker.min.js'), join(ocr, 'worker.min.js'));
for (const f of ['tesseract-core-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js']) {
  cpSync(nm('tesseract.js-core', f), join(ocr, 'core', f));
}
cpSync(nm('@tesseract.js-data', 'eng', '4.0.0_best_int', 'eng.traineddata.gz'), join(ocr, 'lang', 'eng.traineddata.gz'));

const paths = { zxing: `/vendor/zxing-${version('zxing-wasm')}`, ocr: `/vendor/ocr-${version('tesseract.js')}` };
writeFileSync(join(root, 'src', 'lib', 'vendorPaths.json'), `${JSON.stringify(paths, null, 2)}\n`);
console.log('vendor assets', paths);
