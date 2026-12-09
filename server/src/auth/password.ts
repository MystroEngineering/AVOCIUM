import { hash, verify } from '@node-rs/argon2';

// Argon2id (bibliothèque maintenue, SEC-01). Paramètres alignés sur les recommandations OWASP (19 Mio, t=2, p=1).
const OPTIONS = { memoryCost: 19456, timeCost: 2, parallelism: 1 };

export const hashPassword = (password: string) => hash(password, OPTIONS);

export async function verifyPassword(stored: string | null, password: string) {
  // Hachage factice si le compte n'existe pas : durée de réponse comparable (pas d'énumération).
  if (!stored) {
    await hash(password, OPTIONS);
    return false;
  }
  try { return await verify(stored, password); } catch { return false; }
}

export const PASSWORD_MIN = 12;
