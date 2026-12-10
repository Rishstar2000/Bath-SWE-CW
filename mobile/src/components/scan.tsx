// Scanning into the pantry (FR-3.2).
// Barcode: the camera or a photo, read with the browser's own BarcodeDetector where it has one
// (Chrome on Android and Mac) and otherwise with ZXing compiled to WebAssembly (iPhone, Firefox,
// Chrome on Windows), or typing the digits. The product comes from Open Food Facts.
// Receipt: a photo read on the phone with Tesseract, or text pasted from an online order email.
// Both readers are served by Scran itself (see scripts/vendor-assets.mjs) and load only when used,
// so they add nothing to how fast the app opens. Only text reaches the server.
import { createElement, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { Button, Card, Chip, Field, Notice, T } from '@/components/ui';
import { api } from '@/lib/api';
import { money, shortDate } from '@/lib/format';
import { allergenLabel, CHAINS } from '@/lib/meta';
import { colors, radius, space } from '@/theme';
import VENDOR from '@/lib/vendorPaths.json';

type Added = { id: string; name: string };

// ---------------- Barcode ----------------
type BarcodeResult = {
  product: { code: string; name: string; brand: string | null; quantity: string | null; allergens: string[]; allergensKnown?: boolean };
  category: string;
  catalogueName: string | null;
  flagged: string[];
};

const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];
const canUseCamera = () => Platform.OS === 'web' && typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;

let detectorPromise: Promise<{ detect: (src: any) => Promise<{ rawValue: string }[]> }> | null = null;
// The browser's own reader if it handles shop barcodes, else ZXing (about 1 MB, fetched once and cached).
export function getBarcodeDetector() {
  detectorPromise ??= (async () => {
    const Native = (window as any).BarcodeDetector;
    if (Native) {
      try {
        const supported: string[] = await Native.getSupportedFormats();
        if (FORMATS.every((f) => supported.includes(f))) return new Native({ formats: FORMATS });
      } catch {}
    }
    const mod: any = await import('barcode-detector/ponyfill');
    mod.prepareZXingModule({
      overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? `${VENDOR.zxing}/${path}` : prefix + path) },
    });
    return new mod.BarcodeDetector({ formats: FORMATS });
  })();
  detectorPromise.catch(() => {
    detectorPromise = null;
  });
  return detectorPromise;
}

// A hidden file input, attached to the page because iPhone Safari ignores detached ones.
function pickImage(onFile: (f: File) => void) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.style.display = 'none';
  input.onchange = () => {
    const f = input.files?.[0];
    input.remove();
    if (f) onFile(f);
  };
  document.body.appendChild(input);
  input.click();
}

