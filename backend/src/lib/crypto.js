// AES-256-GCM for health data at rest (D3). Key from HEALTH_DATA_KEY (32 bytes, base64).
import crypto from 'node:crypto';

function key() {
  const raw = process.env.HEALTH_DATA_KEY;
  if (raw) {
    const buf = Buffer.from(raw, 'base64');
    if (buf.length !== 32) throw new Error('HEALTH_DATA_KEY must be 32 bytes, base64 encoded');
    return buf;
  }
  if (process.env.NODE_ENV === 'production') throw new Error('HEALTH_DATA_KEY is required in production');
  return crypto.createHash('sha256').update('scran-dev-only-health-key').digest();
}

export function encryptJson(value) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ['v1', iv.toString('base64'), tag.toString('base64'), data.toString('base64')].join('.');
}

export function decryptJson(payload) {
  const [version, iv, tag, data] = payload.split('.');
  if (version !== 'v1') throw new Error('Unknown health data format');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  const out = Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]);
  return JSON.parse(out.toString('utf8'));
}
