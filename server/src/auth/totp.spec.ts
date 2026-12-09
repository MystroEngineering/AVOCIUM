import { base32Decode, base32Encode, matchTotp, totp, totpStep, verifyTotp } from './totp';

describe('TOTP (SEC-01)', () => {
  // Vecteur RFC 6238 (SHA-1) : secret ASCII « 12345678901234567890 », T = 59 s → 94287082 (6 derniers chiffres).
  const secret = base32Encode(Buffer.from('12345678901234567890'));
  it('respecte le vecteur de la RFC 6238', () => {
    expect(secret).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
    expect(totp(secret, 59_000)).toBe('287082');
    expect(totp(secret, 1111111109_000)).toBe('081804');
  });
  it('tolère un pas de dérive, pas davantage', () => {
    const now = 1_800_000_000_000;
    expect(verifyTotp(secret, totp(secret, now - 30_000), now)).toBe(true);
    expect(verifyTotp(secret, totp(secret, now - 90_000), now)).toBe(false);
    expect(verifyTotp(secret, 'abcdef', now)).toBe(false);
  });
  it('renvoie le pas reconnu, qui sert à refuser un rejeu', () => {
    const now = 1_800_000_000_000;
    expect(matchTotp(secret, totp(secret, now), now)).toBe(totpStep(now));
    expect(matchTotp(secret, totp(secret, now - 30_000), now)).toBe(totpStep(now) - 1);
    expect(matchTotp(secret, totp(secret, now + 30_000), now)).toBe(totpStep(now) + 1);
    expect(matchTotp(secret, '000000', now)).toBeNull();
  });
  it('base32 aller-retour', () => {
    expect(base32Decode(base32Encode(Buffer.from('avocium'))).toString()).toBe('avocium');
  });
});
