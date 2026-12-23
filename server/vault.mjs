import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const MAGIC = Buffer.from('AVO1');
/** Clé de chiffrement : APP_KEY (32 octets en base64), sinon une clé créée dans le dossier de données. */
export function openVault(dir, given) {
  const path = join(dir, 'secret.key');
  let key;
  if (given) key = Buffer.from(given, 'base64');
  else {
    if (!existsSync(path)) writeFileSync(path, randomBytes(32).toString('base64'), { mode: 0o600, flag: 'wx' });
    key = Buffer.from(readFileSync(path, 'utf8'), 'base64');
  }
  if (key.length !== 32) throw new Error('APP_KEY doit contenir 32 octets en base64.');
  return {
    seal(data) {
      const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key, iv);
      const body = Buffer.concat([cipher.update(data), cipher.final()]);
      return Buffer.concat([MAGIC, iv, cipher.getAuthTag(), body]);
    },
    open(data) {
      if (!data.subarray(0, 4).equals(MAGIC)) return data; // fichier déposé avant le chiffrement
      const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(4, 16));
      decipher.setAuthTag(data.subarray(16, 32));
      return Buffer.concat([decipher.update(data.subarray(32)), decipher.final()]);
    },
  };
}

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32(bytes) {
  let bits = '', out = '';
  for (const byte of bytes) bits += byte.toString(2).padStart(8, '0');
  for (let at = 0; at + 5 <= bits.length; at += 5) out += alphabet[parseInt(bits.slice(at, at + 5), 2)];
  return out;
}
export function totp(secret, step) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hash = createHmac('sha1', secret).update(counter).digest(), at = hash[19] & 15;
  return String((hash.readUInt32BE(at) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}
/** Pas de temps du code s'il est bon et jamais utilisé, sinon 0. */
export function checkTotp(secret, code, last = 0) {
  const sent = Buffer.from(String(code ?? '').replace(/\s/g, ''));
  const current = Math.floor(Date.now() / 30_000);
  for (const step of [current, current - 1, current + 1]) {
    const expected = Buffer.from(totp(secret, step));
    if (step > last && sent.length === 6 && timingSafeEqual(sent, expected)) return step;
  }
  return 0;
}