export function BarcodeScan({ onAdded, onClose }: { onAdded: (items: Added[], message: string) => void; onClose: () => void }) {
  const [code, setCode] = useState('');
  const [camera, setCamera] = useState(false);
  const [found, setFound] = useState<BarcodeResult | null>(null);
  const [price, setPrice] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const videoRef = useRef<any>(null);

  const lookup = async (digits: string) => {
    setBusy(true);
    setError(null);
    setFound(null);
    try {
      setFound(await api<BarcodeResult>(`/api/products/barcode/${digits}`));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!camera) return;
    let stream: MediaStream | null = null;
    let stop = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        const video = videoRef.current as HTMLVideoElement;
        video.srcObject = stream;
        await video.play();
        const detector = await getBarcodeDetector();
        while (!stop) {
          const codes = await detector.detect(video).catch(() => []);
          if (codes.length) {
            const digits = codes[0].rawValue;
            setCode(digits);
            setCamera(false);
            lookup(digits);
            break;
          }
          await new Promise((r) => setTimeout(r, 250));
        }
      } catch {
        setError("Couldn't open the camera. Try a photo of the barcode, or type the numbers under it.");
        setCamera(false);
      }
    })();
    return () => {
      stop = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [camera]);

  const fromPhoto = () =>
    pickImage(async (file) => {
      setError(null);
      setBusy(true);
      try {
        const detector = await getBarcodeDetector();
        const codes = await detector.detect(await createImageBitmap(file));
        if (!codes.length) {
          setBusy(false);
          setError("Couldn't find a barcode in that photo. Get closer so the bars fill the picture, or type the numbers.");
          return;
        }
        setCode(codes[0].rawValue);
        await lookup(codes[0].rawValue);
      } catch {
        setBusy(false);
        setError("Couldn't read that photo. Type the numbers under the barcode instead.");
      }
    });

  const add = async () => {
    if (!found) return;
    setBusy(true);
    try {
      const p = found.product;
      const pence = price.trim() ? Math.round(Number(price) * 100) : null;
      const { items } = await api<{ items: Added[] }>('/api/inventory/batch', {
        method: 'POST',
        body: { items: [{ name: p.brand ? `${p.name} (${p.brand})` : p.name, unit: p.quantity?.slice(0, 20) || 'item', category: found.category, pricePence: pence, source: 'barcode' }] },
      });
      onAdded(items, `Added ${p.name}.`);
    } catch (e: any) {
      setError(e.message);
      setBusy(false);
    }
  };

  return (
    <Card style={{ marginBottom: space.xl }}>
      <T v="heading" style={{ marginBottom: space.md }}>
        Scan a barcode
      </T>
      {camera ? (
        <View style={{ marginBottom: space.md }}>
          {createElement('video', {
            ref: videoRef,
            muted: true,
            playsInline: true,
            'aria-label': 'Camera view. Point it at the barcode.',
            style: { width: '100%', maxHeight: 280, objectFit: 'cover', borderRadius: radius.md, background: colors.ink },
          })}
          <Button label="Stop camera" kind="quiet" small onPress={() => setCamera(false)} style={{ marginTop: space.sm, alignSelf: 'flex-start' }} />
        </View>
      ) : Platform.OS === 'web' ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.md }}>
          {canUseCamera() ? <Button label="Use camera" kind="secondary" onPress={() => setCamera(true)} /> : null}
          <Button label="Photo of the barcode" kind="secondary" onPress={fromPhoto} loading={busy && !found && !code} />
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}>
          <Field label="Barcode number" value={code} onChangeText={(v) => setCode(v.replace(/\D/g, ''))} keyboardType="number-pad" inputMode="numeric" placeholder="5000169005804" onSubmitEditing={() => lookup(code)} />
        </View>
        <Button label="Look up" kind="secondary" onPress={() => lookup(code)} loading={busy && !found} disabled={code.length < 8} style={{ marginBottom: space.lg }} />
      </View>
      {error ? <Notice tone="error" style={{ marginBottom: space.md }}>{error}</Notice> : null}
      {found ? (
        <View style={{ marginBottom: space.md }}>
          <Notice tone={found.flagged.length ? 'error' : 'info'}>
            {`${found.product.name}${found.product.brand ? ` by ${found.product.brand}` : ''}${found.product.quantity ? `, ${found.product.quantity}` : ''}. `}
            {found.flagged.length
              ? `Contains ${found.flagged.map(allergenLabel).join(', ').toLowerCase()}, which is on your allergy list.`
              : found.product.allergensKnown === false
                ? 'Allergens could not be checked, so read the label.'
                : found.product.allergens.length
                  ? `Contains ${found.product.allergens.map(allergenLabel).join(', ').toLowerCase()}.`
                  : 'No allergens listed.'}
          </Notice>
          <View style={{ width: 160, marginTop: space.md }}>
            <Field label="Price paid (optional)" prefix="£" value={price} onChangeText={(v) => setPrice(v.replace(/[^0-9.]/g, ''))} keyboardType="decimal-pad" inputMode="decimal" placeholder="1.25" />
          </View>
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Button label="Add to pantry" onPress={add} disabled={!found} loading={busy && !!found} />
        <Button label="Cancel" kind="quiet" onPress={onClose} />
      </View>
    </Card>
  );
}

// ---------------- Receipt ----------------
type ReceiptLine = { raw: string; name: string; itemKey: string; category: string; quantity: number; pricePence: number; expiryDate: string | null };
type ReceiptResult = { items: ReceiptLine[]; unmatched: { raw: string; pricePence: number }[]; totalPence: number; totalFromReceipt: boolean; totalCheck?: string | null };

// Phone photos are often 4000 px wide: shrink to at most 2000 px (much faster to read on a phone),
// enlarge small images to 1000 px, and make it greyscale. Tesseract does the rest.
async function prepareImage(file: File): Promise<Blob | File> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(2000 / Math.max(bmp.width, bmp.height), Math.max(1, 1000 / bmp.width));
    const w = Math.round(bmp.width * scale);
    const h = Math.round(bmp.height * scale);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    ctx.filter = 'grayscale(1) contrast(1.2)';
    ctx.drawImage(bmp, 0, 0, w, h);
    return await new Promise((resolve) => canvas.toBlob((b) => resolve(b ?? file), 'image/png'));
  } catch {
    return file;
  }
}

