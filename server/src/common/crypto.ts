import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url');
export const sha256 = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');

export function safeEqual(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** AES-256-GCM : sortie = iv (12) + tag (16) + données chiffrées. */
export function encrypt(plain: Buffer, base64Key: string): Buffer {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(base64Key, 'base64'), iv);
  const data = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]);
}

export function decrypt(payload: Buffer, base64Key: string): Buffer {
  const decipher = createDecipheriv('aes-256-gcm', Buffer.from(base64Key, 'base64'), payload.subarray(0, 12));
  decipher.setAuthTag(payload.subarray(12, 28));
  return Buffer.concat([decipher.update(payload.subarray(28)), decipher.final()]);
}

export const encryptText = (text: string, key: string) => encrypt(Buffer.from(text, 'utf8'), key).toString('base64');
export const decryptText = (payload: string, key: string) => decrypt(Buffer.from(payload, 'base64'), key).toString('utf8');
