// Scanning into the pantry (FR-3.2).
// Barcode: the phone camera with the browser's BarcodeDetector where it exists (Chrome on Android,
// Chrome and Edge on desktop), or typing the digits under the bars. The product comes from Open Food Facts.
// Receipt: a photo read on the phone with Tesseract (loaded only when asked for), or text pasted from
// an online order email. Either way the text goes to the server, which picks out the food lines.
import { createElement, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { Button, Card, Chip, Field, Notice, T } from '@/components/ui';
import { api } from '@/lib/api';
import { money, shortDate } from '@/lib/format';
import { allergenLabel, CHAINS } from '@/lib/meta';
import { colors, radius, space } from '@/theme';

type Added = { id: string; name: string };

// ---------------- Barcode ----------------
type BarcodeResult = {
  product: { code: string; name: string; brand: string | null; quantity: string | null; allergens: string[]; allergensKnown?: boolean };
  category: string;
  catalogueName: string | null;
  flagged: string[];
};

const hasDetector = () => Platform.OS === 'web' && typeof window !== 'undefined' && 'BarcodeDetector' in window && !!navigator.mediaDevices?.getUserMedia;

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
        const detector = new (window as any).BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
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
        setError("Couldn't open the camera. Type the numbers under the barcode instead.");
        setCamera(false);
      }
    })();
    return () => {
      stop = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [camera]);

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
      ) : hasDetector() ? (
        <Button label="Use camera" kind="secondary" onPress={() => setCamera(true)} style={{ alignSelf: 'flex-start', marginBottom: space.md }} />
      ) : (
        <T v="small" color={colors.inkSoft} style={{ marginBottom: space.md }}>
          This browser can't read barcodes from the camera, so type the numbers under the bars.
        </T>
      )}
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
type ReceiptResult = { items: ReceiptLine[]; unmatched: { raw: string; pricePence: number }[]; totalPence: number; totalFromReceipt: boolean };

const TESSERACT = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';

function loadTesseract(): Promise<any> {
  const w = window as any;
  if (w.Tesseract) return Promise.resolve(w.Tesseract);
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = TESSERACT;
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

  const pickPhoto = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.setAttribute('capture', 'environment');
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      setError(null);
      setReading('Loading the text reader (first time only)');
      try {
        const Tesseract = await loadTesseract();
        setReading('Reading the receipt');
        const { data } = await Tesseract.recognize(file, 'eng', {
          logger: (m: any) => m.status === 'recognizing text' && setReading(`Reading the receipt, ${Math.round(m.progress * 100)}%`),
        });
        setText(data.text);
        setReading(null);
        await parse(data.text);
      } catch (e: any) {
        setReading(null);
        setError(`${e.message ?? "Couldn't read that photo."} You can paste the receipt text instead.`);
      }
    };
    input.click();
  };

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
            Found {result.items.length} food item{result.items.length === 1 ? '' : 's'}. Untick anything you don't want.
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
