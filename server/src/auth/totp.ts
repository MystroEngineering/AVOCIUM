import { createHmac, randomBytes } from 'node:crypto';
import { safeEqual } from '../common/crypto';

// TOTP RFC 6238 (SHA-1, 6 chiffres, pas de 30 s), compatible avec les applications d'authentification.
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buffer: Buffer) {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += ALPHABET[(value << (5 - bits)) & 31];
  return output;
}

export function base32Decode(text: string) {
  const clean = text.replace(/=+$/, '').toUpperCase();
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of clean) {
    const index = ALPHABET.indexOf(char);
    if (index < 0) throw new Error('Secret base32 invalide');
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export const newTotpSecret = () => base32Encode(randomBytes(20));

export function totp(secret: string, at = Date.now(), step = 30) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 1000 / step)));
  const digest = createHmac('sha1', base32Decode(secret)).update(counter).digest();
  const offset = digest[digest.length - 1] & 15;
  const code = (digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return String(code).padStart(6, '0');
}

export const totpStep = (at = Date.now(), step = 30) => Math.floor(at / 1000 / step);

/**
 * Accepte le pas courant et ±1 pas (dérive d'horloge). Renvoie le numéro du pas reconnu, ou null.
 * L'appelant enregistre ce pas : un code dont le pas n'est pas strictement postérieur au dernier
 * pas accepté est un rejeu et doit être refusé (voir AuthController).
 */
export function matchTotp(secret: string, code: string, at = Date.now()): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  for (const drift of [-1, 0, 1]) {
    if (safeEqual(totp(secret, at + drift * 30_000), code)) return totpStep(at) + drift;
  }
  return null;
}

export const verifyTotp = (secret: string, code: string, at = Date.now()) => matchTotp(secret, code, at) !== null;

export const otpauthUri = (secret: string, account: string) =>
  `otpauth://totp/${encodeURIComponent('AVOCIUM:' + account)}?secret=${secret}&issuer=AVOCIUM&algorithm=SHA1&digits=6&period=30`;