function loadTesseract(): Promise<any> {
  const w = window as any;
  if (w.Tesseract) return Promise.resolve(w.Tesseract);
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = `${VENDOR.ocr}/tesseract.min.js`;
    s.async = true;
    s.onload = () => resolve(w.Tesseract);
    s.onerror = () => reject(new Error('Could not load the text reader.'));
    document.head.appendChild(s);
  });
}

export function ReceiptScan({ onAdded, onClose }: { onAdded: (items: Added[], message: string) => void; onClose: () => void }) {
  const [text, setText] = useState('');
  const [reading, setReading] = useState<string | null>(null);
  const [result, setResult] = useState<ReceiptResult | null>(null);
  const [keep, setKeep] = useState<Set<number>>(new Set());
  const [chain, setChain] = useState<string | null>(null);
  const [logSpend, setLogSpend] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const parse = async (t: string) => {
    setBusy(true);
    setError(null);
    try {
      const r = await api<ReceiptResult>('/api/inventory/receipt', { method: 'POST', body: { text: t } });
      setResult(r);
      setKeep(new Set(r.items.map((_, i) => i)));
      if (!r.items.length) setError("Couldn't find any food on that receipt. Check the text below, or add things by hand.");
    } catch (e: any) {
      setError(e.fields?.text ?? e.message);
    } finally {
      setBusy(false);
    }
  };

  const pickPhoto = () =>
    pickImage(async (file) => {
      setError(null);
      setReading('Loading the text reader (about 5 MB, first time only)');
      try {
        const Tesseract = await loadTesseract();
        // Everything from Scran's own server: worker, engine (the browser picks the fastest build) and English data.
        const worker = await Tesseract.createWorker('eng', 1, {
          workerPath: `${VENDOR.ocr}/worker.min.js`,
          corePath: `${VENDOR.ocr}/core`,
          langPath: `${VENDOR.ocr}/lang`,
          logger: (m: any) => m.status === 'recognizing text' && setReading(`Reading the receipt, ${Math.round(m.progress * 100)}%`),
        });
        setReading('Reading the receipt');
        const { data } = await worker.recognize(await prepareImage(file));
        await worker.terminate();
        setText(data.text);
        setReading(null);
        await parse(data.text);
      } catch (e: any) {
        setReading(null);
        setError(`${e?.message ?? "Couldn't read that photo."} You can paste the receipt text instead.`);
      }
    });

  const toggle = (i: number) => setKeep((k) => {
    const n = new Set(k);
    if (n.has(i)) n.delete(i);
    else n.add(i);
    return n;
  });

  const chosen = result ? result.items.filter((_, i) => keep.has(i)) : [];
  const chosenPence = chosen.reduce((s, i) => s + i.pricePence * i.quantity, 0);

  const add = async () => {
    if (!chosen.length) return;
    setBusy(true);
    try {
      const { items } = await api<{ items: Added[] }>('/api/inventory/batch', {
        method: 'POST',
        body: { items: chosen.map((i) => ({ name: i.name, quantity: i.quantity, category: i.category, expiryDate: i.expiryDate, pricePence: i.pricePence, source: 'receipt' })) },
      });
      const spend = result!.totalFromReceipt ? result!.totalPence : chosenPence;
      if (logSpend && spend > 0) {
        await api('/api/budget/spending', { method: 'POST', body: { amountPence: spend, description: 'Shop from receipt', chain } });
      }
      onAdded(items, `Added ${items.length} thing${items.length === 1 ? '' : 's'} from your receipt${logSpend && spend > 0 ? ` and ${money(spend)} to this week's spending` : ''}.`);
    } catch (e: any) {
      setError(e.message);
      setBusy(false);
    }
  };

  return (
    <Card style={{ marginBottom: space.xl }}>
      <T v="heading" style={{ marginBottom: space.xs }}>
        Add from a receipt
      </T>
      <T v="small" color={colors.inkSoft} style={{ marginBottom: space.md }}>
        Take a photo of a till receipt, or paste the item list from an online order email. The photo is read on your phone, and only the text is sent.
      </T>
      {Platform.OS === 'web' ? <Button label="Take or choose a photo" kind="secondary" onPress={pickPhoto} loading={!!reading} style={{ alignSelf: 'flex-start', marginBottom: space.sm }} /> : null}
      {reading ? (
        <T v="small" color={colors.inkSoft} style={{ marginBottom: space.md }}>
          {reading}
        </T>
      ) : null}
      <Field
        label="Receipt text"
        value={text}
        onChangeText={setText}
        multiline
        numberOfLines={6}
        style={{ minHeight: 120, textAlignVertical: 'top' }}
        placeholder={'SS MILK 4PT        1.45\nCHKN THIGHS 1KG    3.29\nBROCCOLI           0.69'}
      />
      {!result ? (
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Button label="Read it" onPress={() => parse(text)} loading={busy} disabled={text.trim().length < 3} />
          <Button label="Cancel" kind="quiet" onPress={onClose} />
        </View>
      ) : null}
      {error ? <Notice tone="error" style={{ marginTop: space.md }}>{error}</Notice> : null}
      {result && result.items.length ? (
        <View style={{ marginTop: space.lg }}>
          <T v="bodyStrong" style={{ marginBottom: space.sm }}>
            Found {result.items.length} food item{result.items.length === 1 ? '' : 's'}. Untick anything you don&apos;t want.
          </T>
          <View style={{ borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, overflow: 'hidden' }}>
            {result.items.map((i, idx) => {
              const on = keep.has(idx);
              return (
                <Pressable
                  key={`${i.itemKey}${idx}`}
                  onPress={() => toggle(idx)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderTopWidth: idx ? 1 : 0, borderColor: colors.sunk, backgroundColor: colors.surface }}>
                  <View style={{ width: 20, height: 20, borderRadius: 4, borderWidth: 2, borderColor: colors.ink, backgroundColor: on ? colors.ink : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                    {on ? <T v="tiny" color="#fff">✓</T> : null}
                  </View>
                  <View style={{ flex: 1 }}>
                    <T v="smallStrong" color={on ? colors.ink : colors.inkSoft}>
                      {i.quantity > 1 ? `${i.quantity} × ` : ''}
                      {i.name}
                    </T>
                    <T v="tiny" color={colors.inkSoft}>
                      {`"${i.raw}"${i.expiryDate ? `, use by about ${shortDate(i.expiryDate)}` : ''}`}
                    </T>
                  </View>
                  <T v="small" tabular>
                    {money(i.pricePence * i.quantity)}
                  </T>
                </Pressable>
              );
            })}
          </View>
          {result.totalCheck ? (
            <Notice tone="warn" style={{ marginTop: space.sm }}>
              {`${result.totalCheck} Scran will use ${money(result.totalPence)} instead.`}
            </Notice>
          ) : null}
          {result.unmatched.length ? (
            <T v="tiny" color={colors.inkSoft} style={{ marginTop: space.sm }}>
              {`Not recognised: ${result.unmatched.map((u) => u.raw).slice(0, 6).join(', ')}${result.unmatched.length > 6 ? '…' : ''}. Add those by hand if they're food.`}
            </T>
          ) : null}
          <Pressable onPress={() => setLogSpend((v) => !v)} accessibilityRole="checkbox" accessibilityState={{ checked: logSpend }} style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center', marginTop: space.lg }}>
            <View style={{ width: 20, height: 20, borderRadius: 4, borderWidth: 2, borderColor: colors.ink, backgroundColor: logSpend ? colors.ink : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
              {logSpend ? <T v="tiny" color="#fff">✓</T> : null}
            </View>
            <T v="small">
              {`Add ${money(result.totalFromReceipt ? result.totalPence : chosenPence)} to this week's spending${result.totalFromReceipt ? ' (the receipt total)' : ''}`}
            </T>
          </Pressable>
          {logSpend ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginTop: space.sm }}>
              {CHAINS.map((c) => (
                <Chip key={c.key} label={c.name} selected={chain === c.key} onPress={() => setChain(chain === c.key ? null : c.key)} />
              ))}
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.lg }}>
            <Button label={`Add ${chosen.length} to pantry`} onPress={add} loading={busy} disabled={!chosen.length} />
            <Button label="Start again" kind="quiet" onPress={() => { setResult(null); setError(null); }} />
          </View>
        </View>
      ) : null}
    </Card>
  );
}
